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
