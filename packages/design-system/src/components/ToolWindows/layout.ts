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

const AREAS: readonly ToolWindowArea[] = ['start', 'end', 'bottomStart', 'bottomEnd'];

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
