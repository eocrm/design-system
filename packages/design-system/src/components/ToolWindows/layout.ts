/**
 * Where a tool's panel opens: `start` / `end` side panels (top group of that
 * side's strip) or `bottomStart` / `bottomEnd` under main (bottom group).
 */
export type ToolWindowArea = 'start' | 'end' | 'bottomStart' | 'bottomEnd';
/** Panel sizes of a ToolWindows frame. */
export interface ToolWindowSizes {
  /** Start side panel width, px. */
  start: number;
  /** End side panel width, px. */
  end: number;
  /** Bottom area height, px. */
  bottom: number;
  /** `bottomStart`'s share (0..1) of the bottom area when both bottom panels are open. */
  bottomSplit: number;
}
/** Open tool id per area (`null` = that area is closed). */
export type ToolWindowsOpen = Record<ToolWindowArea, string | null>;
export interface Range {
  min: number;
  max: number;
}

export const DEFAULT_SIZES: ToolWindowSizes = {
  start: 280,
  end: 280,
  bottom: 240,
  bottomSplit: 0.5,
};
export const LIMITS = {
  sideMin: 160,
  bottomMin: 120,
  mainMinW: 240,
  mainMinH: 160,
  splitMin: 0.2,
  splitMax: 0.8,
} as const;

export const AREAS: readonly ToolWindowArea[] = ['start', 'end', 'bottomStart', 'bottomEnd'];

type ToolLike = { id: string; side: 'start' | 'end'; group?: 'top' | 'bottom' };

export function areaOf(tool: Omit<ToolLike, 'id'>): ToolWindowArea {
  if (tool.group === 'bottom') return tool.side === 'start' ? 'bottomStart' : 'bottomEnd';
  return tool.side;
}

export function normalizeOpen(
  open: Partial<ToolWindowsOpen>,
  tools: readonly ToolLike[],
): ToolWindowsOpen {
  const result: ToolWindowsOpen = { start: null, end: null, bottomStart: null, bottomEnd: null };
  for (const area of AREAS) {
    const id = open[area];
    if (id != null && tools.some((t) => t.id === id && areaOf(t) === area)) result[area] = id;
  }
  return result;
}

/**
 * A measured frame. `chromeW` is the horizontal space that is neither panel nor
 * main (both strips and the open vertical splitters); `chromeH` the vertical
 * space taken by the open bottom splitter.
 */
export interface Frame {
  width: number;
  height: number;
  chromeW: number;
  chromeH: number;
}

export function sizeRanges(
  frame: Frame,
  open: ToolWindowsOpen,
  sizes: ToolWindowSizes,
): { start: Range; end: Range; bottom: Range; bottomSplit: Range } {
  const { width, height, chromeW, chromeH } = frame;
  const side = (other: number, otherOpen: boolean): Range => ({
    min: LIMITS.sideMin,
    max: Math.max(LIMITS.sideMin, width - chromeW - (otherOpen ? other : 0) - LIMITS.mainMinW),
  });
  return {
    start: side(sizes.end, open.end !== null),
    end: side(sizes.start, open.start !== null),
    bottom: {
      min: LIMITS.bottomMin,
      max: Math.max(LIMITS.bottomMin, height - chromeH - LIMITS.mainMinH),
    },
    bottomSplit: { min: LIMITS.splitMin, max: LIMITS.splitMax },
  };
}

const clamp = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, v));

export function clampSizes(
  sizes: ToolWindowSizes,
  ranges: ReturnType<typeof sizeRanges>,
): ToolWindowSizes {
  return {
    start: clamp(sizes.start, ranges.start),
    end: clamp(sizes.end, ranges.end),
    bottom: clamp(sizes.bottom, ranges.bottom),
    bottomSplit: clamp(sizes.bottomSplit, ranges.bottomSplit),
  };
}

/**
 * Sizes to render plus the ranges to report, for a frame that has been measured.
 * When both sides don't fit, start wins: it is fitted leaving end only its
 * minimum, then end takes what is left. The ranges are computed from the fitted
 * sizes, so every size lies within its range (as aria-valuenow / min / max).
 *
 * An unmeasured frame (width or height 0: first render, SSR, no ResizeObserver)
 * has no limits yet: only the minimums apply, and each max is the size itself,
 * since aria-valuemax must be finite.
 */
export function fitSizes(
  frame: Frame,
  open: ToolWindowsOpen,
  sizes: ToolWindowSizes,
): { sizes: ToolWindowSizes; ranges: ReturnType<typeof sizeRanges> } {
  if (frame.width <= 0 || frame.height <= 0) {
    const atMin = (min: number, v: number): Range => ({ min, max: Math.max(min, v) });
    const ranges = {
      start: atMin(LIMITS.sideMin, sizes.start),
      end: atMin(LIMITS.sideMin, sizes.end),
      bottom: atMin(LIMITS.bottomMin, sizes.bottom),
      bottomSplit: { min: LIMITS.splitMin, max: LIMITS.splitMax },
    };
    return { sizes: clampSizes(sizes, ranges), ranges };
  }
  const endAtMin = { ...sizes, end: LIMITS.sideMin };
  const start = clamp(sizes.start, sizeRanges(frame, open, endAtMin).start);
  const rest = clampSizes(sizes, sizeRanges(frame, open, { ...sizes, start }));
  const fitted = { ...rest, start };
  return { sizes: fitted, ranges: sizeRanges(frame, open, fitted) };
}

/** Narrow mode shows one tool: the most recently opened that is still open, else the first open by area order. */
export function narrowVisible(open: ToolWindowsOpen, lastOpened: readonly string[]): string | null {
  const openIds = AREAS.map((a) => open[a]).filter((id): id is string => id !== null);
  for (let i = lastOpened.length - 1; i >= 0; i--) {
    if (openIds.includes(lastOpened[i]!)) return lastOpened[i]!;
  }
  return openIds[0] ?? null;
}

/**
 * Open/close motion (DS-122). `seen` / `sheet` / `narrow` are the inputs at the
 * last step; `closing` maps an area to the tool still painted while its close
 * animates; `active` puts the transition class on the root, `seq` restarts its
 * end timer.
 */
export interface Motion {
  seen: ToolWindowsOpen;
  sheet: string | null;
  narrow: boolean;
  closing: Partial<Record<ToolWindowArea, string>>;
  active: boolean;
  seq: number;
}

/**
 * The next motion state, or `null` when nothing changed. Animates only when a
 * panel track opens or closes (wide) or the sheet appears or goes (narrow) —
 * never a tool switch within an open area, and never a crossing of the narrow
 * breakpoint (that cancels any running motion). When a panel opens or closes
 * and `canAnimate()` is false (reduced motion, zero duration), the change
 * applies instantly.
 */
export function stepMotion(
  m: Motion,
  open: ToolWindowsOpen,
  sheet: string | null,
  narrow: boolean,
  /** Asked only when a panel actually opens or closes (it reads layout). */
  canAnimate: () => boolean,
): Motion | null {
  if (AREAS.every((a) => m.seen[a] === open[a]) && m.sheet === sheet && m.narrow === narrow) {
    return null;
  }
  const base = { seen: open, sheet, narrow };
  if (m.narrow !== narrow) return { ...base, closing: {}, active: false, seq: m.seq };
  const bottom = (o: ToolWindowsOpen) => o.bottomStart !== null || o.bottomEnd !== null;
  const trackOpen = (o: ToolWindowsOpen, a: ToolWindowArea) =>
    a === 'start' || a === 'end' ? o[a] !== null : bottom(o);
  const closing = { ...m.closing };
  for (const a of AREAS) if (open[a] !== null) delete closing[a];
  let flipped: boolean;
  if (narrow) {
    flipped = (m.sheet === null) !== (sheet === null);
    if (m.sheet !== null && sheet === null) {
      const area = AREAS.find((a) => m.seen[a] === m.sheet);
      if (area) closing[area] = m.sheet;
    }
  } else {
    flipped = AREAS.some((a) => trackOpen(m.seen, a) !== trackOpen(open, a));
    for (const a of AREAS) {
      const was = m.seen[a];
      if (was !== null && open[a] === null && !trackOpen(open, a)) closing[a] = was;
    }
  }
  if (!flipped) return { ...base, closing, active: m.active, seq: m.seq };
  if (!canAnimate()) return { ...base, closing: {}, active: false, seq: m.seq };
  return { ...base, closing, active: true, seq: m.seq + 1 };
}

/**
 * Duration + delay, in ms, of the single transition the motion token holds
 * (e.g. `140ms ease-out`, or `0.2s ease 50ms`): its first and second time
 * values. 0 when none.
 */
export function motionMs(transition: string): number {
  return [...transition.matchAll(/(\d*\.?\d+)(ms|s)\b/g)]
    .slice(0, 2)
    .reduce((ms, t) => ms + parseFloat(t[1]!) * (t[2] === 's' ? 1000 : 1), 0);
}
