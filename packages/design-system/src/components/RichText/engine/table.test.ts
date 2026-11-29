import { createBlock } from './model';
import type { Block, BlockType, RichDoc } from './model';
import {
  bodyKey,
  columnFractions,
  gridIds,
  MIN_COLUMN_WIDTH,
  cellBlocks,
  calloutCaret,
  degradeContainers,
  firstInBody,
  isContainer,
  lastInBody,
  resolveTree,
  unwrapContainer,
} from './containers';
import {
  deleteRange,
  insertFragment,
  insertText,
  mergeBlockBackward,
  snapCalloutEnds,
  splitBlock,
} from './transforms';
import { insertAttachmentBlock } from './attachment';
import {
  duplicateBlockUnit,
  insertEmptyBlockBelow,
  moveBlockUnit,
  moveBlockUnitToIndex,
} from './blockUnit';
import {
  addColumn,
  addRow,
  createTable,
  deleteColumn,
  deleteRow,
  deleteTable,
  growTable,
  resizeColumn,
  setColumnWidths,
  toggleHeaderRow,
} from './table';

const b = (type: BlockType, id: string, parent?: string, cell?: string, text = id): Block =>
  createBlock(type, type === 'callout' || type === 'table' ? '' : text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[], parent?: string): Block => ({
  ...b('table', id, parent),
  rowIds: rows,
  colIds: cols,
});
const doc = (...blocks: Block[]): RichDoc => ({ blocks });
const ids = (d: RichDoc) => d.blocks.map((x) => x.id);
const at = (d: RichDoc, id: string) => d.blocks.find((x) => x.id === id)!;
const caret = (blockId: string, offset = 0) => ({
  anchor: { blockId, offset },
  focus: { blockId, offset },
});

/** 2×2 table T (rows r1 r2, cols c1 c2) with one paragraph per cell, then `x` at top level. */
const grid = () =>
  doc(
    table('T', ['r1', 'r2'], ['c1', 'c2']),
    b('paragraph', 'a', 'T', 'r1:c1'),
    b('paragraph', 'b', 'T', 'r1:c2'),
    b('paragraph', 'c', 'T', 'r2:c1'),
    b('paragraph', 'd', 'T', 'r2:c2'),
    b('paragraph', 'x'),
  );

describe('table model — tolerant tree', () => {
  it('table is a container; children read their cell; body keys split per cell', () => {
    const d = grid();
    expect(isContainer(d.blocks[0])).toBe(true);
    const tree = resolveTree(d.blocks);
    expect(tree.cell).toEqual([undefined, 'r1:c1', 'r1:c2', 'r2:c1', 'r2:c2', undefined]);
    expect(tree.hidden.every((h) => !h)).toBe(true);
    expect(new Set([1, 2, 3, 4].map((i) => bodyKey(d, i))).size).toBe(4);
    expect(bodyKey(d, 5)).toBe(bodyKey(d, 0));
  });
  it('a child with no cell reads as in the first cell', () => {
    const d = doc(table('T', ['r1'], ['c1', 'c2']), b('paragraph', 'n', 'T'));
    expect(resolveTree(d.blocks).cell[1]).toBe('r1:c1');
  });
  it('a cell naming a missing row/column is hidden, with everything inside it', () => {
    const d = doc(
      table('T', ['r1'], ['c1']),
      b('paragraph', 'a', 'T', 'r1:c1'),
      b('callout', 'k', 'T', 'gone:c1'),
      b('paragraph', 'in', 'k'),
      b('paragraph', 'z', 'T', 'r1:gone'),
    );
    const tree = resolveTree(d.blocks);
    expect(tree.hidden).toEqual([false, false, true, true, true]);
    expect(tree.cell[2]).toBeUndefined();
    expect(bodyKey(d, 2)).not.toBe(bodyKey(d, 1));
    expect(bodyKey(d, 4)).not.toBe(bodyKey(d, 2));
  });
  it('malformed grids (empty lists, duplicate ids, junk) never throw', () => {
    const bad = [
      table('T', [], []),
      table('T', ['r', 'r'], ['c', 'c']),
      { ...b('table', 'T'), rowIds: 'x' as unknown as string[] },
    ];
    for (const t of bad) {
      const d = doc(t, b('paragraph', 'a', 'T', 'r:c'), b('paragraph', 'n', 'T'));
      expect(() => resolveTree(d.blocks)).not.toThrow();
      expect(() => degradeContainers(d, {})).not.toThrow();
      expect(() => calloutCaret(d, { blockId: 'T', offset: 0 })).not.toThrow();
    }
    expect(resolveTree([bad[1], b('paragraph', 'a', 'T', 'r:c')]).cell[1]).toBe('r:c');
    expect(resolveTree([bad[0], b('paragraph', 'n', 'T')]).hidden[1]).toBe(true);
  });
  it('ids containing ":" still resolve', () => {
    const d = doc(table('T', ['a:b'], ['c']), b('paragraph', 'p', 'T', 'a:b:c'));
    expect(resolveTree(d.blocks).cell[1]).toBe('a:b:c');
  });
  it('cellBlocks / firstInBody / lastInBody work per cell, even interleaved', () => {
    const d = doc(
      table('T', ['r1'], ['c1', 'c2']),
      b('paragraph', 'a1', 'T', 'r1:c1'),
      b('paragraph', 'b1', 'T', 'r1:c2'),
      b('paragraph', 'a2', 'T', 'r1:c1'),
    );
    expect(cellBlocks(d, 0, 'r1:c1')).toEqual([1, 3]);
    expect(firstInBody(d, 2)).toBe(true);
    expect(lastInBody(d, 2)).toBe(true);
    expect(firstInBody(d, 3)).toBe(false);
    expect(lastInBody(d, 1)).toBe(false);
  });
});

describe('table model — edits stay in their cell', () => {
  it('splitBlock carries the cell to the right half', () => {
    const r = splitBlock(grid(), { blockId: 'b', offset: 0 });
    expect(r.doc.blocks[3]).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(resolveTree(r.doc.blocks).cell[3]).toBe('r1:c2');
  });
  it('Enter / typing beside a void in a cell opens a paragraph in that cell', () => {
    const d = doc(table('T', ['r'], ['c']), b('divider', 'v', 'T', 'r:c'));
    expect(splitBlock(d, { blockId: 'v', offset: 0 }).doc.blocks[2]).toMatchObject({
      parent: 'T',
      cell: 'r:c',
    });
    expect(insertText(d, { blockId: 'v', offset: 0 }, 'q').doc.blocks[2]).toMatchObject({
      parent: 'T',
      cell: 'r:c',
    });
  });
  it('an attachment inserted in a cell lands in that cell, the right half too', () => {
    const r = insertAttachmentBlock(grid(), { blockId: 'b', offset: 1 }, { name: 'f' });
    const i = r.doc.blocks.findIndex((x) => x.id === r.attachmentId);
    expect(r.doc.blocks[i]).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(r.doc.blocks[i + 1]).toMatchObject({ parent: 'T', cell: 'r1:c2' });
  });
  it('Backspace at the start of a cell never merges into the previous cell', () => {
    const d = grid();
    expect(mergeBlockBackward(d, 'b').doc).toBe(d);
    expect(mergeBlockBackward(d, 'a').doc).toBe(d);
  });
  it('merge joins the previous block of the SAME cell across interleaved cells', () => {
    const d = doc(
      table('T', ['r1'], ['c1', 'c2']),
      b('paragraph', 'a1', 'T', 'r1:c1'),
      b('paragraph', 'b1', 'T', 'r1:c2'),
      b('paragraph', 'a2', 'T', 'r1:c1'),
    );
    const r = mergeBlockBackward(d, 'a2');
    expect(ids(r.doc)).toEqual(['T', 'a1', 'b1']);
    expect(at(r.doc, 'a1').inlines[0].text).toBe('a1a2');
    expect(r.selection.anchor).toEqual({ blockId: 'a1', offset: 2 });
  });
  it('deleteRange across cells trims the ends, never merges them', () => {
    const r = deleteRange(grid(), {
      anchor: { blockId: 'a', offset: 0 },
      focus: { blockId: 'b', offset: 0 },
    });
    expect(at(r.doc, 'a').inlines[0].text).toBe('');
    expect(at(r.doc, 'b').inlines[0].text).toBe('b');
    expect(at(r.doc, 'b').cell).toBe('r1:c2');
  });
  it('paste into a cell: top-level fragment blocks take the caret cell', () => {
    const frag = doc(b('paragraph', 'f1'), b('callout', 'k'), b('paragraph', 'f2', 'k'));
    const r = insertFragment(grid(), caret('b', 1), frag);
    const tree = resolveTree(r.doc.blocks);
    const k = r.doc.blocks.findIndex((x) => x.type === 'callout');
    expect(r.doc.blocks[k]).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(r.doc.blocks[k + 1].cell).toBeUndefined();
    r.doc.blocks.forEach((x, i) => {
      if (x.parent === 'T') expect(tree.cell[i]).toBe(x.cell);
    });
  });
  it('paste of a table keeps its own cells; into a cell no table lands in the cell', () => {
    const frag = doc(
      table('F', ['fr'], ['fc']),
      b('paragraph', 'p', 'F', 'fr:fc'),
      b('paragraph', 'q'),
    );
    const top = insertFragment(doc(b('paragraph', 'x')), caret('x', 1), frag);
    const ft = top.doc.blocks.find((x) => x.type === 'table')!;
    expect(top.doc.blocks.find((x) => x.parent === ft.id)!.cell).toBe('fr:fc');
    const inCell = insertFragment(grid(), caret('b', 1), frag);
    expect(inCell.doc.blocks.filter((x) => x.type === 'table').map((x) => x.id)).toEqual(['T']);
    expect(inCell.doc.blocks.map((x) => x.inlines[0]?.text).join()).toContain('p');
  });
  it('a caret on a table snaps into the first cell', () => {
    const d = grid();
    expect(calloutCaret(d, { blockId: 'T', offset: 0 }).point).toEqual({ blockId: 'a', offset: 0 });
    const empty = doc(table('T', ['r'], ['c']));
    const r = calloutCaret(empty, { blockId: 'T', offset: 0 });
    expect(r.doc.blocks[1]).toMatchObject({ parent: 'T', cell: 'r:c' });
    expect(insertText(empty, { blockId: 'T', offset: 0 }, 'q').doc.blocks[1].inlines[0].text).toBe(
      'q',
    );
  });
  it('insertEmptyBlockBelow stays in the cell', () => {
    const r = insertEmptyBlockBelow(grid(), 'b');
    expect(r.doc.blocks[3]).toMatchObject({ parent: 'T', cell: 'r1:c2' });
  });
});

describe('table model — moves', () => {
  it('moveBlockUnitToIndex into a cell needs an existing cell', () => {
    const d = grid();
    const r = moveBlockUnitToIndex(d, 'x', 1, 'T', 'r2:c2');
    expect(r.doc.blocks[1]).toMatchObject({ id: 'x', parent: 'T', cell: 'r2:c2' });
    expect(moveBlockUnitToIndex(d, 'x', 1, 'T').doc).toBe(d);
    expect(moveBlockUnitToIndex(d, 'x', 1, 'T', 'r9:c1').doc).toBe(d);
  });
  it('moving a block out of a table drops its cell', () => {
    const r = moveBlockUnitToIndex(grid(), 'a', 6);
    expect(at(r.doc, 'a').parent).toBeUndefined();
    expect(at(r.doc, 'a').cell).toBeUndefined();
  });
  it('a table never lands in a table cell, nor in a callout inside one', () => {
    const d = doc(
      ...grid().blocks,
      b('callout', 'k', 'T', 'r1:c1'),
      table('U', ['r'], ['c']),
      b('paragraph', 'u', 'U', 'r:c'),
    );
    // Re-anchor `k` inside T: put it right after `a`.
    const blocks = d.blocks.slice();
    const [k] = blocks.splice(6, 1);
    blocks.splice(2, 0, k);
    const dd = { blocks };
    expect(moveBlockUnitToIndex(dd, 'U', 1, 'T', 'r1:c1').doc).toBe(dd);
    expect(moveBlockUnitToIndex(dd, 'U', 3, 'k').doc).toBe(dd);
  });
  it('move up/down swaps inside a cell and never leaves the cell', () => {
    const d = doc(
      table('T', ['r1'], ['c1', 'c2']),
      b('paragraph', 'a1', 'T', 'r1:c1'),
      b('paragraph', 'b1', 'T', 'r1:c2'),
      b('paragraph', 'a2', 'T', 'r1:c1'),
    );
    const up = moveBlockUnit(d, 'a2', -1);
    expect(up.doc.blocks.filter((x) => x.cell === 'r1:c1').map((x) => x.id)).toEqual(['a2', 'a1']);
    const down = moveBlockUnit(d, 'a1', 1);
    expect(down.doc.blocks.filter((x) => x.cell === 'r1:c1').map((x) => x.id)).toEqual([
      'a2',
      'a1',
    ]);
    expect(moveBlockUnit(d, 'a1', -1).doc).toBe(d);
    expect(moveBlockUnit(d, 'b1', -1).doc).toBe(d);
    expect(moveBlockUnit(d, 'b1', 1).doc).toBe(d);
  });
  it('a block next to a table swaps past it instead of entering a cell', () => {
    const d = doc(b('paragraph', 'p'), ...grid().blocks);
    const r = moveBlockUnit(d, 'p', 1);
    expect(at(r.doc, 'p').parent).toBeUndefined();
    expect(ids(r.doc).indexOf('p')).toBe(5);
  });
  it('duplicating a table clones its cells', () => {
    const r = duplicateBlockUnit(grid(), 'T');
    const clone = r.doc.blocks[5];
    expect(clone.type).toBe('table');
    const kids = r.doc.blocks.filter((x) => x.parent === clone.id);
    expect(kids.map((x) => x.cell)).toEqual(['r1:c1', 'r1:c2', 'r2:c1', 'r2:c2']);
  });
});

describe('table model — degrade / unwrap', () => {
  it('degrade: cell content row-major, empty cell → empty paragraph, no cell left', () => {
    const d = doc(
      table('T', ['r1', 'r2'], ['c1', 'c2']),
      b('paragraph', 'd', 'T', 'r2:c2'),
      b('callout', 'k', 'T', 'r1:c1'),
      b('paragraph', 'kk', 'k'),
      b('paragraph', 'b', 'T', 'r1:c2'),
      b('paragraph', 'h', 'T', 'gone:c1'),
      b('paragraph', 'x'),
    );
    const r = degradeContainers(d, { callout: true });
    expect(r.blocks.map((x) => x.id).filter((id) => !id.startsWith('rt'))).toEqual([
      'k',
      'kk',
      'b',
      'd',
      'x',
    ]);
    expect(r.blocks).toHaveLength(6); // + one empty paragraph for r2:c1
    expect(r.blocks.every((x) => x.cell === undefined)).toBe(true);
    expect(r.blocks.find((x) => x.id === 'kk')!.parent).toBe('k');
  });
  it('a removed callout inside a cell lifts its children into that cell', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('callout', 'k', 'T', 'r:c2'),
      b('paragraph', 'kk', 'k'),
    );
    expect(at(degradeContainers(d, { table: true }), 'kk')).toMatchObject({
      parent: 'T',
      cell: 'r:c2',
    });
    expect(at(unwrapContainer(d, 'k'), 'kk')).toMatchObject({ parent: 'T', cell: 'r:c2' });
  });
  it('degrade is same-ref with tables enabled', () => {
    const d = grid();
    expect(degradeContainers(d, { table: true })).toBe(d);
  });
});

describe('table grid ops', () => {
  it('createTable on an empty paragraph replaces it: 3×3, header row, caret in the first cell', () => {
    const r = createTable(doc(b('paragraph', 'e', undefined, undefined, '')), {
      blockId: 'e',
      offset: 0,
    });
    const t = r.doc.blocks[0];
    expect(t).toMatchObject({ type: 'table', headerRow: true });
    expect(t.rowIds).toHaveLength(3);
    expect(t.colIds).toHaveLength(3);
    expect(r.doc.blocks).toHaveLength(10);
    expect(resolveTree(r.doc.blocks).cell[1]).toBe(`${t.rowIds![0]}:${t.colIds![0]}`);
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[1].id, offset: 0 });
  });
  it('createTable after a non-empty block, at its level; inside a cell after the outermost table', () => {
    const r = createTable(
      doc(b('paragraph', 'p'), b('paragraph', 'q')),
      { blockId: 'p', offset: 1 },
      1,
      2,
      false,
    );
    expect(r.doc.blocks[1]).toMatchObject({ type: 'table' });
    expect(r.doc.blocks[1].headerRow).toBeUndefined();
    expect(ids(r.doc).slice(-1)).toEqual(['q']);
    const inCell = createTable(grid(), { blockId: 'b', offset: 0 }, 1, 1);
    const tables = inCell.doc.blocks.filter((x) => x.type === 'table');
    expect(tables).toHaveLength(2);
    expect(inCell.doc.blocks.findIndex((x) => x === tables[1])).toBe(5);
    expect(tables[1].parent).toBeUndefined();
  });
  it('addRow / addColumn add one empty paragraph per new cell', () => {
    const below = addRow(grid(), 'T', 'r1', 'below');
    const t = below.doc.blocks[0];
    expect(t.rowIds).toHaveLength(3);
    expect(t.rowIds![0]).toBe('r1');
    expect(t.rowIds![2]).toBe('r2');
    const nr = t.rowIds![1];
    expect(below.doc.blocks.filter((x) => x.cell?.startsWith(`${nr}:`))).toHaveLength(2);
    expect(at(below.doc, below.selection.anchor.blockId).cell).toBe(`${nr}:c1`);
    expect(addRow(grid(), 'T', 'r1', 'above').doc.blocks[0].rowIds![1]).toBe('r1');
    const left = addColumn(grid(), 'T', 'c1', 'left');
    const nc = left.doc.blocks[0].colIds![0];
    expect(left.doc.blocks[0].colIds!.slice(1)).toEqual(['c1', 'c2']);
    expect(left.doc.blocks.filter((x) => x.cell?.endsWith(`:${nc}`))).toHaveLength(2);
    expect(addColumn(grid(), 'T', 'c2', 'right').doc.blocks[0].colIds![2]).not.toBe('c2');
    expect(addRow(grid(), 'T', 'nope', 'below').doc.blocks[0].rowIds).toEqual(['r1', 'r2']);
  });
  it('addColumn rescales stored widths', () => {
    const d = grid();
    d.blocks[0] = { ...d.blocks[0], colWidths: { c1: 0.25, c2: 0.75 } };
    const w = addColumn(d, 'T', 'c2', 'right').doc.blocks[0].colWidths!;
    expect(Object.values(w).reduce((s, v) => s + v, 0)).toBeCloseTo(1);
    expect(w.c1).toBeCloseTo(0.25 * (2 / 3));
  });
  it('deleteRow / deleteColumn remove that row/column and its cell content (nested too)', () => {
    const d = doc(
      ...grid().blocks.slice(0, 5),
      b('callout', 'k', 'T', 'r2:c1'),
      b('paragraph', 'kk', 'k'),
      b('paragraph', 'x'),
    );
    const r = deleteRow(d, 'T', 'r2');
    expect(r.doc.blocks[0].rowIds).toEqual(['r1']);
    expect(ids(r.doc)).toEqual(['T', 'a', 'b', 'x']);
    expect(['a', 'b']).toContain(r.selection.anchor.blockId);
    const withW = {
      blocks: d.blocks.map((x, i) => (i ? x : { ...x, colWidths: { c1: 0.5, c2: 0.5 } })),
    };
    const c = deleteColumn(withW, 'T', 'c1');
    expect(c.doc.blocks[0].colIds).toEqual(['c2']);
    expect(c.doc.blocks[0].colWidths).toEqual({ c2: 1 });
    expect(ids(c.doc)).toEqual(['T', 'b', 'd', 'x']);
  });
  it('deleting the last row or column deletes the table', () => {
    const one = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('paragraph', 'a', 'T', 'r:c1'),
      b('paragraph', 'x'),
    );
    expect(ids(deleteRow(one, 'T', 'r').doc)).toEqual(['x']);
    const col = doc(table('T', ['r1', 'r2'], ['c']), b('paragraph', 'a', 'T', 'r1:c'));
    const r = deleteColumn(col, 'T', 'c');
    expect(r.doc.blocks.some((x) => x.type === 'table')).toBe(false);
    expect(r.doc.blocks.length).toBe(1);
    expect(r.selection.anchor.blockId).toBe(r.doc.blocks[0].id);
  });
  it('toggleHeaderRow / setColumnWidths / deleteTable', () => {
    const d = grid();
    const sel = caret('a');
    const on = toggleHeaderRow(d, 'T', sel);
    expect(on.doc.blocks[0].headerRow).toBe(true);
    expect(on.selection).toBe(sel);
    expect('headerRow' in toggleHeaderRow(on.doc, 'T', sel).doc.blocks[0]).toBe(false);
    const w = setColumnWidths(
      d,
      'T',
      { c1: 0.3, c2: 0.7, zz: 1, c3: NaN } as Record<string, number>,
      sel,
    );
    expect(w.doc.blocks[0].colWidths).toEqual({ c1: 0.3, c2: 0.7 });
    const big = setColumnWidths(d, 'T', { c1: 5, c2: -1, x: 0.5 }, sel);
    expect(big.doc.blocks[0].colWidths).toEqual({ c1: 1 });
    expect('colWidths' in setColumnWidths(w.doc, 'T', {}, sel).doc.blocks[0]).toBe(false);
    const gone = deleteTable(d, 'T');
    expect(ids(gone.doc)).toEqual(['x']);
    expect(gone.selection.anchor.blockId).toBe('x');
  });
  it('growTable adds columns then rows in one pass, new columns at the average width', () => {
    const d = grid();
    d.blocks[0] = { ...d.blocks[0], colWidths: { c1: 0.6, c2: 0.4 } };
    const g = growTable(d, 'T', 3, 4);
    const { rows, cols } = gridIds(g.blocks[0]);
    expect([rows.length, cols.length]).toEqual([3, 4]);
    expect(g.blocks.filter((x) => x.parent === 'T')).toHaveLength(12);
    const w = Object.values(g.blocks[0].colWidths!);
    expect(w.reduce((s, v) => s + v, 0)).toBeCloseTo(1);
    expect(g.blocks[0].colWidths![cols[3]]).toBeCloseTo(0.5 / 2);
    expect(growTable(d, 'T', 2, 2)).toBe(d);
  });
  it('P5: deleteRow / deleteColumn on a 100×100 table (the 10,000-cell cap) are fast', () => {
    const n = 100; // 100 × 100 = MAX_TABLE_CELLS, the documented cap
    const rows = Array.from({ length: n }, (_, i) => `r${i}`);
    const cols = Array.from({ length: n }, (_, i) => `c${i}`);
    const d = doc(
      table('T', rows, cols),
      ...rows.flatMap((r) => cols.map((c) => b('paragraph', `${r}-${c}`, 'T', `${r}:${c}`))),
    );
    const t0 = performance.now();
    const r = deleteRow(d, 'T', 'r50');
    const c = deleteColumn(d, 'T', 'c50');
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(r.doc.blocks.length).toBe(1 + n * (n - 1));
    expect(c.doc.blocks.length).toBe(1 + n * (n - 1));
  });
  it('unknown table id is a same-ref no-op', () => {
    const d = grid();
    expect(addRow(d, 'nope', 'r1', 'below').doc).toBe(d);
    expect(deleteRow(d, 'nope', 'r1').doc).toBe(d);
    expect(deleteColumn(d, 'T', 'nope').doc).toBe(d);
    expect(deleteTable(d, 'a').doc).toBe(d);
  });
});

describe('table model — list units in cells', () => {
  it('move down swaps a list unit with the next same-cell block past other cells', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      { ...b('bullet_item', 'l', 'T', 'r:c1'), depth: 0 },
      { ...b('bullet_item', 'l2', 'T', 'r:c1'), depth: 1 },
      b('paragraph', 'o', 'T', 'r:c2'),
      b('paragraph', 'n', 'T', 'r:c1'),
    );
    const r = moveBlockUnit(d, 'l', 1);
    expect(r.doc.blocks.filter((x) => x.cell === 'r:c1').map((x) => x.id)).toEqual([
      'n',
      'l',
      'l2',
    ]);
  });
});

describe('table model — visual (row-major) order, not array order', () => {
  // Array order [x@r:b, y@r:a]; columns a, b → y is visually first, x last.
  const swapped = () =>
    doc(
      table('T', ['r'], ['a', 'b']),
      b('paragraph', 'x', 'T', 'r:b'),
      b('paragraph', 'y', 'T', 'r:a'),
      b('paragraph', 'after'),
    );
  it('Backspace after a table: caret to the end of the visually last cell', () => {
    const d = swapped();
    const r = mergeBlockBackward(d, 'after');
    expect(r.doc).toBe(d);
    expect(r.selection.anchor).toEqual({ blockId: 'x', offset: 1 });
  });
  it('a last cell with no text block: the nearest preceding cell row-major', () => {
    const d = doc(
      table('T', ['r1', 'r2'], ['a', 'b']),
      b('paragraph', 'q', 'T', 'r2:a'),
      b('paragraph', 'p', 'T', 'r1:b'),
      b('divider', 'v', 'T', 'r2:b'),
      b('paragraph', 'after'),
    );
    expect(mergeBlockBackward(d, 'after').selection.anchor).toEqual({ blockId: 'q', offset: 1 });
    const none = doc(
      table('T', ['r'], ['a']),
      b('divider', 'v', 'T', 'r:a'),
      b('paragraph', 'after'),
    );
    expect(mergeBlockBackward(none, 'after')).toEqual({ doc: none, selection: caret('after') });
  });
  it('a table nested last in a callout is read visually too', () => {
    const d = doc(
      b('callout', 'k'),
      table('T', ['r'], ['a', 'b'], 'k'),
      b('paragraph', 'x', 'T', 'r:b'),
      b('paragraph', 'y', 'T', 'r:a'),
      b('paragraph', 'after'),
    );
    expect(mergeBlockBackward(d, 'after').selection.anchor).toEqual({ blockId: 'x', offset: 1 });
  });
  it('merge targeting a table (Delete before it) puts the caret in its visually first cell', () => {
    const d = swapped();
    const r = mergeBlockBackward(d, 'T');
    expect(r.doc).toBe(d);
    expect(r.selection.anchor).toEqual({ blockId: 'y', offset: 0 });
  });
  it('the table caret snap and range ends on a table use row-major order', () => {
    const d = swapped();
    expect(calloutCaret(d, { blockId: 'T', offset: 0 }).point.blockId).toBe('y');
    const p = doc(b('paragraph', 'p'), ...d.blocks);
    const T = { blockId: 'T', offset: 0 };
    expect(snapCalloutEnds(p, T, { blockId: 'after', offset: 0 }).start).toEqual({
      blockId: 'y',
      offset: 0,
    });
    expect(snapCalloutEnds(p, { blockId: 'p', offset: 0 }, T).end).toEqual({
      blockId: 'x',
      offset: 1,
    });
  });
  it('addColumn shares widths from the live entries only (stale keys ignored), sum ≤ 1', () => {
    const d = grid();
    d.blocks[0] = { ...d.blocks[0], colWidths: { c1: 0.25, zz: 0.5 } };
    const w = addColumn(d, 'T', 'c2', 'right').doc.blocks[0].colWidths!;
    expect(Object.keys(w)).not.toContain('zz');
    expect(Object.keys(w)).toHaveLength(2);
    expect(Object.values(w).reduce((s, v) => s + v, 0)).toBeLessThanOrEqual(1 + 1e-9);
    const nc = Object.keys(w).find((k) => k !== 'c1')!;
    expect(w[nc]).toBeCloseTo(w.c1);
  });
});

describe('columnFractions / resizeColumn (DS-97 column resize)', () => {
  const tbl = (colWidths?: Record<string, number>): Block => ({
    ...createBlock('table', '', { id: 'T' }),
    rowIds: ['r'],
    colIds: ['a', 'b', 'c', 'd'],
    ...(colWidths ? { colWidths } : {}),
  });
  const close = (xs: number[], ys: number[]) =>
    xs.forEach((x, i) => expect(x).toBeCloseTo(ys[i], 6));

  it('reads equal shares with no stored widths, else the stored fractions normalized', () => {
    close(columnFractions(tbl()), [0.25, 0.25, 0.25, 0.25]);
    close(columnFractions(tbl({ a: 0.4, b: 0.2, c: 0.2, d: 0.2 })), [0.4, 0.2, 0.2, 0.2]);
  });

  it('moves a border: the column grows, its next neighbour shrinks, the total stays', () => {
    close(resizeColumn([0.25, 0.25, 0.25, 0.25], 1, 0.05), [0.25, 0.3, 0.2, 0.25]);
  });

  it('the last column (its end is the table edge) and a single column are unchanged', () => {
    close(resizeColumn([0.25, 0.25, 0.25, 0.25], 3, 0.05), [0.25, 0.25, 0.25, 0.25]);
    close(resizeColumn([1], 0, 0.2), [1]);
  });

  it('clamps both columns at the 10% minimum', () => {
    close(resizeColumn([0.25, 0.25, 0.25, 0.25], 0, 0.5), [0.4, 0.1, 0.25, 0.25]);
    close(resizeColumn([0.25, 0.25, 0.25, 0.25], 0, -0.5), [0.1, 0.4, 0.25, 0.25]);
    expect(MIN_COLUMN_WIDTH).toBe(0.1); // the documented minimum
  });

  it('past 5 columns the floor is half an equal share, so a border still moves both ways', () => {
    const w = Array.from({ length: 12 }, () => 1 / 12);
    const right = resizeColumn(w, 0, 0.05);
    expect(right[0]).toBeGreaterThan(1 / 12);
    expect(right[0] + right[1]).toBeCloseTo(2 / 12, 9);
    close(resizeColumn(w, 0, 1).slice(0, 2), [1.5 / 12, 0.5 / 12]);
    close(resizeColumn(w, 0, -1).slice(0, 2), [0.5 / 12, 1.5 / 12]);
  });

  it('chained resizes never lower the floor (3 columns stay at least 10%)', () => {
    let w = [1 / 3, 1 / 3, 1 / 3];
    for (let i = 0; i < 40; i += 1) {
      w = resizeColumn(w, i % 2, -0.05);
      for (const x of w) expect(x).toBeGreaterThanOrEqual(0.1 - 1e-9);
    }
    close(w, [0.1, 0.1, 0.8]);
  });

  it('a pair narrower than two floors splits at most evenly: no negative width, never against the delta', () => {
    for (const w of [
      [0.02, 0.02, 0.96],
      [0.02, 0.03, 0.95],
      [0.05, 0.05, 0.9],
    ]) {
      for (const delta of [-0.05, 0.05]) {
        const out = resizeColumn(w, 0, delta);
        for (const x of out) expect(x).toBeGreaterThanOrEqual(0);
        expect(out[0] + out[1]).toBeCloseTo(w[0] + w[1], 9);
        if (delta < 0) expect(out[0]).toBeLessThanOrEqual(w[0]);
        else expect(out[0]).toBeGreaterThanOrEqual(w[0]);
        expect(out[2]).toBe(w[2]);
      }
    }
    close(resizeColumn([0.02, 0.02, 0.96], 0, -0.05), [0.02, 0.02, 0.96]);
    close(resizeColumn([0.02, 0.03, 0.95], 0, -0.05), [0.02, 0.03, 0.95]);
    close(resizeColumn([0.02, 0.03, 0.95], 0, 0.05), [0.025, 0.025, 0.95]);
    close(resizeColumn([0.05, 0.05, 0.9], 0, 0.05), [0.05, 0.05, 0.9]);
  });

  it('a column already under the floor never moves against the delta', () => {
    close(resizeColumn([0.02, 0.98], 0, -0.05), [0.02, 0.98]);
    close(resizeColumn([0.02, 0.98], 0, 0.05), [0.1, 0.9]);
    close(resizeColumn([0.98, 0.02], 0, 0.05), [0.98, 0.02]);
  });
});
