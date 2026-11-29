// table.ts — Layer D. Table grid operations. Pure + immutable; each returns
// { doc, selection }. A table's grid is `rowIds` × `colIds`; its content is the
// child blocks keyed by `cell` ('<rowId>:<colId>'), in any order within the
// table's subtree (see containers.ts). Row / column ids come from `nextId`; the
// editor renames new ones through `createBlockId` like block ids.
import type { Block, Point, Range, RichDoc } from './model';
import { createBlock, nextId } from './model';
import { blockLength, collapsedRange, findBlockIndex } from './position';
import { isVoidBlock } from './attachment';
import { blockUnitRange, removeBlockUnit } from './blockUnit';
import {
  MAX_CONTAINER_DEPTH,
  MAX_TABLE_CELLS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  bodyOf,
  calloutCaret,
  cellCaret,
  endIn,
  columnMinWidth,
  idList,
  isContainer,
  outermostTable,
  resolveTree,
  subtreeEnd,
  withBody,
} from './containers';

type Result = { doc: RichDoc; selection: Range };

const at = (p: Point): Range => collapsedRange(p.blockId, p.offset);

/** Whether a `rows` × `cols` grid (distinct ids) fits the `MAX_TABLE_*` caps. */
const fits = (rows: number, cols: number): boolean =>
  rows <= MAX_TABLE_ROWS && cols <= MAX_TABLE_COLS && rows * cols <= MAX_TABLE_CELLS;

/** One empty paragraph per cell of the given rows × columns, as children of `tableId`. */
function cellParagraphs(tableId: string, rows: string[], cols: string[]): Block[] {
  return rows.flatMap((r) =>
    cols.map((c) => createBlock('paragraph', '', { parent: tableId, cell: `${r}:${c}` })),
  );
}

/** The table block `tableId` and its index, or null when it is not a table. */
function findTable(doc: RichDoc, tableId: string): { t: Block; i: number } | null {
  const i = findBlockIndex(doc, tableId);
  return i === -1 || doc.blocks[i].type !== 'table' ? null : { t: doc.blocks[i], i };
}

/** `doc` with block `i` replaced and `extra` inserted at the end of the table's subtree. */
function patchTable(doc: RichDoc, i: number, t: Block, extra: Block[] = []): RichDoc {
  const blocks = doc.blocks.slice();
  blocks[i] = t;
  blocks.splice(subtreeEnd(doc, i), 0, ...extra);
  return { blocks };
}

/** Widths rescaled so they sum to 1; `undefined` when none are left. */
function normalized(w: Record<string, number>): Record<string, number> | undefined {
  const sum = Object.values(w).reduce((s, v) => s + v, 0);
  if (!(sum > 0)) return undefined;
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v / sum]));
}

/** `t` with `colWidths` set, or its key removed when `w` is undefined. */
function withWidths(t: Block, w: Record<string, number> | undefined): Block {
  const { colWidths: _old, ...rest } = t;
  return w ? { ...rest, colWidths: w } : rest;
}

/**
 * Insert a `rows` × `cols` table (clamped to the `MAX_TABLE_*` caps; one empty paragraph per cell) at `point`; the
 * caret lands in the first cell. An empty text block at the caret is replaced;
 * otherwise the table goes after the caret block's unit, at its level. Inside a
 * table cell (anywhere below a table) it goes after the outermost table instead
 * — a table never sits in a cell. Same-ref no-op for an unknown block or past
 * the container nesting cap.
 */
export function createTable(
  doc: RichDoc,
  point: Point,
  rows = 3,
  cols = 3,
  headerRow = true,
): Result {
  const same = { doc, selection: at(point) };
  const snap = calloutCaret(doc, point);
  const d = snap.doc;
  const idx = findBlockIndex(d, snap.point.blockId);
  if (idx === -1) return same;
  const tree = resolveTree(d.blocks);
  let outer = outermostTable(d.blocks, idx);
  if (outer === -1 && d.blocks[idx].type === 'table') outer = idx;
  const anchor = outer === -1 ? idx : outer;
  if (tree.depth[anchor] + 1 > MAX_CONTAINER_DEPTH) return same;
  const cur = d.blocks[idx];
  const replace = outer === -1 && !isVoidBlock(cur) && !isContainer(cur) && blockLength(cur) === 0;
  const pos =
    outer !== -1 ? subtreeEnd(d, outer) : replace ? idx : blockUnitRange(d.blocks, idx).end;
  // Clamped to the caps (MAX_TABLE_COLS, then rows within MAX_TABLE_ROWS / MAX_TABLE_CELLS).
  const nc = Math.min(MAX_TABLE_COLS, Math.max(1, Math.floor(cols) || 1));
  const nr = Math.min(
    MAX_TABLE_ROWS,
    Math.floor(MAX_TABLE_CELLS / nc),
    Math.max(1, Math.floor(rows) || 1),
  );
  const rowIds = Array.from({ length: nr }, nextId);
  const colIds = Array.from({ length: nc }, nextId);
  const table = withBody(
    { ...createBlock('table'), rowIds, colIds, ...(headerRow ? { headerRow: true } : {}) },
    bodyOf(tree, anchor),
  );
  const cells = cellParagraphs(table.id, rowIds, colIds);
  const blocks = d.blocks.slice();
  blocks.splice(pos, replace ? 1 : 0, table, ...cells);
  return { doc: { blocks }, selection: collapsedRange(cells[0].id) };
}

/**
 * Add a row above / below row `rowId` of table `tableId`, one empty paragraph per
 * column; the caret lands in its first cell. Same-ref no-op for an unknown table
 * or row, or when the grid would pass `MAX_TABLE_ROWS` / `MAX_TABLE_CELLS`.
 */
export function addRow(
  doc: RichDoc,
  tableId: string,
  rowId: string,
  side: 'above' | 'below',
): Result {
  const found = findTable(doc, tableId);
  const rows = idList(found?.t.rowIds);
  const k = rows.indexOf(rowId);
  const ncols = new Set(idList(found?.t.colIds)).size;
  if (!found || k === -1 || !fits(new Set(rows).size + 1, ncols))
    return { doc, selection: collapsedRange(tableId) };
  const id = nextId();
  rows.splice(side === 'above' ? k : k + 1, 0, id);
  const cells = cellParagraphs(tableId, [id], [...new Set(idList(found.t.colIds))]);
  const next = patchTable(doc, found.i, { ...found.t, rowIds: rows }, cells);
  return { doc: next, selection: collapsedRange(cells[0]?.id ?? tableId) };
}

/**
 * INTERNAL. Grow table `tableId` in one pass towards `rows` × `cols` distinct
 * ids: columns first (after the last), then rows (after the last), each as far
 * as the `MAX_TABLE_*` caps allow, one empty paragraph per new cell. Stored
 * `colWidths` give each new column the live columns' average share, the total
 * kept (as `addColumn`). Same ref when nothing is added or for a non-table.
 */
export function growTable(doc: RichDoc, tableId: string, rows: number, cols: number): RichDoc {
  const found = findTable(doc, tableId);
  if (!found) return doc;
  const oldRows = [...new Set(idList(found.t.rowIds))];
  const oldCols = [...new Set(idList(found.t.colIds))];
  let nc = oldCols.length;
  while (nc < cols && fits(oldRows.length, nc + 1)) nc += 1;
  let nr = oldRows.length;
  while (nr < rows && fits(nr + 1, nc)) nr += 1;
  const newCols = Array.from({ length: nc - oldCols.length }, nextId);
  const newRows = Array.from({ length: nr - oldRows.length }, nextId);
  if (!newCols.length && !newRows.length) return doc;
  let t: Block = {
    ...found.t,
    rowIds: [...idList(found.t.rowIds), ...newRows],
    colIds: [...idList(found.t.colIds), ...newCols],
  };
  if (found.t.colWidths && newCols.length) {
    const live = Object.entries(found.t.colWidths).filter(
      ([k, v]) => oldCols.includes(k) && Number.isFinite(v) && v > 0,
    );
    const total = Math.min(
      1,
      live.reduce((s, [, v]) => s + v, 0),
    );
    const share = total / Math.max(1, live.length);
    const w = normalized({
      ...Object.fromEntries(live),
      ...Object.fromEntries(newCols.map((c) => [c, share])),
    });
    t = withWidths(t, w && Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * total])));
  }
  const cells = [
    ...cellParagraphs(tableId, oldRows, newCols),
    ...cellParagraphs(tableId, newRows, [...oldCols, ...newCols]),
  ];
  return patchTable(doc, found.i, t, cells);
}

/**
 * Add a column left / right of column `colId` of table `tableId`, one empty
 * paragraph per row; when `colWidths` is stored, the new column gets the
 * average width of the live columns' entries (stale keys dropped), and the
 * total stays what they summed to (≤ 1). The caret lands in its first cell. Same-ref no-op for an unknown
 * table or column, or when the grid would pass `MAX_TABLE_COLS` / `MAX_TABLE_CELLS`.
 */
export function addColumn(
  doc: RichDoc,
  tableId: string,
  colId: string,
  side: 'left' | 'right',
): Result {
  const found = findTable(doc, tableId);
  const cols = idList(found?.t.colIds);
  const k = cols.indexOf(colId);
  const nrows = new Set(idList(found?.t.rowIds)).size;
  if (!found || k === -1 || !fits(nrows, new Set(cols).size + 1))
    return { doc, selection: collapsedRange(tableId) };
  const id = nextId();
  cols.splice(side === 'left' ? k : k + 1, 0, id);
  const cells = cellParagraphs(tableId, [...new Set(idList(found.t.rowIds))], [id]);
  let t: Block = { ...found.t, colIds: cols };
  if (found.t.colWidths) {
    // Only live columns' valid widths count (stale keys dropped). The new column
    // gets their average share; the total stays what they summed to (≤ 1).
    const live = Object.entries(found.t.colWidths).filter(
      ([k, v]) => cols.includes(k) && Number.isFinite(v) && v > 0,
    );
    const total = Math.min(
      1,
      live.reduce((s, [, v]) => s + v, 0),
    );
    const w = normalized({ ...Object.fromEntries(live), [id]: total / Math.max(1, live.length) });
    t = withWidths(t, w && Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * total])));
  }
  return {
    doc: patchTable(doc, found.i, t, cells),
    selection: collapsedRange(cells[0]?.id ?? tableId),
  };
}

/** Table `found` with every direct child unit whose cell is in `drop` removed. */
function withoutCells(doc: RichDoc, i: number, t: Block, drop: Set<string>): Block[] {
  // One tree for the whole pass: per-child `subtreeEnd` re-resolved it (O(n²)).
  const tree = resolveTree(doc.blocks);
  const end = endIn(tree.depth, i);
  const blocks: Block[] = [...doc.blocks.slice(0, i), t];
  for (let k = i + 1; k < end; ) {
    const e = endIn(tree.depth, k);
    if (!(tree.parent[k] === t.id && drop.has(tree.cell[k] ?? '')))
      blocks.push(...doc.blocks.slice(k, e));
    k = e;
  }
  return [...blocks, ...doc.blocks.slice(end)];
}

/** Caret in the cell (`row`, `col`) of the table at `i` (`cellCaret`, which may add a paragraph). */
function caretIn(doc: RichDoc, i: number, row: string, col: string): Result {
  const r = cellCaret(doc, i, `${row}:${col}`);
  return { doc: r.doc, selection: at(r.point) };
}

/**
 * Delete row `rowId` of table `tableId` with its cells' content (nested blocks
 * too). Deleting the last row deletes the table. The caret lands in the first
 * cell of the row that takes its place (else the one above). Same-ref no-op for
 * an unknown table or row.
 */
export function deleteRow(doc: RichDoc, tableId: string, rowId: string): Result {
  const found = findTable(doc, tableId);
  const rows = idList(found?.t.rowIds);
  const k = rows.indexOf(rowId);
  if (!found || k === -1) return { doc, selection: collapsedRange(tableId) };
  const left = rows.filter((r) => r !== rowId);
  const cols = idList(found.t.colIds);
  if (left.length === 0 || cols.length === 0) return deleteTable(doc, tableId);
  const t = { ...found.t, rowIds: left };
  const d = { blocks: withoutCells(doc, found.i, t, new Set(cols.map((c) => `${rowId}:${c}`))) };
  return caretIn(d, found.i, left[Math.min(k, left.length - 1)], cols[0]);
}

/**
 * Delete column `colId` of table `tableId` with its cells' content; its stored
 * width is dropped and the rest rescaled. Deleting the last column deletes the
 * table. The caret lands in the first row's cell of the column that takes its
 * place (else the one to the left). Same-ref no-op for an unknown table or column.
 */
export function deleteColumn(doc: RichDoc, tableId: string, colId: string): Result {
  const found = findTable(doc, tableId);
  const cols = idList(found?.t.colIds);
  const k = cols.indexOf(colId);
  if (!found || k === -1) return { doc, selection: collapsedRange(tableId) };
  const left = cols.filter((c) => c !== colId);
  const rows = idList(found.t.rowIds);
  if (left.length === 0 || rows.length === 0) return deleteTable(doc, tableId);
  let t: Block = { ...found.t, colIds: left };
  if (found.t.colWidths) {
    const { [colId]: _gone, ...rest } = found.t.colWidths;
    t = withWidths(t, normalized(rest));
  }
  const d = { blocks: withoutCells(doc, found.i, t, new Set(rows.map((r) => `${r}:${colId}`))) };
  return caretIn(d, found.i, rows[0], left[Math.min(k, left.length - 1)]);
}

/** Turn table `tableId`'s header row on / off; `selection` comes back as is. Same-ref no-op for an unknown table. */
export function toggleHeaderRow(doc: RichDoc, tableId: string, selection: Range): Result {
  const found = findTable(doc, tableId);
  if (!found) return { doc, selection };
  const { headerRow, ...rest } = found.t;
  return {
    doc: patchTable(doc, found.i, headerRow ? rest : { ...rest, headerRow: true }),
    selection,
  };
}

/**
 * Store column widths (fractions keyed by column id) on table `tableId`. Keys
 * that are not columns and non-positive / non-finite values are dropped, values
 * over 1 are clamped to 1; none
 * left removes `colWidths` (auto widths). `selection` comes back as is. Same-ref
 * no-op for an unknown table.
 */
export function setColumnWidths(
  doc: RichDoc,
  tableId: string,
  widths: Record<string, number>,
  selection: Range,
): Result {
  const found = findTable(doc, tableId);
  if (!found) return { doc, selection };
  const cols = new Set(idList(found.t.colIds));
  const kept = Object.entries(widths)
    .filter(([k, v]) => cols.has(k) && Number.isFinite(v) && v > 0)
    .map(([k, v]) => [k, Math.min(1, v)]);
  const t = withWidths(found.t, kept.length ? Object.fromEntries(kept) : undefined);
  return { doc: patchTable(doc, found.i, t), selection };
}

/** Delete table `tableId` with all its content (see `removeBlockUnit`). Same-ref no-op for a non-table. */
export function deleteTable(doc: RichDoc, tableId: string): Result {
  return findTable(doc, tableId)
    ? removeBlockUnit(doc, tableId)
    : { doc, selection: collapsedRange(tableId) };
}

/**
 * INTERNAL. Move the border between column `k` and column `k + 1` by `delta` (a
 * fraction of the table; positive = column `k` wider): the two columns trade
 * width, both clamped at the table's floor (`columnMinWidth`, or half the pair when
 * the pair is narrower than two floors), so the total is
 * unchanged; a column already past the floor never moves against `delta`. The
 * last column has no such border (the table edge): `widths` come back as is.
 */
export function resizeColumn(widths: number[], k: number, delta: number): number[] {
  if (k < 0 || k + 1 >= widths.length) return widths;
  const pair = widths[k] + widths[k + 1];
  // A pair already under twice the floor splits at most evenly (never inverts the clamp).
  const lo = Math.min(columnMinWidth(widths.length), pair / 2);
  const clamped = Math.min(pair - lo, Math.max(lo, widths[k] + delta));
  const grown = delta >= 0 ? Math.max(widths[k], clamped) : Math.min(widths[k], clamped);
  const out = widths.slice();
  out[k] = grown;
  out[k + 1] = pair - grown;
  return out;
}
