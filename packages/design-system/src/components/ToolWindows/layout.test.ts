import {
  areaOf,
  clampSizes,
  DEFAULT_SIZES,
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
    const r = sizeRanges({ width: 1200, height: 800, stripW: 40 }, both, DEFAULT_SIZES);
    expect(r.start).toEqual({ min: 160, max: 600 });
    expect(r.end).toEqual({ min: 160, max: 600 });
  });
  it('keeps min <= max when over-constrained', () => {
    const r = sizeRanges({ width: 500, height: 300, stripW: 40 }, both, DEFAULT_SIZES);
    for (const k of ['start', 'end', 'bottom', 'bottomSplit'] as const) {
      expect(r[k].min).toBeLessThanOrEqual(r[k].max);
    }
    expect(r.start.max).toBe(160);
    expect(r.end.max).toBe(160);
  });
  it('limits the bottom by main min height and the split to 0.2-0.8', () => {
    const r = sizeRanges(
      { width: 1200, height: 800, stripW: 40 },
      { ...closed, bottomStart: 'b' },
      DEFAULT_SIZES,
    );
    expect(r.bottom).toEqual({ min: 120, max: 640 });
    expect(r.bottomSplit).toEqual({ min: 0.2, max: 0.8 });
  });
});

describe('clampSizes', () => {
  const ranges = sizeRanges({ width: 1200, height: 800, stripW: 40 }, closed, DEFAULT_SIZES);
  it('clamps to the ranges', () => {
    const s = clampSizes({ start: 9999, end: 10, bottom: 9999, bottomSplit: 5 }, ranges);
    expect(s).toEqual({ start: ranges.start.max, end: 160, bottom: 640, bottomSplit: 0.8 });
  });
  it('leaves in-range values alone', () => {
    expect(clampSizes(DEFAULT_SIZES, ranges)).toEqual(DEFAULT_SIZES);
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
