// tableSelection.test.ts — pure cell-rectangle helpers (DS-97): rectangle
// geometry, TSV build / parse, the rectangle's clipboard fragment, grid fills.
import { createBlock } from '../RichText/engine/model';
import type { Block, RichDoc } from '../RichText/engine/model';
import {
  gridIds,
  MAX_CONTAINER_DEPTH,
  MAX_TABLE_COLS,
  resolveTree,
} from '../RichText/engine/containers';
import { runsText } from '../RichText/engine/inlines';
import {
  cellRect,
  clearRect,
  fillCells,
  moveCell,
  parseTsv,
  rectFragment,
  rectCorners,
  rectRange,
  tableMatrix,
  textMatrix,
} from './tableSelection';

const p = (id: string, text: string, parent?: string, cell?: string): Block =>
  createBlock('paragraph', text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[], extra: Partial<Block> = {}): Block => ({
  ...createBlock('table', '', { id }),
  rowIds: rows,
  colIds: cols,
  ...extra,
});
// 3 × 3, cells named by position; r1:c2 empty; doc order interleaved.
const grid = (extra: Partial<Block> = {}): RichDoc => ({
  blocks: [
    p('x', 'before'),
    table('T', ['r0', 'r1', 'r2'], ['c0', 'c1', 'c2'], extra),
    p('b22', 'i', 'T', 'r2:c2'),
    p('b00', 'a', 'T', 'r0:c0'),
    p('b01', 'b\tB', 'T', 'r0:c1'),
    p('b02', 'c', 'T', 'r0:c2'),
    p('b10', 'd', 'T', 'r1:c0'),
    p('b10b', 'd2', 'T', 'r1:c0'),
    p('b11', 'e', 'T', 'r1:c1'),
    p('b20', 'g', 'T', 'r2:c0'),
    p('b21', 'h', 'T', 'r2:c1'),
    p('y', 'after'),
  ],
});
const T = (d: RichDoc) => d.blocks.find((b) => b.id === 'T')!;
/** Cell key → its blocks' texts (direct children, doc order). */
const cellTexts = (d: RichDoc, key: string) =>
  d.blocks.filter((b) => b.parent === 'T' && b.cell === key).map((b) => runsText(b.inlines));

describe('cellRect / moveCell', () => {
  it('spans two cells in any order', () => {
    expect(cellRect(T(grid()), 'r2:c1', 'r0:c2')).toEqual({
      rows: ['r0', 'r1', 'r2'],
      cols: ['c1', 'c2'],
    });
    expect(cellRect(T(grid()), 'r1:c1', 'r1:c1')).toEqual({ rows: ['r1'], cols: ['c1'] });
  });
  it('null for a stale cell', () => {
    expect(cellRect(T(grid()), 'r0:c0', 'rX:c1')).toBeNull();
  });
  it('moveCell steps and clamps at the grid edge', () => {
    expect(moveCell(T(grid()), 'r0:c0', 1, 1)).toBe('r1:c1');
    expect(moveCell(T(grid()), 'r0:c0', -1, 0)).toBe('r0:c0');
    expect(moveCell(T(grid()), 'r2:c2', 0, 5)).toBe('r2:c2');
  });
});

describe('rectFragment', () => {
  it('TSV of the rectangle: cell text, tabs / newlines as spaces, row-major', () => {
    const f = rectFragment(grid(), { tableId: 'T', anchor: 'r0:c1', focus: 'r1:c0' })!;
    expect(f.text).toBe('a\tb B\nd d2\te');
  });
  it('a table of exactly the rectangle (header row kept only when it is in it)', () => {
    const head = grid({ headerRow: true, colWidths: { c0: 0.5, c1: 0.25, c2: 0.25 } });
    const f = rectFragment(head, { tableId: 'T', anchor: 'r0:c1', focus: 'r1:c2' })!;
    const t = f.doc.blocks[0];
    expect(t).toMatchObject({ type: 'table', rowIds: ['r0', 'r1'], colIds: ['c1', 'c2'] });
    expect(t.headerRow).toBe(true);
    expect(t.colWidths).toEqual({ c1: 0.5, c2: 0.5 });
    expect(f.doc.blocks.slice(1).map((b) => b.cell)).toEqual(['r0:c1', 'r0:c2', 'r1:c1']);
    const lower = rectFragment(head, { tableId: 'T', anchor: 'r1:c0', focus: 'r2:c0' })!;
    expect(lower.doc.blocks[0].headerRow).toBeUndefined();
  });
  it('null for an unknown table', () => {
    expect(rectFragment(grid(), { tableId: 'nope', anchor: 'r0:c0', focus: 'r0:c0' })).toBeNull();
  });
});

describe('rectRange (the public selection)', () => {
  it('anchor cell start → focus cell end', () => {
    expect(rectRange(grid(), { tableId: 'T', anchor: 'r0:c0', focus: 'r1:c0' })).toEqual({
      anchor: { blockId: 'b00', offset: 0 },
      focus: { blockId: 'b10b', offset: 2 },
    });
  });
  it('an empty cell end reads as the table block', () => {
    expect(rectRange(grid(), { tableId: 'T', anchor: 'r0:c0', focus: 'r1:c2' })!.focus).toEqual({
      blockId: 'T',
      offset: 0,
    });
  });
});

describe('parseTsv', () => {
  it('null without a tab', () => {
    expect(parseTsv('one\ntwo')).toBeNull();
  });
  it('rows and cells; one trailing newline dropped; CRLF', () => {
    expect(parseTsv('a\tb\r\nc\td\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
  it('an unterminated quote is a literal character', () => {
    expect(parseTsv('"abc\tdef\nx\ty')).toEqual([
      ['"abc', 'def'],
      ['x', 'y'],
    ]);
  });
  it('Sheets quoting: a quoted cell keeps its newlines, tabs and doubled quotes', () => {
    expect(parseTsv('"x\ny"\t"say ""hi"""\tz')).toEqual([['x\ny', 'say "hi"', 'z']]);
  });
});

describe('fillCells', () => {
  it('fills from the start cell row-major, replacing the cells’ content', () => {
    const r = fillCells(grid(), 'T', 'r1:c0', textMatrix([['P', 'Q\nQ2']]));
    expect(cellTexts(r.doc, 'r1:c0')).toEqual(['P']);
    expect(cellTexts(r.doc, 'r1:c1')).toEqual(['Q', 'Q2']);
    expect(cellTexts(r.doc, 'r0:c0')).toEqual(['a']);
    const last = r.doc.blocks.find((b) => b.id === r.selection.focus.blockId)!;
    expect(runsText(last.inlines)).toBe('Q2');
    expect(r.selection.focus.offset).toBe(2);
  });
  it('grows the grid with rows and columns as needed', () => {
    const r = fillCells(grid(), 'T', 'r2:c2', textMatrix([['1', '2'], ['3']]));
    const { rows, cols } = gridIds(T(r.doc));
    expect([rows.length, cols.length]).toEqual([4, 4]);
    expect(cellTexts(r.doc, `${rows[3]}:c2`)).toEqual(['3']);
    expect(cellTexts(r.doc, `${rows[3]}:${cols[3]}`)).toEqual(['']);
    expect(cellTexts(r.doc, `r2:${cols[3]}`)).toEqual(['2']);
  });
  it('past the caps: the extra cells’ text is appended to the last filled cell', () => {
    const cols = Array.from({ length: MAX_TABLE_COLS }, (_, i) => `c${i}`);
    const d: RichDoc = { blocks: [table('T', ['r0'], cols), p('a', 'a', 'T', 'r0:c127')] };
    const r = fillCells(d, 'T', 'r0:c127', textMatrix([['A', 'B', 'C']]));
    expect(gridIds(T(r.doc)).cols).toHaveLength(MAX_TABLE_COLS);
    expect(cellTexts(r.doc, 'r0:c127')).toEqual(['A', 'B', 'C']);
  });
  it('a caret cell puts the caret at that cell’s end', () => {
    const m = textMatrix([
      ['', 'k'],
      ['', ''],
    ]);
    const r = fillCells(grid(), 'T', 'r0:c0', m, 'r0:c1');
    expect(r.selection.focus).toMatchObject({ offset: 1 });
    expect(cellTexts(r.doc, 'r1:c1')).toEqual(['']);
    expect(cellTexts(r.doc, 'r1:c0')).toEqual(['']);
  });
  it('same doc for an unknown table or cell', () => {
    const d = grid();
    expect(fillCells(d, 'T', 'nope', textMatrix([['a']])).doc).toBe(d);
  });
  it('fits cell content as a paste into a cell: no table in a cell, nothing past the depth cap', () => {
    // The table sits at depth 10 (under 10 nested callouts).
    const wrap = Array.from({ length: 10 }, (_, i) =>
      createBlock('callout', '', { id: `w${i}`, parent: i ? `w${i - 1}` : undefined }),
    );
    const d: RichDoc = {
      blocks: [...wrap, table('T', ['r'], ['c'], { parent: 'w9' }), p('a', 'a', 'T', 'r:c')],
    };
    expect(resolveTree(d.blocks).depth[10]).toBe(10);
    const deep = Array.from({ length: 10 }, (_, i) =>
      createBlock('callout', '', { id: `n${i}`, parent: i ? `n${i - 1}` : undefined }),
    );
    const inner = [table('I', ['x'], ['y']), p('iy', 'nested', 'I', 'x:y')];
    const r = fillCells(d, 'T', 'r:c', [[[...deep, p('leaf', 'deep', 'n9'), ...inner]]]);
    // The raw parent chain (resolveTree clamps its depths, so it can't show an overflow).
    const byId = new Map(r.doc.blocks.map((x) => [x.id, x]));
    const chain = (x: Block): number => {
      let n = 0;
      for (let q = x.parent; q !== undefined; q = byId.get(q)?.parent) n += 1;
      return n;
    };
    expect(Math.max(...r.doc.blocks.map(chain))).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
    expect(r.doc.blocks.filter((b) => b.type === 'table').map((b) => b.id)).toEqual(['T']);
    const texts = r.doc.blocks.map((b) => runsText(b.inlines));
    expect(texts).toContain('deep');
    expect(texts).toContain('nested');
  });
  it('grows a 2000 × 5 paste in one pass, fast', () => {
    const d: RichDoc = { blocks: [table('T', ['r0'], ['c0']), p('a', '', 'T', 'r0:c0')] };
    const m = textMatrix(Array.from({ length: 2000 }, (_, i) => ['a', 'b', 'c', 'd', `${i}`]));
    const t0 = performance.now();
    const r = fillCells(d, 'T', 'r0:c0', m);
    expect(performance.now() - t0).toBeLessThan(1000);
    const { rows, cols } = gridIds(T(r.doc));
    expect([rows.length, cols.length]).toEqual([2000, 5]);
    expect(cellTexts(r.doc, `${rows[1999]}:${cols[4]}`)).toEqual(['1999']);
  });
});

describe('tableMatrix (a pasted fragment)', () => {
  // fromHtml needs the DOM: Sheets / Docs / Word HTML samples are pasted in RichTextEditor.tableSelection.test.tsx.
  const frag = (...extra: Block[]): RichDoc => ({
    blocks: [
      p('w', ''),
      table('F', ['r0', 'r1'], ['c0', 'c1']),
      p('f00', 'a', 'F', 'r0:c0'),
      { ...createBlock('callout', '', { id: 'k', parent: 'F', cell: 'r1:c1' }) },
      p('kk', 'in', 'k'),
      p('f01', 'b', 'F', 'r0:c1'),
      ...extra,
    ],
  });
  it('the cells in grid order, their top-level blocks unparented', () => {
    const m = tableMatrix(frag(p('z', ' ')))!;
    expect(m.map((row) => row.map((c) => c.map((b) => b.id)))).toEqual([
      [['f00'], ['f01']],
      [[], ['k', 'kk']],
    ]);
    expect(m[1][1][0]).not.toHaveProperty('parent');
    expect(m[1][1][1].parent).toBe('k');
  });
  it('null when there is text besides the table, or no table', () => {
    expect(tableMatrix(frag(p('z', 'text')))).toBeNull();
    expect(tableMatrix({ blocks: [p('z', 'text')] })).toBeNull();
  });
});

describe('clearRect', () => {
  it('each cell keeps one empty paragraph; typed text goes in the anchor cell', () => {
    const sel = { tableId: 'T', anchor: 'r1:c1', focus: 'r0:c0' };
    const r = clearRect(grid(), sel, 'Z');
    expect(cellTexts(r.doc, 'r1:c1')).toEqual(['Z']);
    expect(cellTexts(r.doc, 'r1:c0')).toEqual(['']);
    expect(cellTexts(r.doc, 'r0:c1')).toEqual(['']);
    expect(cellTexts(r.doc, 'r0:c2')).toEqual(['c']);
    expect(r.selection.focus.offset).toBe(1);
    expect(r.doc.blocks.find((b) => b.id === r.selection.focus.blockId)!.cell).toBe('r1:c1');
  });
});

describe('rectCorners', () => {
  it('count and spreadsheet-style corners', () => {
    expect(rectCorners(grid(), { tableId: 'T', anchor: 'r2:c2', focus: 'r0:c1' })).toEqual({
      count: 6,
      from: 'B1',
      to: 'C3',
    });
  });
  it('column names past Z', () => {
    const cols = Array.from({ length: 28 }, (_, i) => `c${i}`);
    const d: RichDoc = { blocks: [table('T', ['r'], cols)] };
    expect(rectCorners(d, { tableId: 'T', anchor: 'r:c25', focus: 'r:c27' })).toMatchObject({
      from: 'Z1',
      to: 'AB1',
    });
  });
});
