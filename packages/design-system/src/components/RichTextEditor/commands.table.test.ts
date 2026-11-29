import { createBlock } from '../RichText/engine/model';
import type { Block, BlockType, RichDoc } from '../RichText/engine/model';
import { resolveTree } from '../RichText/engine/containers';
import {
  cutSlice,
  runContainerBackspace,
  runContainerEnter,
  runExitContainer,
  runInsertDivider,
  runUnwrap,
  runWrap,
  selectionSlice,
} from './commands';
import { applyInput } from './input';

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
const span = (a: string, ao: number, f: string, fo: number) => ({
  anchor: { blockId: a, offset: ao },
  focus: { blockId: f, offset: fo },
});
const never = () => false;

const grid = () =>
  doc(
    table('T', ['r1', 'r2'], ['c1', 'c2']),
    b('paragraph', 'a', 'T', 'r1:c1'),
    b('paragraph', 'b', 'T', 'r1:c2'),
    b('paragraph', 'c', 'T', 'r2:c1'),
    b('paragraph', 'd', 'T', 'r2:c2'),
    b('paragraph', 'x'),
  );

describe('table commands', () => {
  it('divider in a cell: divider and trailing paragraph take the cell', () => {
    const r = runInsertDivider(grid(), caret('b', 1));
    const dv = r.doc.blocks.find((x) => x.type === 'divider')!;
    expect(dv).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(at(r.doc, r.selection.anchor.blockId)).toMatchObject({ parent: 'T', cell: 'r1:c2' });
  });
  it('exiting a callout inside a cell lands in that cell', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('callout', 'k', 'T', 'r:c2'),
      b('paragraph', 'kk', 'k'),
    );
    const r = runExitContainer(d, 'k');
    expect(at(r.doc, r.selection.anchor.blockId)).toMatchObject({ parent: 'T', cell: 'r:c2' });
  });
  it('Enter on an empty last line of a cell does not exit the table', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('paragraph', 'a', 'T', 'r:c1'),
      b('paragraph', 'e', 'T', 'r:c1', ''),
      b('paragraph', 'f', 'T', 'r:c2', ''),
    );
    expect(runContainerEnter(d, caret('e'))).toBeNull();
    expect(runContainerEnter(d, caret('f'))).toBeNull();
  });
  it('Enter on an empty last line of a callout in a cell exits into the cell', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('callout', 'k', 'T', 'r:c2'),
      b('paragraph', 'kk', 'k'),
      b('paragraph', 'e', 'k', undefined, ''),
    );
    const r = runContainerEnter(d, caret('e'))!;
    expect(at(r.doc, 'e')).toMatchObject({ parent: 'T', cell: 'r:c2' });
  });
  it('Backspace at the start of a cell is a no-op', () => {
    const d = grid();
    expect(runContainerBackspace(d, caret('a'))!.doc).toBe(d);
    expect(runContainerBackspace(d, caret('c'))!.doc).toBe(d);
  });
  it('wrap inside a cell: the callout takes the cell, its body does not', () => {
    const r = runWrap(grid(), caret('b'), 'callout');
    const k = r.doc.blocks.find((x) => x.type === 'callout')!;
    expect(k).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(at(r.doc, 'b').parent).toBe(k.id);
    expect(at(r.doc, 'b').cell).toBeUndefined();
  });
  it('wrap never crosses cells', () => {
    const d = grid();
    expect(runWrap(d, span('a', 0, 'b', 1), 'callout').doc).toBe(d);
  });
  it('wrap in a cell leaves interleaved blocks of other cells alone', () => {
    const d = doc(
      table('T', ['r'], ['c1', 'c2']),
      b('paragraph', 'a1', 'T', 'r:c1'),
      b('paragraph', 'b1', 'T', 'r:c2'),
      b('paragraph', 'a2', 'T', 'r:c1'),
    );
    const r = runWrap(d, span('a1', 0, 'a2', 1), 'toggle');
    expect(at(r.doc, 'b1')).toMatchObject({ parent: 'T', cell: 'r:c2' });
    const tree = resolveTree(r.doc.blocks);
    r.doc.blocks.forEach((x, i) => expect(tree.parent[i]).toBe(x.parent));
    expect(at(r.doc, 'a1')).toMatchObject({ type: 'toggle', cell: 'r:c1' });
    expect(at(r.doc, 'a2').parent).toBe('a1');
  });
  it('unwrapping a table lifts its cells row-major', () => {
    const d = doc(
      table('T', ['r1'], ['c1', 'c2']),
      b('paragraph', 'b', 'T', 'r1:c2'),
      b('paragraph', 'a', 'T', 'r1:c1'),
    );
    const r = runUnwrap(d, 'T');
    expect(ids(r.doc)).toEqual(['a', 'b']);
    expect(r.doc.blocks.every((x) => x.parent === undefined && x.cell === undefined)).toBe(true);
    expect(r.selection.anchor.blockId).toBe('a');
  });
  it('copy/cut of part of a table takes only text, of all of it the table', () => {
    const part = selectionSlice(grid(), span('a', 0, 'b', 1), never);
    expect(part.doc.blocks.some((x) => x.type === 'table')).toBe(false);
    expect(part.whole).toEqual([]);
    const all = selectionSlice(grid(), span('a', 0, 'd', 1), never);
    expect(all.doc.blocks[0].type).toBe('table');
    expect(all.whole).toEqual(['T']);
    const cut = cutSlice(grid(), span('a', 0, 'd', 1), all.whole);
    expect(cut.doc.blocks.some((x) => x.type === 'table')).toBe(false);
    expect(cut.doc.blocks.some((x) => x.id === cut.selection.anchor.blockId)).toBe(true);
    const over = selectionSlice(
      doc(b('paragraph', 'p'), ...grid().blocks),
      span('p', 0, 'x', 1),
      never,
    );
    expect(over.doc.blocks.filter((x) => x.parent === 'T').map((x) => x.cell)).toEqual([
      'r1:c1',
      'r1:c2',
      'r2:c1',
      'r2:c2',
    ]);
  });
});

describe('whole-table copy/cut with over-cap (overflow) blocks', () => {
  // 129 columns: c128 is past MAX_TABLE_COLS, so 'over' renders after the table.
  const cols = Array.from({ length: 129 }, (_, i) => `c${i}`);
  const big = () =>
    doc(
      table('B', ['r'], cols),
      b('paragraph', 'first', 'B', 'r:c0'),
      b('paragraph', 'over', 'B', 'r:c128'),
      b('paragraph', 'last', 'B', 'r:c127'),
      b('paragraph', 'after'),
    );
  it('covers exactly the visible table: overflow not copied, kept by cut', () => {
    const range = span('first', 0, 'last', 4);
    const s = selectionSlice(big(), range, never);
    expect(s.whole).toEqual(['B']);
    expect(ids(s.doc)).not.toContain('over');
    expect(s.text).not.toContain('over');
    const cut = cutSlice(big(), range, s.whole);
    expect(ids(cut.doc)).toEqual(['over', 'after']);
    expect(at(cut.doc, 'over').parent).toBeUndefined();
    expect(at(cut.doc, 'over').cell).toBeUndefined();
  });
  it('a selection visibly over the overflow block takes it too', () => {
    const range = span('first', 0, 'over', 2);
    const s = selectionSlice(big(), range, never);
    expect(ids(s.doc)).toContain('over');
    const cut = cutSlice(big(), range, s.whole);
    expect(at(cut.doc, 'over').inlines[0].text).toBe('er');
    expect(at(cut.doc, 'over').parent).toBeUndefined();
  });
});

describe('table — forward Delete', () => {
  it('at the end of a block before a table: caret to the visually first cell, no edit', () => {
    const d = doc(
      b('paragraph', 'p'),
      table('T', ['r'], ['a', 'b']),
      b('paragraph', 'x', 'T', 'r:b'),
      b('paragraph', 'y', 'T', 'r:a'),
    );
    const r = applyInput(d, caret('p', 1), 'deleteContentForward', null)!;
    expect(r.doc).toBe(d);
    expect(r.selection.anchor).toEqual({ blockId: 'y', offset: 0 });
  });
  it('at the end of a cell never touches another cell', () => {
    const d = doc(
      table('T', ['r'], ['a', 'b']),
      b('paragraph', 'b1', 'T', 'r:b'),
      b('paragraph', 'a1', 'T', 'r:a'),
      b('paragraph', 'b2', 'T', 'r:b'),
    );
    const r = applyInput(d, caret('a1', 2), 'deleteContentForward', null);
    expect(r?.doc ?? d).toBe(d);
    const w = applyInput(d, caret('a1', 2), 'deleteWordForward', null);
    expect(w?.doc ?? d).toBe(d);
    // Within one cell it still merges.
    const m = applyInput(d, caret('b1', 2), 'deleteContentForward', null)!;
    expect(at(m.doc, 'b1').inlines[0].text).toBe('b1b2');
  });
});
