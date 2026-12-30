import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createPortal } from 'react-dom';
import { ToolWindows, type ToolWindow, type ToolWindowsProps } from './ToolWindows';
import { Modal } from '../Modal';
import { Tour } from '../Tour';
import { stubClientRects } from '../_internal/layoutStub.testutil';

const tools: ToolWindow[] = [
  {
    id: 'catalog',
    label: 'Catalog',
    icon: null,
    side: 'start',
    content: (
      <>
        <input aria-label="Search catalog" />
        {createPortal(<button type="button">Portaled</button>, document.body)}
      </>
    ),
  },
  { id: 'props', label: 'Properties', icon: null, side: 'end', content: <p>Props body</p> },
  {
    id: 'log',
    label: 'Log',
    icon: null,
    side: 'start',
    group: 'bottom',
    content: <p>Log body</p>,
  },
];

// jsdom has no layout: stub the computed width the narrow measurement reads (like Split.test).
let widthPx = 1000;
let callbacks: (() => void)[] = [];
const resize = (width: number) => {
  widthPx = width;
  act(() => callbacks.forEach((cb) => cb()));
};
beforeEach(() => {
  widthPx = 1000;
  callbacks = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        callbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    },
  );
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    const cs = real(el);
    return new Proxy(cs, {
      get: (target, key) => (key === 'width' ? `${widthPx}px` : Reflect.get(target, key)),
    });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const btn = (name: string) => screen.getByRole('button', { name });
const region = (name: string) => screen.getByRole('region', { name });
const isShown = (name: string) => screen.queryByRole('region', { name }) !== null;
const root = () => screen.getByTestId('frame');
const ALL_CLOSED = { start: null, end: null, bottomStart: null, bottomEnd: null };
const frame = (props: Partial<ToolWindowsProps>) => (
  <ToolWindows data-testid="frame" tools={tools} collapseBelow="md" {...props}>
    <input aria-label="Main field" />
  </ToolWindows>
);

describe('ToolWindows narrow mode', () => {
  it('crossing the breakpoint shows only the most recently opened tool and never reports', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { bottomStart: 'log' }, onOpenChange }));
    await userEvent.click(btn('Catalog'));
    onOpenChange.mockClear();
    expect(root()).toHaveAttribute('data-collapsed', 'false');

    resize(640); // inclusive
    expect(root()).toHaveAttribute('data-collapsed', 'true');
    expect(isShown('Catalog')).toBe(true);
    expect(isShown('Log')).toBe(false);
    expect(btn('Log')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByRole('separator')).toHaveLength(0);

    resize(641);
    expect(root()).toHaveAttribute('data-collapsed', 'false');
    expect(isShown('Catalog')).toBe(true);
    expect(isShown('Log')).toBe(true);
    expect(screen.queryAllByRole('separator').length).toBeGreaterThan(0);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('has no data-collapsed without collapseBelow', () => {
    render(frame({ collapseBelow: undefined }));
    expect(root()).not.toHaveAttribute('data-collapsed');
  });

  it('a prop-driven open counts as the most recent', () => {
    const { rerender } = render(frame({ open: { start: 'catalog' } }));
    resize(400);
    rerender(frame({ open: { start: 'catalog', bottomStart: 'log' } }));
    expect(isShown('Log')).toBe(true);
    expect(isShown('Catalog')).toBe(false);
  });

  it('the sheet keeps the stored size instead of the wide-mode clamp', () => {
    // Measured frame: in wide mode a 400px frame would clamp start to its 160px min.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.testid === 'frame' ? widthPx : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.testid === 'frame' ? 800 : 0;
    });
    const props = { defaultOpen: { start: 'catalog' }, defaultSizes: { start: 500 } };
    const { unmount } = render(frame({ ...props, collapseBelow: undefined }));
    resize(400);
    expect(root().style.getPropertyValue('--tool-windows-start')).toBe('160px');
    unmount();

    render(frame(props));
    resize(400);
    expect(root().style.getPropertyValue('--tool-windows-start')).toBe('500px');
  });

  it('opening a tool while narrow closes every other area with one report', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog', end: 'props' }, onOpenChange }));
    resize(400);
    await userEvent.click(btn('Log'));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith({
      start: null,
      end: null,
      bottomStart: 'log',
      bottomEnd: null,
    });
    expect(isShown('Log')).toBe(true);
    expect(isShown('Properties')).toBe(false);
  });

  it('a pointer-down outside the sheet closes it; inside, in a portal from it, or on its button does not', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog' }, onOpenChange }));
    resize(400);
    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Search catalog' }));
    fireEvent.pointerDown(btn('Portaled'));
    expect(onOpenChange).not.toHaveBeenCalled();

    // The strip button toggles it closed exactly once.
    await userEvent.click(btn('Catalog'));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(isShown('Catalog')).toBe(false);

    await userEvent.click(btn('Catalog'));
    onOpenChange.mockClear();
    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Main field' }));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(expect.objectContaining({ start: null }));
    expect(isShown('Catalog')).toBe(false);
  });

  it('a press on the card of a non-modal Tour pointing into the sheet keeps it open (DS-135)', async () => {
    stubClientRects(); // a Tour only finds a target that has layout
    const withTarget = tools.map((tool) =>
      tool.id === 'props' ? { ...tool, content: <button data-tour="prop">Target</button> } : tool,
    );
    widthPx = 400;
    render(
      <>
        {frame({ tools: withTarget, defaultOpen: { ...ALL_CLOSED, end: 'props' } })}
        <Tour
          open
          onOpenChange={() => {}}
          modal={false}
          steps={[{ title: 'Step one', target: 'prop' }, { title: 'Step two' }]}
        />
      </>,
    );
    await screen.findByRole('dialog', { name: 'Step one' });
    // Focus is not in the card, so the tour does not claim Escape right now.
    act(() => btn('Target').focus());
    fireEvent.pointerDown(btn('Next'));
    expect(isShown('Properties')).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(isShown('Properties')).toBe(false);
  });

  it('switching to another strip button while narrow reports once', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog' }, onOpenChange }));
    resize(400);
    await userEvent.click(btn('Properties'));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(
      expect.objectContaining({ start: null, end: 'props' }),
    );
  });

  it('an outside close returns focus to the strip button only if focus was in the sheet', () => {
    const { unmount } = render(frame({ defaultOpen: { start: 'catalog' } }));
    resize(400);
    screen.getByRole('textbox', { name: 'Search catalog' }).focus();
    fireEvent.pointerDown(document.body);
    expect(btn('Catalog')).toHaveFocus();
    unmount();

    render(frame({ defaultOpen: { start: 'catalog' } }));
    resize(400);
    const main = screen.getByRole('textbox', { name: 'Main field' });
    main.focus();
    fireEvent.pointerDown(main);
    expect(main).toHaveFocus();
  });

  it('Escape closes the sheet and focuses the strip button', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog' }, onOpenChange }));
    resize(400);
    screen.getByRole('textbox', { name: 'Search catalog' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(expect.objectContaining({ start: null }));
    expect(isShown('Catalog')).toBe(false);
    expect(btn('Catalog')).toHaveFocus();
  });

  it('keeps the panel element across the breakpoint', () => {
    render(frame({ defaultOpen: { start: 'catalog' } }));
    const before = region('Catalog');
    resize(400);
    expect(region('Catalog')).toBe(before);
    resize(1000);
    expect(region('Catalog')).toBe(before);
  });

  it('dismissing the sheet closes every area, so no other sheet appears', async () => {
    const onOpenChange = vi.fn();
    const both = { start: 'catalog', bottomStart: 'log' };
    const { unmount } = render(frame({ defaultOpen: both, onOpenChange }));
    resize(400);
    expect(isShown('Log')).toBe(true);
    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Main field' }));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(ALL_CLOSED);
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    unmount();

    onOpenChange.mockClear();
    render(frame({ defaultOpen: both, onOpenChange }));
    resize(400);
    await userEvent.click(screen.getByRole('button', { name: 'Hide Log' }));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(ALL_CLOSED);
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(btn('Log')).toHaveFocus();
  });

  it('the visible strip button closes every area', async () => {
    const onOpenChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog', bottomStart: 'log' }, onOpenChange }));
    resize(400);
    await userEvent.click(btn('Log'));
    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(ALL_CLOSED);
  });

  it('inside a Modal, a pointer-down on main still closes the sheet', () => {
    const onOpenChange = vi.fn();
    render(
      <Modal open onOpenChange={() => {}} aria-label="Dialog">
        {frame({ defaultOpen: { start: 'catalog' }, onOpenChange })}
      </Modal>,
    );
    resize(400);
    fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Main field' }));
    expect(onOpenChange).toHaveBeenCalledWith(ALL_CLOSED);
  });

  it('a pointer-down on a toolbar button inside main closes the sheet', () => {
    const onOpenChange = vi.fn();
    render(
      <ToolWindows
        tools={tools}
        collapseBelow="md"
        defaultOpen={{ start: 'catalog' }}
        onOpenChange={onOpenChange}
      >
        <div role="toolbar" aria-label="Main toolbar">
          <button type="button">Bold</button>
        </div>
      </ToolWindows>,
    );
    resize(400);
    fireEvent.pointerDown(btn('Bold'));
    expect(onOpenChange).toHaveBeenCalledWith(ALL_CLOSED);
  });

  it('inside a Modal, Escape closes the sheet and leaves the Modal open', async () => {
    const onModal = vi.fn();
    render(
      <Modal open onOpenChange={onModal} aria-label="Dialog">
        {frame({ defaultOpen: { start: 'catalog' } })}
      </Modal>,
    );
    resize(400);
    // Click, not .focus(): the Modal's initial-focus microtask would steal a sync focus.
    await userEvent.click(screen.getByRole('textbox', { name: 'Search catalog' }));
    await userEvent.keyboard('{Escape}');
    expect(isShown('Catalog')).toBe(false);
    expect(btn('Catalog')).toHaveFocus();
    expect(onModal).not.toHaveBeenCalled();
  });

  it('focus in a panel that narrow mode hides moves to its strip button', async () => {
    render(frame({ defaultOpen: { start: 'catalog' } }));
    await userEvent.click(btn('Log'));
    screen.getByRole('textbox', { name: 'Search catalog' }).focus();
    resize(400);
    expect(isShown('Catalog')).toBe(false);
    expect(btn('Catalog')).toHaveFocus();
  });
});
