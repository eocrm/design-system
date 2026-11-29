// tableRange.test.ts — range edits over tables act in VISUAL order (cells
// row-major, over-cap content after the table), never in raw document order: a
// range never reaches into a cell it doesn't visibly cover.
import { createBlock } from './model';
import type { Block, BlockType, RichDoc } from './model';
import { visualRanks, resolveTree } from './containers';
import { deleteRange, insertFragment, tableSafeEnds } from './transforms';
import { runsText } from './inlines';
import { cutSlice, selectionSlice } from '../../RichTextEditor/commands';
import { applyInput } from '../../RichTextEditor/input';

const b = (type: BlockType, id: string, parent?: string, cell?: string, text = id): Block =>
  createBlock(type, type === 'callout' || type === 'table' ? '' : text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[], parent?: string): Block => ({
  ...b('table', id, parent),
  rowIds: rows,
  colIds: cols,
});
const doc = (...blocks: Block[]): RichDoc => ({ blocks });
const texts = (d: RichDoc) =>
  Object.fromEntries(
    d.blocks.filter((x) => x.type !== 'table').map((x) => [x.id, runsText(x.inlines)]),
  );
const span = (a: string, ao: number, f: string, fo: number) => ({
  anchor: { blockId: a, offset: ao },
  focus: { blockId: f, offset: fo },
});

// Doc order interleaves cells (a new cell's block lands right after the table).
const grid = () =>
  doc(
    b('paragraph', 'before'),
    table('T', ['r1', 'r2'], ['c1', 'c2']),
    b('paragraph', 'd', 'T', 'r2:c2'),
    b('paragraph', 'a', 'T', 'r1:c1'),
    b('paragraph', 'b', 'T', 'r1:c2'),
    b('paragraph', 'a2', 'T', 'r1:c1'),
    b('paragraph', 'c', 'T', 'r2:c1'),
    b('paragraph', 'after'),
  );

// The probe: rows past MAX_TABLE_ROWS (2000 for one column) are over-cap.
const rows = Array.from({ length: 2600 }, (_, i) => `r${i}`);
const probe = () =>
  doc(
    table('t', rows, ['c']),
    b('paragraph', 'late', 't', 'r2500:c'),
    b('paragraph', 'mid', 't', 'r1:c', 'LIVE'),
    b('paragraph', 'early', 't', 'r2100:c'),
    b('paragraph', 'after'),
  );

describe('visualRanks', () => {
  it('orders cells row-major, then over-cap blocks, then what follows', () => {
    const d = probe();
    const rank = visualRanks(d.blocks, resolveTree(d.blocks));
    const order = d.blocks.map((x, i) => [x.id, rank[i]] as const).sort((x, y) => x[1] - y[1]);
    expect(order.map(([id]) => id)).toEqual(['t', 'mid', 'early', 'late', 'after']);
  });
  it('is the document order for a doc without tables', () => {
    const d = doc(b('paragraph', 'x'), b('callout', 'k'), b('paragraph', 'y', 'k'));
    expect(visualRanks(d.blocks, resolveTree(d.blocks))).toEqual([0, 1, 2]);
  });
});

describe('range edits over table cells', () => {
  it('a range between two cells is clamped to the end of the start cell', () => {
    const d = grid();
    // Visually a (r1:c1) comes before d (r2:c2), whatever the doc order.
    const r = deleteRange(d, span('d', 0, 'a', 0));
    // a … a2 (the cell's end) merge: a2 is gone, the other cells untouched.
    expect(texts(r.doc)).toEqual({
      before: 'before',
      a: '',
      b: 'b',
      c: 'c',
      d: 'd',
      after: 'after',
    });
    expect(r.selection.anchor).toEqual({ blockId: 'a', offset: 0 });
  });
  it('within one cell only that cell is touched: interleaved cells in between are kept', () => {
    const r = deleteRange(grid(), span('a', 1, 'a2', 1));
    expect(r.doc.blocks.map((x) => x.id)).toEqual(['before', 'T', 'd', 'a', 'b', 'c', 'after']);
    expect(texts(r.doc)).toMatchObject({ a: 'a2', b: 'b' });
  });
  it('from inside a cell to after the table: clamped to the start cell', () => {
    const r = applyInput(grid(), span('b', 1, 'after', 2), 'insertText', 'X')!;
    expect(texts(r.doc)).toMatchObject({ b: 'bX', after: 'after', c: 'c', d: 'd' });
  });
  it('from before the table into a cell: stops before the table', () => {
    const r = deleteRange(grid(), span('before', 2, 'b', 1));
    expect(texts(r.doc)).toMatchObject({ before: 'be', a: 'a', b: 'b', a2: 'a2' });
    expect(r.doc.blocks.some((x) => x.id === 'T')).toBe(true);
  });
  it('across the whole table: the table goes, as before', () => {
    const r = deleteRange(grid(), span('before', 2, 'after', 2));
    expect(r.doc.blocks.map((x) => x.id)).toEqual(['before']);
    expect(texts(r.doc).before).toBe('beter');
  });
  it('paste over a cross-cell range replaces only the start cell part', () => {
    const r = insertFragment(
      grid(),
      span('a', 0, 'c', 1),
      doc(b('paragraph', 'f', undefined, undefined, 'P')),
    );
    expect(texts(r.doc)).toMatchObject({ b: 'b', c: 'c', d: 'd' });
    expect(r.doc.blocks.filter((x) => x.cell === 'r1:c1').map((x) => runsText(x.inlines))).toEqual([
      'P',
    ]);
  });
  it('cut over a cross-cell range copies and deletes the same (start cell) part', () => {
    const d = grid();
    const range = span('b', 0, 'c', 1);
    const slice = selectionSlice(d, range, () => false);
    expect(slice.text).toBe('b');
    const r = cutSlice(d, range, slice.whole);
    expect(texts(r.doc)).toMatchObject({ a: 'a', b: '', c: 'c', d: 'd' });
  });
  it('a copy inside one cell leaves interleaved blocks of other cells out', () => {
    const slice = selectionSlice(grid(), span('a', 0, 'a2', 2), () => false);
    expect(slice.text).toBe('a\na2');
  });
  it('a single-block delete in a table doc trims just that block', () => {
    const r = deleteRange(grid(), span('a2', 0, 'a2', 1));
    expect(texts(r.doc)).toMatchObject({ a: 'a', a2: '2', b: 'b' });
    expect(r.doc.blocks.map((x) => x.id)).toEqual(grid().blocks.map((x) => x.id));
  });
  it('tableSafeEnds is a no-op without tables (same points)', () => {
    const d = doc(b('paragraph', 'x'), b('paragraph', 'y'));
    const s = { blockId: 'x', offset: 1 };
    const e = { blockId: 'y', offset: 1 };
    const r = tableSafeEnds(d, s, e);
    expect(r.start).toBe(s);
    expect(r.end).toBe(e);
  });
});

describe('range edits over over-cap (overflow) blocks', () => {
  it('the probe: selecting early → late deletes only what is visually between (never the live cell)', () => {
    const r = deleteRange(probe(), span('early', 2, 'late', 1));
    expect(texts(r.doc)).toMatchObject({ mid: 'LIVE', early: 'ea', late: 'ate', after: 'after' });
  });
  it('the same range typed over keeps the live cell', () => {
    const r = applyInput(probe(), span('late', 1, 'early', 2), 'insertText', 'X')!;
    expect(texts(r.doc)).toMatchObject({ mid: 'LIVE', early: 'eaX', late: 'ate' });
  });
  it('from an over-cap block to after the table: the blocks visually between go', () => {
    const r = deleteRange(probe(), span('early', 1, 'after', 1));
    expect(texts(r.doc)).toMatchObject({ mid: 'LIVE', early: 'e' });
    expect(r.doc.blocks.some((x) => x.id === 'late')).toBe(false);
    expect(texts(r.doc).after).toBe('fter');
  });
});
