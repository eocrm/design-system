import { act, fireEvent, render, screen } from '@testing-library/react';
import type { CSSProperties } from 'react';
import { ToolWindows, type ToolWindow, type ToolWindowsProps } from './ToolWindows';

// DS-122: panels animate open / close. jsdom runs no transitions, so these pin
// the wiring: when the root carries the transition class, and when a closing
// panel finally hides. The motion itself is checked in Chromium (see the batch
// report); jsdom has no stylesheet, so the token is set inline on the root.
const tools: ToolWindow[] = [
  { id: 'catalog', label: 'Catalog', icon: null, side: 'start', content: <p>Catalog body</p> },
  { id: 'layers', label: 'Layers', icon: null, side: 'start', content: <p>Layers body</p> },
];
const MOTION = { '--tool-windows-motion': '140ms ease-out' } as CSSProperties;

const frame = (props: Partial<ToolWindowsProps> = {}) => (
  <ToolWindows data-testid="frame" tools={tools} style={MOTION} {...props}>
    <div />
  </ToolWindows>
);
const root = () => screen.getByTestId('frame');
const animating = () => /animating/.test(root().className);
const btn = (name: string) => screen.getByRole('button', { name });
const panel = (name: string) => document.getElementById(btn(name).getAttribute('aria-controls')!)!;

function reducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => reducedMotion(false));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ToolWindows motion (DS-122)', () => {
  it('the open state on mount appears without animating', () => {
    render(frame({ defaultOpen: { start: 'catalog' } }));
    expect(animating()).toBe(false);
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
  });

  it('opening an area animates until its transition ends', () => {
    render(frame());
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(true);
    fireEvent.transitionEnd(root());
    expect(animating()).toBe(false);
  });

  it('switching tools within an open area does not animate', () => {
    render(frame({ defaultOpen: { start: 'catalog' } }));
    fireEvent.click(btn('Layers'));
    expect(animating()).toBe(false);
    expect(panel('Layers')).not.toHaveAttribute('hidden');
    expect(panel('Catalog')).toHaveAttribute('hidden');
  });

  it('under reduced motion nothing animates and a close hides at once', () => {
    reducedMotion(true);
    render(frame());
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(false);
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(false);
    expect(panel('Catalog')).toHaveAttribute('hidden');
  });

  it('a token without a duration turns motion off', () => {
    render(frame({ style: { '--tool-windows-motion': '0s' } as CSSProperties }));
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(false);
  });

  it('a closing panel stays painted until transitionend; aria-expanded flips at once', () => {
    render(frame({ defaultOpen: { start: 'catalog' } }));
    fireEvent.click(btn('Catalog'));
    expect(btn('Catalog')).toHaveAttribute('aria-expanded', 'false');
    expect(animating()).toBe(true);
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    // A transition inside the panel is not the frame's.
    fireEvent.transitionEnd(screen.getByText('Catalog body'));
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    fireEvent.transitionEnd(root());
    expect(panel('Catalog')).toHaveAttribute('hidden');
    expect(animating()).toBe(false);
  });

  it('without transitionend the close ends on a fallback timer (duration + 50ms slack)', () => {
    vi.useFakeTimers();
    render(frame({ defaultOpen: { start: 'catalog' } }));
    fireEvent.click(btn('Catalog'));
    act(() => vi.advanceTimersByTime(189));
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    act(() => vi.advanceTimersByTime(1));
    expect(panel('Catalog')).toHaveAttribute('hidden');
    expect(animating()).toBe(false);
  });

  it('reopening mid-close reverses: the panel never hides', () => {
    vi.useFakeTimers();
    render(frame({ defaultOpen: { start: 'catalog' } }));
    fireEvent.click(btn('Catalog'));
    act(() => vi.advanceTimersByTime(70));
    fireEvent.click(btn('Catalog'));
    expect(btn('Catalog')).toHaveAttribute('aria-expanded', 'true');
    expect(animating()).toBe(true);
    // The first close's timer must not hide the reopened panel.
    act(() => vi.advanceTimersByTime(150));
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    act(() => vi.advanceTimersByTime(100));
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    expect(animating()).toBe(false);
  });

  it('a splitter drag or keyboard step drops the transition class so sizes follow at once', () => {
    render(frame());
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(true);
    const s = screen.getByRole('separator', { name: 'Resize Catalog' });
    fireEvent.pointerDown(s, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(s, { clientX: 150, pointerId: 1 });
    expect(animating()).toBe(false);
    fireEvent.pointerUp(s, { clientX: 150, pointerId: 1 });
    fireEvent.click(btn('Catalog'));
    fireEvent.click(btn('Catalog'));
    expect(animating()).toBe(true);
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize Catalog' }), {
      key: 'ArrowLeft',
    });
    expect(animating()).toBe(false);
  });

  it('a closing panel is inert and focus inside it moves to its strip button', () => {
    const { rerender } = render(frame({ open: { start: 'catalog' } }));
    const input = document.createElement('input');
    panel('Catalog').querySelector('p')!.append(input);
    input.focus();
    rerender(frame({ open: { start: null } }));
    expect(panel('Catalog')).not.toHaveAttribute('hidden');
    expect(panel('Catalog')).toHaveAttribute('inert');
    expect(btn('Catalog')).toHaveFocus();
    fireEvent.transitionEnd(root());
    expect(panel('Catalog')).toHaveAttribute('hidden');
    expect(panel('Catalog')).not.toHaveAttribute('inert');
  });
});
