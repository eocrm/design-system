// blockDrop.ts — pure geometry for block drag-to-reorder. Maps a pointer Y to the
// "gap" index (0..n) where a dropped block should land, by comparing against each
// block box's vertical midpoint; `gapTarget` adds the nesting level (which
// container, if any, the drop lands in) from the pointer X; `cellTarget` resolves a
// drop into the table cell under the pointer (2-D: the cell box, then Y within it).
import type { Block } from '../RichText/engine/model';
import { isContainer, resolveTree } from '../RichText/engine/containers';

export function gapIndexFromY(rects: { top: number; height: number }[], y: number): number {
  for (let i = 0; i < rects.length; i += 1) {
    if (y < rects[i].top + rects[i].height / 2) return i;
  }
  return rects.length;
}

/** A visible block row: its model index and vertical box (a callout's row is its head strip). */
export interface DropRow {
  index: number;
  top: number;
  height: number;
}

/** Where a drop lands: a gap index in the CURRENT block array + the new parent container (+ its cell, in a table). */
export interface DropTarget {
  index: number;
  parentId: string | undefined;
  cell?: string;
}

/** A table cell's box (shell-relative) and its top-level block rows, for a drop into the cell. */
export interface DropCell {
  tableId: string;
  /** The cell key (`'<rowId>:<colId>'`). */
  cell: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** The cell's own blocks (the table's children in this cell, minus the dragged unit), model order. */
  rows: DropRow[];
  /** The gap past the cell's last block: the table subtree's end (cell order in the flat list is free). */
  end: number;
}

/**
 * The drop target in the table cell under the pointer (`x`, `y`), or null when
 * the pointer is in no cell. Within the cell, `y` picks the gap between its
 * blocks. A unit holding a table is refused (no table in a cell), and a block
 * dropped back beside itself in its own cell stays put: both return its own slot.
 */
export function cellTarget(
  blocks: Block[],
  cells: DropCell[],
  unit: { start: number; end: number },
  x: number,
  y: number,
): DropTarget | null {
  const c = cells.find((k) => x >= k.left && x < k.right && y >= k.top && y < k.bottom);
  if (!c) return null;
  if (blocks.slice(unit.start, unit.end).some((b) => b.type === 'table')) {
    const tree = resolveTree(blocks);
    return { index: unit.start, parentId: tree.parent[unit.start], cell: tree.cell[unit.start] };
  }
  const k = gapIndexFromY(c.rows, y);
  // Back beside itself in its own cell: its own slot (a no-op), not a reorder
  // of the flat list that changes nothing visible.
  const tree = resolveTree(blocks);
  if (
    tree.parent[unit.start] === c.tableId &&
    tree.cell[unit.start] === c.cell &&
    k === c.rows.filter((r) => r.index < unit.start).length
  )
    return { index: unit.start, parentId: c.tableId, cell: c.cell };
  return { index: k < c.rows.length ? c.rows[k].index : c.end, parentId: c.tableId, cell: c.cell };
}

/**
 * The drop target at pointer (`y`, `x`) for the dragged unit `unit` (half-open
 * model range). `y` picks the row boundary; the containers enclosing that gap
 * whose body still admits it (the following block is no deeper than a child),
 * plus top level, are the candidate levels, and `x` picks among them: the
 * deepest container whose body inline-start edge (`bodyStart`, measured for
 * open containers only — a closed toggle is never a target) is at or before `x`
 * in the inline direction (left edge ≤ x; in `rtl`, right edge ≥ x), else the
 * shallowest candidate. A gap inside the unit returns its own slot. Tables lay
 * out in 2-D: the caller passes `rows` / `bodyStart` without a table's
 * descendants (the table is one row) and resolves cells with `cellTarget`.
 */
export function gapTarget(
  blocks: Block[],
  rows: DropRow[],
  bodyStart: ReadonlyMap<string, number>,
  unit: { start: number; end: number },
  y: number,
  x: number,
  rtl = false,
): DropTarget {
  const tree = resolveTree(blocks);
  const { parent, depth } = tree;
  const k = gapIndexFromY(rows, y);
  const g = k < rows.length ? rows[k].index : blocks.length;
  const own = { index: unit.start, parentId: parent[unit.start], cell: tree.cell[unit.start] };
  if (g > unit.start && g < unit.end) return own;
  // Neighbours once the unit is lifted out.
  const next = g === unit.start ? unit.end : g;
  const prev = g === unit.end ? unit.start - 1 : g - 1;
  const minDepth = next < blocks.length ? depth[next] : 0;
  const idxOf = new Map<string, number>();
  blocks.forEach((b, i) => {
    if (i <= prev) idxOf.set(b.id, i); // the nearest preceding block per id
  });
  // Containers enclosing the gap, nearest first (`prev` itself when it is one).
  const levels: DropTarget['parentId'][] = [];
  for (let i = prev; i >= 0; i = parent[i] === undefined ? -1 : (idxOf.get(parent[i]!) ?? -1)) {
    const b = blocks[i];
    if (isContainer(b) && bodyStart.has(b.id) && depth[i] + 1 >= minDepth) levels.push(b.id);
  }
  if (minDepth === 0) levels.push(undefined);
  if (levels.length === 0) return own;
  const inside = (edge: number) => (rtl ? edge >= x : edge <= x);
  const hit = levels.findIndex((id) => id === undefined || inside(bodyStart.get(id)!));
  return { index: g, parentId: levels[hit === -1 ? levels.length - 1 : hit] };
}
