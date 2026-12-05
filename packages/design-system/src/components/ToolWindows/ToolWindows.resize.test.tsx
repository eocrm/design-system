import { fireEvent, render, screen } from '@testing-library/react';
import { ToolWindows, type ToolWindow, type ToolWindowsProps } from './ToolWindows';

const tools: ToolWindow[] = [
  { id: 'catalog', label: 'Catalog', icon: null, side: 'start', content: null },
  { id: 'props', label: 'Properties', icon: null, side: 'end', content: null },
  { id: 'log', label: 'Log', icon: null, side: 'start', group: 'bottom', content: null },
  { id: 'output', label: 'Output', icon: null, side: 'end', group: 'bottom', content: null },
];

// Frame 1200x800, 40px strips, 1px splitter lines (DS-120); the ResizeObserver stub lets useSize measure.
const FRAME = { width: 1200, height: 800 };
const STRIP = 40;
const SPLITTER = 1;
function stubFrame() {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  // Layout sizes (offsetWidth / offsetHeight): what the frame measures.
  const size = (el: HTMLElement) => {
    if (el.getAttribute('role') === 'toolbar') return { width: STRIP, height: 0 };
    if (el.getAttribute('role') === 'separator') {
      const vertical = el.getAttribute('aria-orientation') === 'vertical';
      return { width: vertical ? SPLITTER : 0, height: vertical ? 0 : SPLITTER };
    }
    return FRAME;
  };
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return size(this).width;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return size(this).height;
  });
  // A transformed ancestor (a Modal's scale(0.96) entrance) scales the client rect; ignored.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const { width, height } = size(this);
    return { width: width * 0.96, height: height * 0.96 } as DOMRect;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sep = (name: string) => screen.getByRole('separator', { name });
const root = () => screen.getByTestId('frame');
const frame = (props: Partial<ToolWindowsProps>) => (
  <ToolWindows data-testid="frame" tools={tools} {...props}>
    <div />
  </ToolWindows>
);

describe('ToolWindows resizing', () => {
  beforeEach(stubFrame);

  it('a keyboard step on the start splitter grows the panel and reports the full sizes', () => {
    const onSizeChange = vi.fn();
    render(frame({ defaultOpen: { start: 'catalog' }, onSizeChange }));
    const s = sep('Resize Catalog');
    expect(s).toHaveAttribute('aria-orientation', 'vertical');
    expect(s.getAttribute('aria-controls')).toBe(
      screen.getByRole('region', { name: 'Catalog' }).id,
    );
    // max = 1200 - 2*40 strips - 1 splitter - 240 main (end closed)
    expect(s).toHaveAttribute('aria-valuemax', '879');
    fireEvent.keyDown(s, { key: 'ArrowRight' });
    expect(onSizeChange).toHaveBeenCalledWith({
      start: 296,
      end: 280,
      bottom: 240,
      bottomSplit: 0.5,
    });
    expect(s).toHaveAttribute('aria-valuenow', '296');
    expect(root().style.getPropertyValue('--tool-windows-start')).toBe('296px');
  });

  it('end and bottom splitters shrink their panel toward increasing x / y', () => {
    const onSizeChange = vi.fn();
    render(frame({ defaultOpen: { end: 'props', bottomStart: 'log' }, onSizeChange }));
    fireEvent.keyDown(sep('Resize Properties'), { key: 'ArrowRight' });
    expect(onSizeChange).toHaveBeenLastCalledWith(expect.objectContaining({ end: 264 }));
    const bottom = sep('Resize Log');
    expect(bottom).toHaveAttribute('aria-orientation', 'horizontal');
    expect(bottom).toHaveAttribute('aria-valuemax', '639'); // 800 - 1 splitter - 160 main
    fireEvent.keyDown(bottom, { key: 'ArrowDown', shiftKey: true });
    expect(onSizeChange).toHaveBeenLastCalledWith(expect.objectContaining({ bottom: 176 }));
  });

  it('renders a controlled size clamped to its max without echoing it back', () => {
    const onSizeChange = vi.fn();
    render(frame({ open: { start: 'catalog' }, sizes: { start: 9999 }, onSizeChange }));
    expect(sep('Resize Catalog')).toHaveAttribute('aria-valuenow', '879');
    expect(root().style.getPropertyValue('--tool-windows-start')).toBe('879px');
    expect(onSizeChange).not.toHaveBeenCalled();
  });

  it('a side limited by the other open side uses its rendered size', () => {
    render(frame({ defaultOpen: { start: 'catalog', end: 'props' }, sizes: { end: 9999 } }));
    // chrome = 80 strips + 2*1 splitters; end: 1200 - 82 - 280 - 240 = 598; start: 1200 - 82 - 598 - 240 = 280
    expect(sep('Resize Properties')).toHaveAttribute('aria-valuenow', '598');
    expect(sep('Resize Catalog')).toHaveAttribute('aria-valuemax', '280');
  });

  it('falls back to the default for a non-finite size', () => {
    render(frame({ defaultOpen: { start: 'catalog' }, sizes: { start: Number.NaN } }));
    expect(sep('Resize Catalog')).toHaveAttribute('aria-valuenow', '280');
  });

  it('a controlled size follows a drag live, then the parent value after release', () => {
    const onSizeChange = vi.fn();
    render(frame({ open: { start: 'catalog' }, sizes: { start: 300 }, onSizeChange }));
    const s = sep('Resize Catalog');
    fireEvent.pointerDown(s, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(s, { clientX: 150, pointerId: 1 });
    expect(s).toHaveAttribute('aria-valuenow', '350');
    expect(onSizeChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(s, { clientX: 150, pointerId: 1 });
    expect(onSizeChange).toHaveBeenCalledWith(expect.objectContaining({ start: 350 }));
    expect(s).toHaveAttribute('aria-valuenow', '300');
  });

  it('a drag cut short by its splitter unmounting drops the live value', () => {
    const { rerender } = render(frame({ open: { start: 'catalog' }, sizes: { start: 300 } }));
    const s = sep('Resize Catalog');
    fireEvent.pointerDown(s, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(s, { clientX: 150, pointerId: 1 });
    // The area closes mid-drag (same path as crossing collapseBelow): no pointerup ever arrives.
    rerender(frame({ open: { start: null }, sizes: { start: 300 } }));
    rerender(frame({ open: { start: 'catalog' }, sizes: { start: 300 } }));
    expect(sep('Resize Catalog')).toHaveAttribute('aria-valuenow', '300');
  });

  it('a drag released where it started leaves the controlled size in charge', () => {
    const { rerender } = render(frame({ open: { start: 'catalog' }, sizes: { start: 300 } }));
    const s = sep('Resize Catalog');
    fireEvent.pointerDown(s, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(s, { clientX: 150, pointerId: 1 });
    fireEvent.pointerMove(s, { clientX: 100, pointerId: 1 });
    fireEvent.pointerUp(s, { clientX: 100, pointerId: 1 });
    rerender(frame({ open: { start: 'catalog' }, sizes: { start: 400 } }));
    expect(s).toHaveAttribute('aria-valuenow', '400');
  });

  it('the split splitter appears only with both bottom areas open and works in percent', () => {
    const onSizeChange = vi.fn();
    const { rerender } = render(frame({ open: { bottomStart: 'log' }, onSizeChange }));
    expect(screen.queryByRole('separator', { name: 'Resize bottom panels' })).toBeNull();
    rerender(frame({ open: { bottomStart: 'log', bottomEnd: 'output' }, onSizeChange }));
    const split = sep('Resize bottom panels');
    expect(split).toHaveAttribute('aria-valuenow', '50');
    expect(split).toHaveAttribute('aria-valuemin', '20');
    expect(split).toHaveAttribute('aria-valuemax', '80');
    expect(split).toHaveAttribute('aria-valuetext', '50%');
    expect(sep('Resize Log, Output')).toBeInTheDocument();
    fireEvent.keyDown(split, { key: 'ArrowRight' });
    expect(onSizeChange.mock.calls.at(-1)![0].bottomSplit).toBe(0.55);
    // 10px over a 1120px bottom area (frame minus strips): 0.55 + 10/1120, rounded to 4 decimals.
    fireEvent.pointerDown(split, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(split, { clientX: 110, pointerId: 1 });
    fireEvent.pointerUp(split, { clientX: 110, pointerId: 1 });
    expect(onSizeChange.mock.calls.at(-1)![0].bottomSplit).toBe(0.5589);
  });

  it('renders no splitters for closed areas', () => {
    const { rerender } = render(frame({}));
    expect(screen.queryAllByRole('separator')).toHaveLength(0);
    rerender(frame({ open: { end: 'props' } }));
    expect(screen.getAllByRole('separator').map((s) => s.getAttribute('aria-label'))).toEqual([
      'Resize Properties',
    ]);
  });
});

describe('ToolWindows resizing before measurement', () => {
  it('keeps the stored size and reports it as the max until the frame is measured', () => {
    render(frame({ defaultOpen: { start: 'catalog' }, defaultSizes: { start: 400 } }));
    const s = sep('Resize Catalog');
    expect(s).toHaveAttribute('aria-valuenow', '400');
    expect(s).toHaveAttribute('aria-valuemin', '160');
    expect(s).toHaveAttribute('aria-valuemax', '400');
  });
});
