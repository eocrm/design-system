import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useEffect, useState, type KeyboardEvent } from 'react';
import { ToolWindows, type ToolWindow, type ToolWindowsOpen } from './ToolWindows';
import { DropdownMenu } from '../DropdownMenu';
import { Modal } from '../Modal';
import { overlayStack } from '../_internal/overlay';

const tools: ToolWindow[] = [
  {
    id: 'catalog',
    label: 'Catalog',
    icon: <svg data-testid="icon" />,
    side: 'start',
    content: <input aria-label="Search catalog" />,
  },
  { id: 'layers', label: 'Layers', icon: null, side: 'start', content: <p>Layers body</p> },
  {
    id: 'log',
    label: 'Log',
    icon: null,
    side: 'start',
    group: 'bottom',
    content: <p>Log body</p>,
  },
  {
    id: 'props',
    label: 'Properties',
    icon: null,
    side: 'end',
    content: <p>Props body</p>,
    actions: <button type="button">Pin</button>,
  },
];

const strip = (name: string) => screen.getByRole('toolbar', { name });
const btn = (name: string) => screen.getByRole('button', { name });
const panel = (name: string) => screen.getByRole('region', { name });

describe('ToolWindows', () => {
  it('renders a named vertical toolbar per side with only its non-empty groups', () => {
    render(
      <ToolWindows tools={tools.filter((t) => t.id !== 'log')}>
        <div>main</div>
      </ToolWindows>,
    );
    const start = strip('Start tool windows');
    expect(start).toHaveAttribute('aria-orientation', 'vertical');
    expect(
      within(start)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Catalog', 'Layers']);
    expect(start.querySelectorAll('[data-group]')).toHaveLength(1);
    expect(strip('End tool windows')).toBeInTheDocument();
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('main')).toBeInTheDocument();
  });

  it('renders no strip for a side without tools', () => {
    render(
      <ToolWindows tools={tools.filter((t) => t.side === 'start')}>
        <div />
      </ToolWindows>,
    );
    expect(screen.queryByRole('toolbar', { name: 'End tool windows' })).toBeNull();
    expect(strip('Start tool windows').querySelectorAll('[data-group]')).toHaveLength(2);
  });

  it('clicking a tool opens its panel and reports the full open record', async () => {
    const onOpenChange = vi.fn();
    render(
      <ToolWindows tools={tools} onOpenChange={onOpenChange}>
        <div />
      </ToolWindows>,
    );
    expect(btn('Catalog')).toHaveAttribute('aria-expanded', 'false');
    expect(btn('Catalog')).not.toHaveAttribute('aria-controls');
    await userEvent.click(btn('Catalog'));
    expect(btn('Catalog')).toHaveAttribute('aria-expanded', 'true');
    expect(btn('Catalog').getAttribute('aria-controls')).toBe(panel('Catalog').id);
    expect(onOpenChange).toHaveBeenLastCalledWith({
      start: 'catalog',
      end: null,
      bottomStart: null,
      bottomEnd: null,
    });
  });

  it('one tool per area: opening another replaces it; other areas open together', async () => {
    const onOpenChange = vi.fn();
    render(
      <ToolWindows tools={tools} onOpenChange={onOpenChange}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Catalog'));
    await userEvent.click(btn('Layers'));
    expect(btn('Catalog')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Catalog' })).toBeNull(); // hidden
    await userEvent.click(btn('Log'));
    await userEvent.click(btn('Properties'));
    expect(onOpenChange).toHaveBeenLastCalledWith({
      start: 'layers',
      end: 'props',
      bottomStart: 'log',
      bottomEnd: null,
    });
    for (const name of ['Layers', 'Log', 'Properties']) expect(panel(name)).toBeVisible();
  });

  it('clicking the open tool closes it and keeps focus on the button', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Layers'));
    await userEvent.click(btn('Layers'));
    expect(btn('Layers')).toHaveAttribute('aria-expanded', 'false');
    expect(btn('Layers')).toHaveFocus();
  });

  it('roves one tab stop per strip across groups with Up/Down/Home/End', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    const start = within(strip('Start tool windows')).getAllByRole('button');
    expect(start.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    expect(btn('Properties').tabIndex).toBe(0);
    start[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(btn('Layers')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(btn('Log')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(btn('Catalog')).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    expect(btn('Log')).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(btn('Catalog')).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(btn('Log')).toHaveFocus();
    expect(start.map((b) => b.tabIndex)).toEqual([-1, -1, 0]);
  });

  it('opening moves focus to the first focusable in the panel, else the panel', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Catalog'));
    expect(screen.getByRole('textbox', { name: 'Search catalog' })).toHaveFocus();
    btn('Layers').focus();
    await userEvent.keyboard('{Enter}');
    expect(panel('Layers')).toHaveFocus();
  });

  it('Escape in a panel focuses its strip button and leaves it open', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Catalog'));
    await userEvent.keyboard('{Escape}');
    expect(btn('Catalog')).toHaveFocus();
    expect(panel('Catalog')).toBeVisible();
  });

  it('escape already handled is ignored', async () => {
    const handled: ToolWindow = {
      id: 'x',
      label: 'X',
      icon: null,
      side: 'start',
      content: (
        <input
          aria-label="inner"
          onKeyDown={(e: KeyboardEvent) => e.key === 'Escape' && e.preventDefault()}
        />
      ),
    };
    render(
      <ToolWindows tools={[handled]}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('X'));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('textbox', { name: 'inner' })).toHaveFocus();
  });

  it('Hide closes the panel and focuses the strip button', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Properties'));
    expect(within(panel('Properties')).getByRole('button', { name: 'Pin' })).toBeInTheDocument();
    await userEvent.click(
      within(panel('Properties')).getByRole('button', { name: 'Hide Properties' }),
    );
    expect(btn('Properties')).toHaveAttribute('aria-expanded', 'false');
    expect(btn('Properties')).toHaveFocus();
  });

  it('mounts content on first open only and keeps it mounted after closing', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    expect(screen.queryByRole('textbox', { name: 'Search catalog' })).toBeNull();
    await userEvent.click(btn('Catalog'));
    await userEvent.type(screen.getByRole('textbox', { name: 'Search catalog' }), 'sofa');
    await userEvent.click(btn('Catalog'));
    expect(btn('Catalog')).toHaveAttribute('aria-controls');
    expect(document.getElementById(btn('Catalog').getAttribute('aria-controls')!)).toHaveAttribute(
      'hidden',
    );
    await userEvent.click(btn('Catalog'));
    expect(screen.getByRole('textbox', { name: 'Search catalog' })).toHaveValue('sofa');
  });

  it('a controlled open change from props does not move focus', async () => {
    const { rerender } = render(
      <ToolWindows tools={tools} open={{ start: null }}>
        <button type="button">outside</button>
      </ToolWindows>,
    );
    btn('outside').focus();
    rerender(
      <ToolWindows tools={tools} open={{ start: 'catalog' }}>
        <button type="button">outside</button>
      </ToolWindows>,
    );
    expect(panel('Catalog')).toBeVisible();
    expect(btn('outside')).toHaveFocus();
  });

  it('controls each key independently', async () => {
    const onOpenChange = vi.fn();
    render(
      <ToolWindows tools={tools} open={{ start: 'layers' }} onOpenChange={onOpenChange}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Catalog')); // controlled key: parent ignores it
    expect(btn('Layers')).toHaveAttribute('aria-expanded', 'true');
    expect(onOpenChange).toHaveBeenLastCalledWith(expect.objectContaining({ start: 'catalog' }));
    await userEvent.click(btn('Properties')); // uncontrolled key
    expect(btn('Properties')).toHaveAttribute('aria-expanded', 'true');
  });

  it('ignores open ids that do not belong to the area', () => {
    render(
      <ToolWindows tools={tools} defaultOpen={{ start: 'props', end: 'nope', bottomStart: 'log' }}>
        <div />
      </ToolWindows>,
    );
    expect(btn('Properties')).toHaveAttribute('aria-expanded', 'false');
    expect(btn('Log')).toHaveAttribute('aria-expanded', 'true');
  });

  it('removing an open tool drops its panel and returns focus to the strip', async () => {
    function Harness() {
      const [list, setList] = useState(tools);
      return (
        <ToolWindows
          tools={list}
          defaultOpen={{ start: 'catalog' }}
          onKeyDown={(e) => e.key === 'Delete' && setList(tools.slice(1))}
        >
          <div />
        </ToolWindows>
      );
    }
    render(<Harness />);
    screen.getByRole('textbox', { name: 'Search catalog' }).focus();
    await userEvent.keyboard('{Delete}');
    expect(screen.queryByRole('region', { name: 'Catalog' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Search catalog' })).toBeNull();
    expect(btn('Layers')).toHaveFocus();
  });

  it('lost-focus recovery ignores toolbars inside main', async () => {
    const endOnly = tools.filter((tool) => tool.side === 'end');
    function Harness() {
      const [list, setList] = useState(endOnly);
      return (
        <ToolWindows
          tools={list}
          defaultOpen={{ end: 'props' }}
          onKeyDown={(e) => e.key === 'Delete' && setList([])}
        >
          <div role="toolbar" aria-label="Main toolbar">
            <button type="button" tabIndex={0}>
              Bold
            </button>
          </div>
        </ToolWindows>
      );
    }
    render(<Harness />);
    within(panel('Properties')).getByRole('button', { name: 'Pin' }).focus();
    await userEvent.keyboard('{Delete}');
    expect(screen.queryByRole('region', { name: 'Properties' })).toBeNull();
    expect(btn('Bold')).not.toHaveFocus();
  });

  it('inside a Modal, Escape in a panel focuses the strip; the next Escape closes the Modal', async () => {
    function Host() {
      const [open, setOpen] = useState(true);
      return (
        <Modal open={open} onOpenChange={setOpen} aria-label="Host">
          <ToolWindows tools={tools} defaultOpen={{ start: 'catalog' }}>
            <div />
          </ToolWindows>
        </Modal>
      );
    }
    render(<Host />);
    // Click, not .focus(): the Modal's initial-focus microtask would steal a sync focus.
    await userEvent.click(screen.getByRole('textbox', { name: 'Search catalog' }));
    await userEvent.keyboard('{Escape}');
    expect(btn('Catalog')).toHaveFocus();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(overlayStack.hasOpenFloating()).toBe(false);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('an inner control that handles Escape (checking hasOpenFloating) acts first; the panel stays', async () => {
    const onInnerEscape = vi.fn();
    const inner: ToolWindow = {
      id: 'canvas',
      label: 'Canvas',
      icon: null,
      side: 'start',
      // The FlowCanvas pattern: an element-scoped Escape handler gated on #274.
      content: (
        <input
          aria-label="Canvas field"
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== 'Escape' || overlayStack.hasOpenFloating()) return;
            e.preventDefault();
            e.stopPropagation();
            onInnerEscape();
          }}
        />
      ),
    };
    render(
      <ToolWindows tools={[inner]} defaultOpen={{ start: 'canvas' }}>
        <div />
      </ToolWindows>,
    );
    screen.getByRole('textbox', { name: 'Canvas field' }).focus();
    await userEvent.keyboard('{Escape}');
    expect(onInnerEscape).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: 'Canvas field' })).toHaveFocus();
    expect(panel('Canvas')).toBeVisible();
  });

  it('forwards the ref, merges className and spreads native props', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <ToolWindows tools={tools} ref={ref} className="extra" data-testid="tw" id="frame">
        <div />
      </ToolWindows>,
    );
    expect(ref.current).toBe(container.firstElementChild);
    expect(ref.current).toHaveClass('extra');
    expect(ref.current!.className).toMatch(/root/);
    expect(ref.current).toHaveAttribute('id', 'frame');
    expect(ref.current).toHaveAttribute('data-testid', 'tw');
  });

  it('hides the bottom area wrapper once both bottom areas are closed again', async () => {
    render(
      <ToolWindows tools={tools}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Log'));
    const wrapper = panel('Log').parentElement!;
    expect(wrapper).not.toHaveAttribute('hidden');
    await userEvent.click(btn('Log'));
    expect(wrapper).toHaveAttribute('hidden');
  });

  it('size variables win over a consumer style', () => {
    const { container } = render(
      <ToolWindows
        tools={tools}
        style={{ ['--tool-windows-start' as string]: '1px', color: 'red' }}
      >
        <div />
      </ToolWindows>,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--tool-windows-start')).toBe('280px');
    expect(root.style.color).toBe('red');
  });

  it('Escape closing a portaled menu opened from the panel does not move focus to the strip', async () => {
    const withMenu: ToolWindow = {
      id: 'm',
      label: 'Menu tool',
      icon: null,
      side: 'start',
      content: (
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open menu</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      ),
    };
    render(
      <ToolWindows tools={[withMenu]}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Menu tool'));
    await userEvent.click(btn('Open menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(btn('Menu tool')).not.toHaveFocus();
    expect(panel('Menu tool')).toBeVisible();
  });

  it('moves focus in when a controlled parent commits open a render later', async () => {
    function Deferred() {
      const [requested, setRequested] = useState<ToolWindowsOpen | null>(null);
      const [open, setOpen] = useState<Partial<ToolWindowsOpen>>({ start: null });
      useEffect(() => {
        if (requested) setOpen(requested);
      }, [requested]);
      return (
        <ToolWindows tools={tools} open={open} onOpenChange={setRequested}>
          <div />
        </ToolWindows>
      );
    }
    render(<Deferred />);
    await userEvent.click(btn('Catalog'));
    expect(screen.getByRole('textbox', { name: 'Search catalog' })).toHaveFocus();
  });

  it('a request the parent ignored does not let a later prop-driven open take focus', async () => {
    const { rerender } = render(
      <ToolWindows tools={tools} open={{ start: null }}>
        <div />
      </ToolWindows>,
    );
    await userEvent.click(btn('Catalog')); // parent ignores onOpenChange
    await new Promise((resolve) => setTimeout(resolve, 0)); // the request expires
    rerender(
      <ToolWindows tools={tools} open={{ start: 'catalog' }}>
        <div />
      </ToolWindows>,
    );
    expect(panel('Catalog')).toBeVisible();
    expect(btn('Catalog')).toHaveFocus();
  });

  it('reports duplicate tool ids in dev', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ToolWindows tools={[...tools, { ...tools[0], label: 'Again' }]}>
        <div />
      </ToolWindows>,
    );
    expect(error).toHaveBeenCalledWith(expect.stringContaining(`duplicated: ${tools[0].id}`));
    error.mockRestore();
  });
});

// DS-120: splitterHitArea re-points the hit token on the root, one preset class
// each; unset, the root carries none, so an inherited token override applies.
describe('splitterHitArea', () => {
  const frame = (hit?: 'sm' | 'md' | 'lg') =>
    render(
      <ToolWindows data-testid="frame" tools={tools} splitterHitArea={hit}>
        <div />
      </ToolWindows>,
    );
  // jsdom applies no stylesheet: the class → token mapping is pinned in
  // ToolWindows.styles.test.ts, the rendered width in the Playwright spec.
  it.each([
    ['sm', /hitSm/],
    ['md', /hitMd/],
    ['lg', /hitLg/],
  ] as const)('%s puts its preset class on the root', (hit, cls) => {
    frame(hit);
    expect(screen.getByTestId('frame').className).toMatch(cls);
  });

  it('unset adds no preset class, leaving the token to the cascade', () => {
    frame();
    expect(screen.getByTestId('frame').className).not.toMatch(/hit(Sm|Md|Lg)/);
  });
});

describe('panel headings (DS-132)', () => {
  const open = { start: 'catalog' };

  it('titles are plain text by default and a heading of headingLevel when set', () => {
    const { rerender } = render(
      <ToolWindows tools={tools} defaultOpen={open}>
        <div />
      </ToolWindows>,
    );
    expect(screen.queryByRole('heading')).toBeNull();
    rerender(
      <ToolWindows tools={tools} defaultOpen={open} headingLevel={2}>
        <div />
      </ToolWindows>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Catalog' })).toBeInTheDocument();
    expect(panel('Catalog')).toBeInTheDocument();
  });

  it('titleId names the title, which then takes focus from code but is no Tab stop', async () => {
    const named = tools.map((t) => (t.id === 'props' ? { ...t, titleId: 'props-title' } : t));
    function App() {
      const [end, setEnd] = useState<string | null>(null);
      useEffect(() => {
        if (end) document.getElementById('props-title')?.focus();
      }, [end]);
      return (
        <ToolWindows
          tools={named}
          headingLevel={3}
          open={{ end }}
          onOpenChange={(next) => setEnd(next.end)}
        >
          <button onClick={() => setEnd('props')}>Show properties</button>
        </ToolWindows>
      );
    }
    render(<App />);
    await userEvent.click(btn('Show properties'));
    const title = screen.getByRole('heading', { level: 3, name: 'Properties' });
    expect(title).toHaveFocus();
    expect(title).toHaveAttribute('tabindex', '-1');
    expect(panel('Properties')).toHaveAttribute('aria-labelledby', 'props-title');
  });

  it('a title without titleId takes no focus', () => {
    render(
      <ToolWindows tools={tools} defaultOpen={open} headingLevel={2}>
        <div />
      </ToolWindows>,
    );
    expect(screen.getByRole('heading')).not.toHaveAttribute('tabindex');
  });
});

describe('strip button count (DS-132)', () => {
  const counted = (count?: number) => tools.map((t) => (t.id === 'catalog' ? { ...t, count } : t));
  const renderCount = (count?: number) =>
    render(
      <ToolWindows tools={counted(count)} defaultOpen={{ start: 'catalog' }}>
        <div />
      </ToolWindows>,
    );

  it('joins the button name, not the panel, Hide or splitter names', () => {
    renderCount(3);
    expect(btn('Catalog 3')).toBeInTheDocument();
    expect(panel('Catalog')).toBeInTheDocument();
    expect(btn('Hide Catalog')).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: 'Resize Catalog' })).toBeInTheDocument();
  });

  it.each([
    [0, 'Catalog 0'],
    [99, 'Catalog 99'],
    [100, 'Catalog 99+'],
    [undefined, 'Catalog'],
  ])('count %s reads "%s"', (count, name) => {
    renderCount(count);
    expect(btn(name)).toBeInTheDocument();
  });
});
