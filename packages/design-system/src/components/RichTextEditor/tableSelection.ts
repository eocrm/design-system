// tableSelection.ts — pure helpers for the editor's table cell rectangle (DS-97):
// its geometry, its clipboard form (TSV + a table fragment), the public text range
// it reports, and grid fills (paste, clear, type-over). The rectangle itself is
// editor state, never stored; every fill is one edit.
import type { Block, Point, Range, RichDoc } from '../RichText/engine/model';
import { createBlock } from '../RichText/engine/model';
import { blockLength, collapsedRange, findBlockIndex } from '../RichText/engine/position';
import { runsText } from '../RichText/engine/inlines';
import { isVoidBlock } from '../RichText/engine/attachment';
import {
  cellPos,
  cellUnits,
  columnFractions,
  gridIds,
  isCellOf,
  isTextless,
  resolveTree,
  withBody,
} from '../RichText/engine/containers';
import { addColumn, addRow } from '../RichText/engine/table';

/** A cell rectangle of table `tableId`, from cell `anchor` (where it started) to cell `focus`. */
export interface CellSelection {
  tableId: string;
  anchor: string;
  focus: string;
}

/** One cell's content: blocks whose top-level ones have no `parent` / `cell` (the fill sets them). */
export type CellContent = Block[];

const holdsText = (b: Block) => !isVoidBlock(b) && !isTextless(b);

/** The rows × columns (capped grid, in grid order) spanned by live cells `a` and `f`, or null. */
export function cellRect(
  table: Block,
  a: string,
  f: string,
): { rows: string[]; cols: string[] } | null {
  const pa = isCellOf(table, a) ? cellPos(table, a) : undefined;
  const pf = isCellOf(table, f) ? cellPos(table, f) : undefined;
  if (!pa || !pf) return null;
  const { rows, cols } = gridIds(table);
  const span = <T>(list: T[], x: number, y: number) =>
    list.slice(Math.min(x, y), Math.max(x, y) + 1);
  return { rows: span(rows, pa[0], pf[0]), cols: span(cols, pa[1], pf[1]) };
}

/** Live cell `key` moved `dr` rows and `dc` columns, clamped to the grid (`key` itself when not live). */
export function moveCell(table: Block, key: string, dr: number, dc: number): string {
  const pos = isCellOf(table, key) ? cellPos(table, key) : undefined;
  if (!pos) return key;
  const { rows, cols } = gridIds(table);
  const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
  return `${rows[clamp(pos[0] + dr, rows.length)]}:${cols[clamp(pos[1] + dc, cols.length)]}`;
}

/** The table block `sel` names and its index, with the rectangle, or null when it no longer resolves. */
function resolve(doc: RichDoc, sel: CellSelection) {
  const ti = findBlockIndex(doc, sel.tableId);
  const table = doc.blocks[ti];
  if (!table || table.type !== 'table') return null;
  const rect = cellRect(table, sel.anchor, sel.focus);
  return rect && { ti, table, rect, units: cellUnits(resolveTree(doc.blocks), ti) };
}

/** Number of cells `sel` covers in `doc` (0 when it no longer resolves). */
export function rectSize(doc: RichDoc, sel: CellSelection): number {
  const r = resolve(doc, sel);
  return r ? r.rect.rows.length * r.rect.cols.length : 0;
}

/** Every live cell key of `sel`, row-major ([] when it no longer resolves). */
export function rectCells(doc: RichDoc, sel: CellSelection): string[] {
  const r = resolve(doc, sel);
  return r ? r.rect.rows.flatMap((row) => r.rect.cols.map((c) => `${row}:${c}`)) : [];
}

/** The blocks (units with their subtrees, doc order) of cell `key`. */
function cellBlockList(doc: RichDoc, units: Map<string, [number, number][]>, key: string): Block[] {
  return (units.get(key) ?? []).flatMap(([s, e]) => doc.blocks.slice(s, e));
}

/**
 * The rectangle's clipboard payload: `doc`, a table of exactly its rows × columns
 * (the header row only when the rectangle includes it; stored widths rescaled to
 * the copied columns) with those cells' blocks, and `text`, TSV — each cell's
 * text blocks joined by a space, tabs and newlines in them as spaces. Null when
 * `sel` no longer resolves.
 */
export function rectFragment(
  doc: RichDoc,
  sel: CellSelection,
): { doc: RichDoc; text: string } | null {
  const r = resolve(doc, sel);
  if (!r) return null;
  const { table, rect, units } = r;
  const { headerRow: _h, colWidths: _w, ...rest } = withBody(table, {});
  const frag: Block = { ...rest, rowIds: rect.rows, colIds: rect.cols };
  if (table.headerRow === true && rect.rows[0] === gridIds(table).rows[0]) frag.headerRow = true;
  if (table.colWidths) {
    const all = gridIds(table).cols;
    const f = columnFractions(table);
    const picked = rect.cols.map((c) => f[all.indexOf(c)]);
    const sum = picked.reduce((s, v) => s + v, 0);
    frag.colWidths = Object.fromEntries(rect.cols.map((c, k) => [c, picked[k] / sum]));
  }
  const blocks: Block[] = [frag];
  const text = rect.rows
    .map((row) =>
      rect.cols
        .map((c) => {
          const list = cellBlockList(doc, units, `${row}:${c}`);
          blocks.push(...list);
          return list
            .filter(holdsText)
            .map((b) => runsText(b.inlines))
            .join(' ')
            .replace(/[\t\r\n]/g, ' ');
        })
        .join('\t'),
    )
    .join('\n');
  return { doc: { blocks }, text };
}

/**
 * The public text range of `sel`: the anchor cell's start to the focus cell's end
 * (first / last text block of each). An empty cell's end reads as offset 0 of the
 * table block. Null when `sel` no longer resolves.
 */
export function rectRange(doc: RichDoc, sel: CellSelection): Range | null {
  const r = resolve(doc, sel);
  if (!r) return null;
  const edge = (key: string, end: boolean): Point => {
    const list = cellBlockList(doc, r.units, key).filter(holdsText);
    const b = end ? list.at(-1) : list[0];
    return b
      ? { blockId: b.id, offset: end ? blockLength(b) : 0 }
      : { blockId: r.table.id, offset: 0 };
  };
  return { anchor: edge(sel.anchor, false), focus: edge(sel.focus, true) };
}

/**
 * Plain text as a TSV grid (rows of cells), or null when it holds no tab. One
 * trailing line break is dropped; a field starting with `"` is quoted the way
 * spreadsheets write it (tabs, newlines and `""` inside).
 */
export function parseTsv(text: string): string[][] | null {
  if (!text.includes('\t')) return null;
  const s = text.replace(/\r?\n$/, '');
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === '' && closesAt(s, i)) quoted = true;
    else if (ch === '\t') {
      rows[rows.length - 1].push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i += 1;
      rows[rows.length - 1].push(cell);
      cell = '';
      rows.push([]);
    } else cell += ch;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

/** Whether the quote opening a field at `i` closes (before a tab, line break or the end); else it is literal. */
function closesAt(s: string, i: number): boolean {
  for (let j = i + 1; j < s.length; j += 1) {
    if (s[j] !== '"') continue;
    if (s[j + 1] === '"') j += 1;
    else return j + 1 === s.length || /[\t\r\n]/.test(s[j + 1]);
  }
  return false;
}

/** A text grid as cell contents: one paragraph per line of each cell. */
export function textMatrix(rows: string[][]): CellContent[][] {
  return rows.map((row) =>
    row.map((cell) => cell.split(/\r?\n/).map((line) => createBlock('paragraph', line))),
  );
}

/**
 * A pasted fragment's cells when it is one table and nothing else (empty
 * paragraphs aside — Docs / Word wrap their tables in them), as contents in grid
 * order; null otherwise.
 */
export function tableMatrix(fragment: RichDoc): CellContent[][] | null {
  const tree = resolveTree(fragment.blocks);
  const ti = fragment.blocks.findIndex(
    (b, i) => b.type === 'table' && tree.parent[i] === undefined,
  );
  if (ti === -1) return null;
  const table = fragment.blocks[ti];
  const stray = fragment.blocks.some(
    (b, i) =>
      i !== ti &&
      tree.parent[i] === undefined &&
      (b.type === 'table' || !holdsText(b) || runsText(b.inlines).trim() !== ''),
  );
  if (stray) return null;
  const units = cellUnits(tree, ti);
  const { rows, cols } = gridIds(table);
  return rows.map((r) =>
    cols.map((c) =>
      (units.get(`${r}:${c}`) ?? []).flatMap(([s, e]) =>
        fragment.blocks.slice(s, e).map((b, k) => (k === 0 ? withBody(b, {}) : b)),
      ),
    ),
  );
}

/**
 * Fill table `tableId` from cell `start` with `matrix` (rows of cell contents),
 * row-major, as one edit: each covered cell's content is replaced (an empty
 * content leaves one empty paragraph; a short row clears the rest of the
 * rectangle). Rows and columns are added as needed (`addRow` / `addColumn`);
 * cells the `MAX_TABLE_*` caps refuse have their blocks appended to the last
 * filled cell, so no text is lost. The caret lands at the end of `caretCell`
 * (a filled cell's key; default: the last filled cell). Same doc for an unknown
 * table or a start that is not a live cell.
 */
export function fillCells(
  doc: RichDoc,
  tableId: string,
  start: string,
  matrix: CellContent[][],
  caretCell?: string,
): { doc: RichDoc; selection: Range } {
  const same = { doc, selection: collapsedRange(tableId) };
  const ti = findBlockIndex(doc, tableId);
  const t0 = doc.blocks[ti];
  const pos = t0?.type === 'table' && isCellOf(t0, start) ? cellPos(t0, start) : undefined;
  if (!pos || matrix.length === 0) return same;
  const width = Math.max(...matrix.map((row) => row.length));
  let d = doc;
  // ponytail: one addRow / addColumn per missing line, each copying the doc —
  // quadratic in the added lines, bounded by the caps.
  const grow = (axis: 'rows' | 'cols', need: number) => {
    for (let ids = gridIds(d.blocks[ti])[axis]; ids.length < need; ) {
      const r =
        axis === 'rows'
          ? addRow(d, tableId, ids[ids.length - 1], 'below')
          : addColumn(d, tableId, ids[ids.length - 1], 'right');
      if (r.doc === d) return;
      d = r.doc;
      ids = gridIds(d.blocks[ti])[axis];
    }
  };
  grow('cols', pos[1] + width);
  grow('rows', pos[0] + matrix.length);
  const { rows, cols } = gridIds(d.blocks[ti]);
  const fill = new Map<string, Block[]>();
  const extra: Block[] = [];
  let last = start;
  matrix.forEach((row, r) => {
    for (let c = 0; c < width; c += 1) {
      const content = row[c] ?? [];
      const rr = pos[0] + r;
      const cc = pos[1] + c;
      if (rr < rows.length && cc < cols.length) {
        last = `${rows[rr]}:${cols[cc]}`;
        fill.set(last, [...content]);
      } else extra.push(...content);
    }
  });
  fill.get(last)!.push(...extra);
  // Rebuild the table's subtree: the filled cells' old units out, the new content in.
  const tree = resolveTree(d.blocks);
  let end = ti + 1;
  while (end < d.blocks.length && tree.depth[end] > tree.depth[ti]) end += 1;
  const blocks = d.blocks.slice(0, ti + 1);
  for (let k = ti + 1; k < end; ) {
    let e = k + 1;
    while (e < end && tree.depth[e] > tree.depth[k]) e += 1;
    if (!(tree.parent[k] === tableId && fill.has(tree.cell[k] ?? '')))
      blocks.push(...d.blocks.slice(k, e));
    k = e;
  }
  let caret = collapsedRange(tableId);
  for (const [key, content] of fill) {
    const list = content.length ? content : [createBlock('paragraph')];
    for (const b of list)
      blocks.push(b.parent === undefined ? withBody(b, { parent: tableId, cell: key }) : b);
    if (key === (caretCell ?? last)) {
      const b = list.filter(holdsText).at(-1) ?? list[list.length - 1];
      caret = collapsedRange(b.id, holdsText(b) ? blockLength(b) : 0);
    }
  }
  blocks.push(...d.blocks.slice(end));
  return { doc: { blocks }, selection: caret };
}

/** Spreadsheet-style column name of 0-based column `k`: A … Z, AA, AB … */
function columnName(k: number): string {
  let name = '';
  for (let n = k + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

/**
 * The rectangle's size and corners for an announcement: `count` cells, `from`
 * its top-left and `to` its bottom-right as column letter + row number ("B1").
 * Null when `sel` no longer resolves.
 */
export function rectCorners(
  doc: RichDoc,
  sel: CellSelection,
): { count: number; from: string; to: string } | null {
  const r = resolve(doc, sel);
  if (!r) return null;
  const { rows, cols } = gridIds(r.table);
  const label = (row: string, col: string) =>
    `${columnName(cols.indexOf(col))}${rows.indexOf(row) + 1}`;
  const { rows: rr, cols: rc } = r.rect;
  return {
    count: rr.length * rc.length,
    from: label(rr[0], rc[0]),
    to: label(rr[rr.length - 1], rc[rc.length - 1]),
  };
}

/** The rectangle's top-left cell key, or null when `sel` no longer resolves. */
export function rectTopLeft(doc: RichDoc, sel: CellSelection): string | null {
  const r = resolve(doc, sel);
  return r && `${r.rect.rows[0]}:${r.rect.cols[0]}`;
}

/**
 * Clear every cell of `sel` (each keeps one empty paragraph) as one edit; with
 * `typed`, the anchor cell holds just that text instead. The caret lands at the
 * end of the anchor cell. Same doc when `sel` no longer resolves.
 */
export function clearRect(
  doc: RichDoc,
  sel: CellSelection,
  typed = '',
): { doc: RichDoc; selection: Range } {
  const r = resolve(doc, sel);
  if (!r) return { doc, selection: collapsedRange(sel.tableId) };
  const { rows, cols } = r.rect;
  const matrix = rows.map((row) =>
    cols.map((c) =>
      typed && `${row}:${c}` === sel.anchor ? [createBlock('paragraph', typed)] : [],
    ),
  );
  return fillCells(doc, sel.tableId, `${rows[0]}:${cols[0]}`, matrix, sel.anchor);
}
