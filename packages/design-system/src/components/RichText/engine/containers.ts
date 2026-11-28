// containers.ts — container blocks (callout, toggle, table) + tree helpers over
// the flat block list. Pure + immutable.
//
// Tolerant view: a peer can hand us a malformed doc (a `parent` that was
// deleted, an empty container, a child separated from its container by an
// unrelated block). Nothing here repairs it in place — every helper reads the
// doc through `resolveParents`' interpretation instead: a block's `parent` only
// counts while that container is still "open" (the block sits inside the
// container's contiguous run); anything else is read as top level.
//
// Tables: a table's children are grouped into cells by `cell` ('<rowId>:<colId>').
// A block's BODY is its effective parent plus, inside a table, its cell; every
// edit that compares or assigns "the same container" compares body keys, so a
// cell behaves like its own container. A table child with no `cell` reads as in
// the first cell; one whose `cell` names a missing row/column is hidden (not
// rendered), and so is everything inside it.
import type { Block, CalloutTone, Point, RichDoc } from './model';
import { createBlock } from './model';

/** True for blocks whose body is the following blocks with `parent` = their id. */
export function isContainer(block: Pick<Block, 'type'>): boolean {
  return block.type === 'callout' || block.type === 'toggle' || block.type === 'table';
}

/** INTERNAL. A container that holds no text of its own (`callout`, `table`): edits snap into it. */
export function isTextless(block: Pick<Block, 'type'>): boolean {
  return block.type === 'callout' || block.type === 'table';
}

/** INTERNAL. A block that holds editable text: not a void, not a callout / table. */
function holdsText(block: Pick<Block, 'type'>): boolean {
  return block.type !== 'attachment' && block.type !== 'divider' && !isTextless(block);
}

/** INTERNAL. A stored id list read tolerantly: a non-array reads as `[]`, non-strings are skipped. */
export function idList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** INTERNAL. The `'<rowId>:<colId>'` key of the table's first cell, or `undefined` for an empty grid. */
export function firstCell(table: Block): string | undefined {
  const { rows, cols } = grid(table);
  return rows.length === 0 || cols.length === 0 ? undefined : `${rows[0]}:${cols[0]}`;
}

/** INTERNAL. Whether `cell` names a row × column of `table` within the caps (ids may contain ':'). */
export function isCellOf(table: Block, cell: string): boolean {
  const { rowSet, colSet } = grid(table); // a cell past the caps reads as missing (hidden)
  for (let k = cell.indexOf(':'); k !== -1; k = cell.indexOf(':', k + 1))
    if (rowSet.has(cell.slice(0, k)) && colSet.has(cell.slice(k + 1))) return true;
  return false;
}

/** Most columns a table is read / imported with; later columns are not enumerated. */
export const MAX_TABLE_COLS = 128;
/** Most rows a table is read / imported with; later rows are not enumerated. */
export const MAX_TABLE_ROWS = 2000;
/** Most cells (rows × columns) a table is read / imported with: rows past it are not enumerated. */
export const MAX_TABLE_CELLS = 10000;

/**
 * INTERNAL. A table's row and column ids, read tolerantly (see `idList`),
 * duplicates once, capped at `MAX_TABLE_COLS` columns and then at
 * `MAX_TABLE_ROWS` / `MAX_TABLE_CELLS` rows, so a hostile stored grid can't make
 * a renderer or serializer enumerate millions of cells. Every reader of the
 * grid (render, serialize, cell lookup) goes through this.
 */
export function gridIds(table: Block): { rows: string[]; cols: string[] } {
  const { rows, cols } = grid(table);
  return { rows: rows.slice(), cols: cols.slice() };
}

/** The first `max` distinct string ids of a stored list (non-arrays read as `[]`). */
function cappedIds(v: unknown, max: number): Set<string> {
  const out = new Set<string>();
  if (!Array.isArray(v)) return out;
  for (const x of v) {
    if (out.size >= max) break;
    if (typeof x === 'string') out.add(x);
  }
  return out;
}

interface Grid {
  rows: string[];
  cols: string[];
  rowSet: Set<string>;
  colSet: Set<string>;
}
// Blocks are immutable, so a table's capped grid is computed once per block
// object: resolveTree's cell lookups are O(1) whatever the stored id lists hold.
const grids = new WeakMap<Block, Grid>();

/** The capped grid of `table` (see `gridIds`), memoized per block object. */
function grid(table: Block): Grid {
  let g = grids.get(table);
  if (!g) {
    const colSet = cappedIds(table.colIds, MAX_TABLE_COLS);
    const maxRows = Math.min(
      MAX_TABLE_ROWS,
      Math.floor(MAX_TABLE_CELLS / Math.max(1, colSet.size)),
    );
    const rowSet = cappedIds(table.rowIds, maxRows);
    g = { rows: [...rowSet], cols: [...colSet], rowSet, colSet };
    grids.set(table, g);
  }
  return g;
}

/** INTERNAL. Every cell key of `table`, row-major, duplicate row / column ids read once. */
export function gridCells(table: Block): string[] {
  const { rows, cols } = gridIds(table);
  return rows.flatMap((r) => cols.map((c) => `${r}:${c}`));
}

/**
 * Deepest container nesting the engine reads. A container that would sit deeper
 * (a malformed or hostile shared doc) reads as a sibling at the cap, and so do
 * its children — never written back. Bounds every tree walk (render, serialize).
 */
export const MAX_CONTAINER_DEPTH = 16;

/** INTERNAL. The tolerant reading of a block list (see `resolveTree`). */
export interface Tree {
  /** Effective parent id per index (`undefined` = top level). */
  parent: (string | undefined)[];
  /** Container nesting depth per index. */
  depth: number[];
  /** Effective cell per index: only when the effective parent is a table and the cell exists. */
  cell: (string | undefined)[];
  /** True for a block that is not rendered: in a missing row/column, or inside one that is. */
  hidden: boolean[];
  /** Body key per index: effective parent ⊕ cell. Equal keys = the same container body. */
  body: string[];
  /** The `cell` a block created in this block's body takes (a hidden block's stale one included). */
  bodyCell: (string | undefined)[];
}

/**
 * INTERNAL. Effective parent id, nesting depth and table cell per index. One
 * pass with a stack of the containers that are still open. A container past
 * `MAX_CONTAINER_DEPTH` stays on the stack as a pass-through entry (so its run
 * is still tracked) but adds no depth; its children resolve to the deepest
 * container that does count.
 */
export function resolveTree(blocks: Block[]): Tree {
  const tree: Tree = { parent: [], depth: [], cell: [], hidden: [], body: [], bodyCell: [] };
  // Open containers. The first `MAX_CONTAINER_DEPTH` entries count as parents;
  // any above them are capped pass-throughs (a capped entry is always above every
  // real one, so the real entries are exactly the stack's prefix).
  const open: string[] = [];
  const openBlock: Block[] = [];
  const openHidden: boolean[] = [];
  for (const b of blocks) {
    const at = b.parent === undefined ? -1 : open.lastIndexOf(b.parent);
    open.length = at + 1; // close every container this block is not inside
    openBlock.length = at + 1;
    openHidden.length = at + 1;
    const real = Math.min(open.length, MAX_CONTAINER_DEPTH);
    const p = real === 0 ? undefined : open[real - 1];
    const box = real === 0 ? undefined : openBlock[real - 1];
    let hidden = real === 0 ? false : openHidden[real - 1];
    let cell: string | undefined;
    let bodyCell: string | undefined;
    let body = p ?? '';
    if (box?.type === 'table') {
      cell = b.cell === undefined ? firstCell(box) : isCellOf(box, b.cell) ? b.cell : undefined;
      bodyCell = cell ?? b.cell;
      if (cell === undefined) hidden = true;
      // \u0000 separates the cell; \u0001 marks a stale one, so it never equals a live cell.
      body = `${body}\u0000${cell ?? `\u0001${b.cell ?? ''}`}`;
    }
    tree.parent.push(p);
    tree.depth.push(real);
    tree.cell.push(cell);
    tree.hidden.push(hidden);
    tree.body.push(body);
    tree.bodyCell.push(bodyCell);
    if (isContainer(b)) {
      open.push(b.id);
      openBlock.push(b);
      openHidden.push(hidden);
    }
  }
  return tree;
}

/** A container body: the parent id plus, inside a table, the cell key. */
export interface Body {
  parent?: string;
  cell?: string;
}

/** INTERNAL. Body key of block `index` (`parent` ⊕ `cell`): equal keys = same container body. */
export function bodyKey(from: RichDoc | Tree, index: number): string {
  return ('blocks' in from ? resolveTree(from.blocks) : from).body[index];
}

/** INTERNAL. The body block `index` sits in, as the `parent` / `cell` a new block next to it takes. */
export function bodyOf(tree: Tree, index: number): Body {
  return { parent: tree.parent[index], cell: tree.bodyCell[index] };
}

/** INTERNAL. `block` placed in `body`: `parent` and `cell` set, or their keys removed when undefined. */
export function withBody(block: Block, body: Body): Block {
  const next = withParent(block, body.parent);
  if (body.cell === undefined) delete next.cell;
  else next.cell = body.cell;
  return next;
}

/** INTERNAL. Exclusive end of block `index`'s subtree, read from `depth`. */
function endIn(depth: number[], index: number): number {
  let end = index + 1;
  while (end < depth.length && depth[end] > depth[index]) end += 1;
  return end;
}

/**
 * INTERNAL. Index of the nearest earlier block in the same body as `index` (the
 * previous sibling, skipping other cells and nested bodies), or -1 when
 * `index` is first in its body.
 */
export function prevInBody(blocks: Block[], tree: Tree, index: number): number {
  for (let j = index - 1; j >= 0; j -= 1) {
    if (blocks[j].id === tree.parent[index]) return -1; // reached the own container
    if (tree.body[j] === tree.body[index]) return j;
  }
  return -1;
}

/** INTERNAL. Index of the nearest later sibling in the same body as `index`, or -1 when it is last. */
export function nextInBody(tree: Tree, index: number): number {
  for (let j = index + 1; j < tree.depth.length && tree.depth[j] >= tree.depth[index]; j += 1)
    if (tree.body[j] === tree.body[index]) return j;
  return -1;
}

/** True when block `index` is the first block of its body (container body or table cell). */
export function firstInBody(doc: RichDoc, index: number): boolean {
  return prevInBody(doc.blocks, resolveTree(doc.blocks), index) === -1;
}

/** True when block `index` is the last block of its body (container body or table cell). */
export function lastInBody(doc: RichDoc, index: number): boolean {
  return nextInBody(resolveTree(doc.blocks), index) === -1;
}

/**
 * INTERNAL. Index of the first / last (`last`) text block inside container
 * `index` in VISUAL order: a table's cells row-major (document order within a
 * cell; hidden ones skipped), a toggle's summary before its body. -1 when it
 * holds none (a toggle always has its summary).
 */
export function textDescendant(blocks: Block[], tree: Tree, index: number, last: boolean): number {
  const box = blocks[index];
  if (box.type === 'toggle' && !last) return index;
  const end = endIn(tree.depth, index);
  let units: number[] = [];
  for (let k = index + 1; k < end; k = endIn(tree.depth, k)) units.push(k);
  if (box.type === 'table') {
    const rank = new Map(gridCells(box).map((c, n) => [c, n]));
    units = units
      .filter((k) => tree.cell[k] !== undefined)
      .sort((x, y) => rank.get(tree.cell[x]!)! - rank.get(tree.cell[y]!)!); // stable: doc order in a cell
  }
  if (last) units.reverse();
  for (const k of units) {
    if (isContainer(blocks[k])) {
      const t = textDescendant(blocks, tree, k, last);
      if (t !== -1) return t;
    } else if (holdsText(blocks[k])) return k;
  }
  return box.type === 'toggle' ? index : -1;
}

/**
 * INTERNAL. Table `tableIdx`'s direct children grouped by live cell key: each a
 * `[start, end)` unit (the child and its subtree), document order within a
 * cell. Hidden children (a missing row / column) are left out.
 */
export function cellUnits(tree: Tree, tableIdx: number): Map<string, [number, number][]> {
  const units = new Map<string, [number, number][]>();
  const end = endIn(tree.depth, tableIdx);
  for (let k = tableIdx + 1; k < end; k = endIn(tree.depth, k)) {
    const c = tree.cell[k];
    if (c === undefined) continue;
    const list = units.get(c) ?? [];
    list.push([k, endIn(tree.depth, k)]);
    units.set(c, list);
  }
  return units;
}

/**
 * INTERNAL. Table `tableIdx`'s direct children that are in no live cell (a
 * missing row / column, or past the caps), as `[start, end)` units in document
 * order. Hidden when rendered, but anything that writes or exports (serializers,
 * `degradeContainers`) keeps them, after the table, so no text is lost.
 */
export function strayUnits(tree: Tree, tableIdx: number): [number, number][] {
  const out: [number, number][] = [];
  const end = endIn(tree.depth, tableIdx);
  for (let k = tableIdx + 1; k < end; k = endIn(tree.depth, k))
    if (tree.cell[k] === undefined) out.push([k, endIn(tree.depth, k)]);
  return out;
}

/** Indexes of table `tableIdx`'s direct children in cell `cellKey`, in document order. */
export function cellBlocks(doc: RichDoc, tableIdx: number, cellKey: string): number[] {
  const tree = resolveTree(doc.blocks);
  const id = doc.blocks[tableIdx]?.id;
  const out: number[] = [];
  const end = endIn(tree.depth, tableIdx);
  for (let k = tableIdx + 1; k < end; k += 1)
    if (tree.parent[k] === id && tree.cell[k] === cellKey) out.push(k);
  return out;
}

/** INTERNAL. Index of each block's effective container (-1 = top level). Always < the block's own index. */
export function parentIndexes(blocks: Block[]): number[] {
  const { parent } = resolveTree(blocks);
  const last = new Map<string, number>();
  return blocks.map((b, i) => {
    const p = parent[i] === undefined ? -1 : (last.get(parent[i]!) ?? -1);
    if (isContainer(b)) last.set(b.id, i);
    return p;
  });
}

/** INTERNAL. Index of the outermost table enclosing block `index` (itself excluded), or -1. */
export function outermostTable(blocks: Block[], index: number): number {
  const up = parentIndexes(blocks);
  let found = -1;
  for (let i = up[index], n = 0; i !== -1 && n <= MAX_CONTAINER_DEPTH; i = up[i], n += 1)
    if (blocks[i].type === 'table') found = i;
  return found;
}

/**
 * Effective parent per block id after tolerant interpretation: a missing or
 * non-container parent, or a child outside its container's contiguous run,
 * reads as `undefined` (top level). Insertion order = document order.
 */
export function resolveParents(doc: RichDoc): Map<string, string | undefined> {
  const { parent } = resolveTree(doc.blocks);
  return new Map(doc.blocks.map((b, i) => [b.id, parent[i]]));
}

/** Exclusive end index of the block at `index` and its descendants. */
export function subtreeEnd(doc: RichDoc, index: number): number {
  const { depth } = resolveTree(doc.blocks);
  let end = index + 1;
  while (end < doc.blocks.length && depth[end] > depth[index]) end += 1;
  return end;
}

/** Half-open `[start, end)` index range of a container's body. */
export function childRange(doc: RichDoc, containerIndex: number): [number, number] {
  return [containerIndex + 1, subtreeEnd(doc, containerIndex)];
}

/** Effective ancestor ids of block `id`, nearest first. `[]` at top level / unknown id. */
export function parentChain(doc: RichDoc, id: string): string[] {
  const parents = resolveParents(doc);
  const chain: string[] = [];
  // Hop-bounded: duplicate block ids can make the id-keyed map cyclic.
  for (
    let p = parents.get(id);
    p !== undefined && chain.length < MAX_CONTAINER_DEPTH;
    p = parents.get(p)
  )
    chain.push(p);
  return chain;
}

/** INTERNAL. `block` with `parent` set, or the key removed when `parent` is undefined. */
export function withParent(block: Block, parent: string | undefined): Block {
  const next = { ...block };
  if (parent === undefined) delete next.parent;
  else next.parent = parent;
  return next;
}

/**
 * Remove container `containerId`, lifting its direct children to its own
 * effective body (parent and cell). A toggle's summary survives as a paragraph
 * (same id) in its place; a callout disappears; a table disappears with its
 * cells' content lifted row-major (as `degradeContainers`). No-op (same ref) for an unknown / non-container id.
 */
export function unwrapContainer(doc: RichDoc, containerId: string): RichDoc {
  const idx = doc.blocks.findIndex((b) => b.id === containerId);
  if (idx === -1 || !isContainer(doc.blocks[idx])) return doc;
  // A table's cells come out row-major, as `degradeContainers` reads them.
  if (doc.blocks[idx].type === 'table') return liftContainers(doc, (_, i) => i === idx);
  const tree = resolveTree(doc.blocks);
  const lifted = bodyOf(tree, idx);
  const box = doc.blocks[idx];
  const blocks = doc.blocks.map((b, i) =>
    tree.parent[i] === containerId ? withBody(b, lifted) : b,
  );
  if (box.type === 'toggle') {
    blocks[idx] = withBody(
      { ...createBlock('paragraph', '', { id: box.id }), inlines: box.inlines },
      lifted,
    );
  } else {
    blocks.splice(idx, 1);
  }
  return { blocks };
}

/**
 * INTERNAL. A callout holds no text, so an edit never acts on the callout block
 * itself: a `point` on one snaps to offset 0 of its first text descendant (a
 * toggle summary counts); with none, a new empty first-child paragraph is
 * inserted and the point moves there. A point on a table snaps the same way
 * into its first cell (see `cellCaret`); a table with no cells stays put. Any
 * other point comes back as is (same doc).
 */
export function calloutCaret(doc: RichDoc, point: Point): { doc: RichDoc; point: Point } {
  const idx = doc.blocks.findIndex((b) => b.id === point.blockId);
  if (idx === -1) return { doc, point };
  const box = doc.blocks[idx];
  if (box.type === 'table') {
    const c = firstCell(box);
    return c === undefined ? { doc, point } : cellCaret(doc, idx, c);
  }
  if (box.type !== 'callout') return { doc, point };
  const k = textDescendant(doc.blocks, resolveTree(doc.blocks), idx, false);
  if (k !== -1) return { doc, point: { blockId: doc.blocks[k].id, offset: 0 } };
  const para = createBlock('paragraph', '', { parent: point.blockId });
  const blocks = doc.blocks.slice();
  blocks.splice(idx + 1, 0, para);
  return { doc: { blocks }, point: { blockId: para.id, offset: 0 } };
}

/**
 * INTERNAL. Offset 0 of the first text block in cell `cellKey` of table
 * `tableIdx` (nested bodies included, document order). A cell with none gets a
 * new empty paragraph (the user's own edit, never a repair) holding the point.
 */
export function cellCaret(
  doc: RichDoc,
  tableIdx: number,
  cellKey: string,
): { doc: RichDoc; point: Point } {
  const tree = resolveTree(doc.blocks);
  const id = doc.blocks[tableIdx].id;
  const end = endIn(tree.depth, tableIdx);
  let inCell = false;
  for (let k = tableIdx + 1; k < end; k += 1) {
    if (tree.parent[k] === id) inCell = tree.cell[k] === cellKey;
    if (inCell && holdsText(doc.blocks[k]))
      return { doc, point: { blockId: doc.blocks[k].id, offset: 0 } };
  }
  const para = createBlock('paragraph', '', { parent: id, cell: cellKey });
  const blocks = doc.blocks.slice();
  blocks.splice(tableIdx + 1, 0, para);
  return { doc: { blocks }, point: { blockId: para.id, offset: 0 } };
}

const TONES: readonly CalloutTone[] = ['info', 'success', 'warning', 'danger', 'neutral'];

/** INTERNAL. A stored/imported tone, validated: anything unknown reads as `'info'`. */
export function calloutTone(value: unknown): CalloutTone {
  return TONES.includes(value as CalloutTone) ? (value as CalloutTone) : 'info';
}

// One short emoji sequence (pictographs, ZWJ, variation selectors, skin tones,
// flags, keycaps), at most 16 code points, with at least one non-ASCII char.
const EMOJI_RE = /^(?=.*[^\x00-\x7f])[\p{Extended_Pictographic}\p{Emoji_Component}]{1,16}$/u;

/** INTERNAL. A callout icon if it is a short emoji string, else `undefined` (dropped). */
export function calloutIcon(value: unknown): string | undefined {
  return typeof value === 'string' && EMOJI_RE.test(value) ? value : undefined;
}

/**
 * Remove every container whose type is not enabled (paste / value import into
 * an editor that has the type gated off): a callout is replaced by its
 * children, a toggle by its summary paragraph followed by its children, a
 * table by its cells' content row-major (a cell with no blocks → one empty
 * paragraph; blocks in no live cell — a missing row/column, or past the
 * `MAX_TABLE_*` caps — follow in document order, so no text is lost), `cell` dropped. The lifted children take the removed container's own
 * body (parent and cell) and keep their order. A stale `parent` ref to a
 * removed container (a block outside its run) is re-pointed the same way, so a
 * later block that reuses the id (ids are per-session counters) can't silently
 * adopt it. Same ref when nothing is removed.
 */
export function degradeContainers(
  doc: RichDoc,
  enabled: { callout?: boolean; toggle?: boolean; table?: boolean },
): RichDoc {
  return liftContainers(doc, (b) => !enabled[b.type as 'callout' | 'toggle' | 'table']);
}

/**
 * INTERNAL. Flatten (as `degradeContainers` does) every container of a fragment
 * that is about to land at nesting depth `baseDepth` whose children would sit
 * past `MAX_CONTAINER_DEPTH`. Its content is kept, lifted into the deepest
 * container that still fits. Same ref when everything fits.
 */
export function capContainerDepth(doc: RichDoc, baseDepth: number): RichDoc {
  const { depth } = resolveTree(doc.blocks);
  return liftContainers(doc, (_, i) => baseDepth + depth[i] >= MAX_CONTAINER_DEPTH);
}

/** INTERNAL. Flatten every table of `doc` (a fragment about to land in a table cell). */
export function liftTables(doc: RichDoc): RichDoc {
  return liftContainers(doc, (b) => b.type === 'table');
}

/** Remove the containers `drop` picks, lifting their bodies (see `degradeContainers`). */
function liftContainers(doc: RichDoc, drop: (b: Block, index: number) => boolean): RichDoc {
  const tree = resolveTree(doc.blocks);
  const gone = doc.blocks.map((b, i) => isContainer(b) && drop(b, i));
  if (!gone.includes(true)) return doc;
  // Reading order: document order, except a removed table's subtree, read cell
  // by cell row-major (i = -1: the empty paragraph standing in for an empty cell).
  const items: { b: Block; i: number }[] = [];
  const walk = (from: number, to: number) => {
    for (let i = from; i < to; ) {
      const b = doc.blocks[i];
      if (!gone[i] || b.type !== 'table') {
        items.push({ b, i });
        i += 1;
        continue;
      }
      const end = endIn(tree.depth, i);
      const units = cellUnits(tree, i);
      items.push({ b, i });
      for (const c of gridCells(b)) {
        const us = units.get(c);
        if (!us) items.push({ b: createBlock('paragraph', '', { parent: b.id, cell: c }), i: -1 });
        else for (const [s, e] of us) walk(s, e);
      }
      // Content in no live cell (stale or past the caps) follows: a write never drops text.
      for (const [s, e] of strayUnits(tree, i)) walk(s, e);
      i = end;
    }
  };
  walk(0, doc.blocks.length);
  // id → its fully lifted body. Filled in reading order, and a parent always
  // precedes its children, so each lookup is already resolved: no chain walk (and
  // no loop a duplicate-id cycle could trap).
  const removed = new Map<string, Body>();
  const lift = (body: Body) =>
    body.parent !== undefined && removed.has(body.parent) ? removed.get(body.parent)! : body;
  for (const { b, i } of items) if (i !== -1 && gone[i]) removed.set(b.id, lift(bodyOf(tree, i)));
  const blocks: Block[] = [];
  for (const { b, i } of items) {
    if (i !== -1 && gone[i]) {
      if (b.type === 'toggle') {
        // The summary survives as a paragraph (same id) in the toggle's place.
        const para = { ...createBlock('paragraph', '', { id: b.id }), inlines: b.inlines };
        blocks.push(withBody(para, removed.get(b.id)!));
      }
    } else {
      blocks.push(
        b.parent !== undefined && removed.has(b.parent) ? withBody(b, removed.get(b.parent)!) : b,
      );
    }
  }
  return { blocks };
}
