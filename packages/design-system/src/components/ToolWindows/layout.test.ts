import {
  areaOf,
  clampSizes,
  DEFAULT_SIZES,
  fitSizes,
  narrowVisible,
  normalizeOpen,
  sizeRanges,
} from './layout';
import type { ToolWindowsOpen } from './layout';

const closed: ToolWindowsOpen = { start: null, end: null, bottomStart: null, bottomEnd: null };
const tools = [
  { id: 'a', side: 'start' as const },
  { id: 'b', side: 'start' as const, group: 'bottom' as const },
  { id: 'c', side: 'end' as const, group: 'top' as const },
  { id: 'd', side: 'end' as const, group: 'bottom' as const },
];

describe('areaOf', () => {
  it('maps side and group to an area, group defaulting to top', () => {
    expect(areaOf(tools[0]!)).toBe('start');
    expect(areaOf(tools[1]!)).toBe('bottomStart');
    expect(areaOf(tools[2]!)).toBe('end');
    expect(areaOf(tools[3]!)).toBe('bottomEnd');
  });
});

describe('normalizeOpen', () => {
  it('fills missing keys with null', () => {
    expect(normalizeOpen({ start: 'a' }, tools)).toEqual({ ...closed, start: 'a' });
  });
  it('nulls unknown ids and ids belonging to another area', () => {
    expect(normalizeOpen({ start: 'zzz', end: 'a', bottomEnd: 'd' }, tools)).toEqual({
      ...closed,
      bottomEnd: 'd',
    });
  });
});

describe('sizeRanges', () => {
  const both = { ...closed, start: 'a', end: 'c' };
  it('limits a side by strips, the other side and main min width', () => {
    const r = sizeRanges(
      { width: 1200, height: 800, chromeW: 80, chromeH: 0 },
      both,
      DEFAULT_SIZES,
    );
    expect(r.start).toEqual({ min: 160, max: 600 }); // 1200 - 80 - 280 - 240
    expect(r.end).toEqual({ min: 160, max: 600 });
  });
  it('keeps min <= max when over-constrained', () => {
    const r = sizeRanges({ width: 500, height: 300, chromeW: 80, chromeH: 8 }, both, DEFAULT_SIZES);
    for (const k of ['start', 'end', 'bottom', 'bottomSplit'] as const) {
      expect(r[k].min).toBeLessThanOrEqual(r[k].max);
    }
    expect(r.start.max).toBe(160);
    expect(r.end.max).toBe(160);
  });
  it('limits the bottom by main min height and the split to 0.2-0.8', () => {
    const r = sizeRanges(
      { width: 1200, height: 800, chromeW: 80, chromeH: 8 },
      { ...closed, bottomStart: 'b' },
      DEFAULT_SIZES,
    );
    expect(r.bottom).toEqual({ min: 120, max: 632 }); // 800 - 8 - 160
    expect(r.bottomSplit).toEqual({ min: 0.2, max: 0.8 });
  });
});

describe('clampSizes', () => {
  const ranges = sizeRanges(
    { width: 1200, height: 800, chromeW: 80, chromeH: 0 },
    closed,
    DEFAULT_SIZES,
  );
  it('clamps to the ranges', () => {
    const s = clampSizes({ start: 9999, end: 10, bottom: 9999, bottomSplit: 5 }, ranges);
    expect(s).toEqual({ start: ranges.start.max, end: 160, bottom: 640, bottomSplit: 0.8 });
  });
  it('leaves in-range values alone', () => {
    expect(clampSizes(DEFAULT_SIZES, ranges)).toEqual(DEFAULT_SIZES);
  });
});

describe('fitSizes', () => {
  const both = { ...closed, start: 'a', end: 'c' };
  const frame = { width: 900, height: 800, chromeW: 80, chromeH: 0 };
  it('keeps sizes that fit', () => {
    expect(fitSizes(frame, both, DEFAULT_SIZES).sizes).toEqual(DEFAULT_SIZES);
  });
  it('lets start win when both sides do not fit, end taking what is left', () => {
    const r = fitSizes(frame, both, { ...DEFAULT_SIZES, start: 380, end: 9999 });
    expect(r.sizes).toMatchObject({ start: 380, end: 200 }); // 900 - 80 - 380 - 240
    expect(fitSizes(frame, both, { ...DEFAULT_SIZES, start: 9999 }).sizes).toMatchObject({
      start: 420, // 900 - 80 - 160 - 240
      end: 160,
    });
  });
  it('applies only the minimums to an unmeasured frame, each max being the size', () => {
    const r = fitSizes({ width: 0, height: 0, chromeW: 0, chromeH: 0 }, both, {
      start: 9999,
      end: 10,
      bottom: 300,
      bottomSplit: 0.9,
    });
    expect(r.sizes).toEqual({ start: 9999, end: 160, bottom: 300, bottomSplit: 0.8 });
    expect(r.ranges.start).toEqual({ min: 160, max: 9999 });
    expect(r.ranges.end).toEqual({ min: 160, max: 160 });
  });
  it('ignores a closed end', () => {
    const r = fitSizes(frame, { ...closed, start: 'a' }, { ...DEFAULT_SIZES, start: 9999 });
    expect(r.sizes.start).toBe(580); // 900 - 80 - 240
  });
  it('reports ranges that contain the fitted sizes, even over-constrained', () => {
    for (const width of [300, 900, 1200]) {
      const r = fitSizes({ ...frame, width }, both, { ...DEFAULT_SIZES, start: 9999, end: 9999 });
      for (const k of ['start', 'end'] as const) {
        expect(r.sizes[k]).toBeGreaterThanOrEqual(r.ranges[k].min);
        expect(r.sizes[k]).toBeLessThanOrEqual(r.ranges[k].max);
      }
    }
  });
});

describe('narrowVisible', () => {
  const open = { ...closed, end: 'c', bottomEnd: 'd' };
  it('returns the most recently opened id that is still open', () => {
    expect(narrowVisible(open, ['d', 'x', 'c', 'gone'])).toBe('c');
  });
  it('falls back to area order, then null', () => {
    expect(narrowVisible(open, [])).toBe('c');
    expect(narrowVisible({ ...closed, bottomStart: 'b', bottomEnd: 'd' }, [])).toBe('b');
    expect(narrowVisible(closed, ['a'])).toBeNull();
  });
});
