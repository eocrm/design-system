import { gapIndexFromY, gapTarget } from './blockDrop';
import { createBlock } from '../RichText/engine/model';

describe('gapIndexFromY', () => {
  const rects = [
    { top: 0, height: 20 },
    { top: 20, height: 20 },
    { top: 40, height: 20 },
  ];
  it('returns 0 above the first block midpoint', () => {
    expect(gapIndexFromY(rects, 5)).toBe(0);
  });
  it('returns 1 between the first and second midpoints', () => {
    expect(gapIndexFromY(rects, 25)).toBe(1);
  });
  it('returns 2 between the second and third midpoints', () => {
    expect(gapIndexFromY(rects, 45)).toBe(2);
  });
  it('returns rects.length past the last block', () => {
    expect(gapIndexFromY(rects, 100)).toBe(3);
  });
  it('handles an empty list', () => {
    expect(gapIndexFromY([], 10)).toBe(0);
  });
});

describe('gapTarget', () => {
  const p = (id: string, parent?: string) => createBlock('paragraph', id, { id, parent });
  const callout = (id: string, parent?: string) => createBlock('callout', '', { id, parent });
  // [y, callout c (head strip 20..28), a(c) 28..48, b(c) 48..68, x 76..96]
  const blocks = [p('y'), callout('c'), p('a', 'c'), p('b', 'c'), p('x')];
  const rows = [
    { index: 0, top: 0, height: 20 },
    { index: 1, top: 20, height: 8 },
    { index: 2, top: 28, height: 20 },
    { index: 3, top: 48, height: 20 },
    { index: 4, top: 76, height: 20 },
  ];
  const bodyLeft = new Map([['c', 16]]);
  const unitOf = (i: number, end = i + 1) => ({ start: i, end });

  it('between two children of a callout drops into it, whatever x', () => {
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(4), 45, 0)).toEqual({
      index: 3,
      parentId: 'c',
    });
  });
  it('just inside the callout top drops as its first child', () => {
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(4), 26, 0)).toEqual({
      index: 2,
      parentId: 'c',
    });
  });
  it('above the callout head drops before the callout at top level', () => {
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(4), 18, 40)).toEqual({
      index: 1,
      parentId: undefined,
    });
  });
  it('at the callout end, x left of its body edge drops out; at/right of it drops in', () => {
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(0), 70, 4)).toEqual({
      index: 4,
      parentId: undefined,
    });
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(0), 70, 16)).toEqual({
      index: 4,
      parentId: 'c',
    });
  });
  it('a child dragged past the end of the document lifts out to top level', () => {
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(2), 200, 0)).toEqual({
      index: 5,
      parentId: undefined,
    });
  });
  it('a gap inside the dragged unit is its own slot (a no-op move)', () => {
    // Dragging the callout itself: the boundary before `b` is inside its subtree.
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(1, 4), 45, 40)).toEqual({
      index: 1,
      parentId: undefined,
    });
  });
  it('never drops into the dragged container itself', () => {
    // The callout's own end gap: only top level remains.
    expect(gapTarget(blocks, rows, bodyLeft, unitOf(1, 4), 70, 40)).toEqual({
      index: 4,
      parentId: undefined,
    });
  });
  it('in RTL the inline-start edge is the right edge, and x compares mirrored', () => {
    // Same layout mirrored in a 200px-wide shell: children inset 16px from the RIGHT.
    const bodyRight = new Map([['c', 184]]);
    expect(gapTarget(blocks, rows, bodyRight, unitOf(0), 70, 196, true)).toEqual({
      index: 4,
      parentId: undefined,
    });
    expect(gapTarget(blocks, rows, bodyRight, unitOf(0), 70, 184, true)).toEqual({
      index: 4,
      parentId: 'c',
    });
  });
  it('a closed (unmeasured) container is never a drop target', () => {
    const t = createBlock('toggle', 't', { id: 't' });
    const tb = [t, p('a', 't'), p('x')];
    // The toggle body is hidden: no row for `a`, no bodyLeft for `t`.
    const tr = [
      { index: 0, top: 0, height: 20 },
      { index: 2, top: 20, height: 20 },
    ];
    expect(gapTarget(tb, tr, new Map(), unitOf(2), 15, 99)).toEqual({
      index: 2,
      parentId: undefined,
    });
  });
});
