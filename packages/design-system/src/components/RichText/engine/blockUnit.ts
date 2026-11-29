// blockUnit.ts — Layer D. Block-"unit" helpers + structural transforms. A unit is
// a single block, except a list item, which carries its deeper descendant run
// (the contiguous following items at greater effective depth in its sibling
// group), and a container, which carries its whole subtree. Pure + immutable.
import type { RichDoc, Block, Range } from './model';
import { createBlock, nextId, emptyDoc } from './model';
import { isListItem, effectiveDepths } from './listDepths';
import { findBlockIndex } from './position';
import {
  MAX_CONTAINER_DEPTH,
  isCellOf,
  isContainer,
  outermostTable,
  resolveTree,
  subtreeEnd,
  withBody,
} from './containers';

function collapsed(blockId: string, offset = 0): Range {
  return { anchor: { blockId, offset }, focus: { blockId, offset } };
}

/** Half-open index range `[start, end)` of the unit anchored at `index`. */
export function blockUnitRange(blocks: Block[], index: number): { start: number; end: number } {
  if (index < 0 || index >= blocks.length) return { start: index, end: index };
  if (isContainer(blocks[index])) return { start: index, end: subtreeEnd({ blocks }, index) };
  if (!isListItem(blocks[index])) return { start: index, end: index + 1 };
  const eff = effectiveDepths(blocks);
  const { body } = resolveTree(blocks);
  const d = eff[index];
  let end = index + 1;
  while (
    end < blocks.length &&
    isListItem(blocks[end]) &&
    eff[end] > d &&
    body[end] === body[index]
  )
    end += 1;
  return { start: index, end };
}

/**
 * Index of the previous sibling's anchor (same body — effective parent and table
 * cell — and depth, same list run), or -1 when `index` is the first child /
 * first block. Descendant blocks of an earlier sibling (greater depth, or inside
 * a container) and blocks of other table cells are skipped.
 */
export function prevSiblingAnchor(blocks: Block[], index: number): number {
  const eff = effectiveDepths(blocks);
  const { parent, body } = resolveTree(blocks);
  const d = eff[index];
  for (let i = index - 1; i >= 0; i -= 1) {
    if (blocks[i].id === parent[index]) return -1; // reached the own container
    if (body[i] !== body[index]) continue; // inside an earlier sibling container / other cell
    if (eff[i] < d) return -1; // hit an ancestor (or a depth-0 boundary for d>0)
    if (eff[i] === d && (d === 0 || isListItem(blocks[i]))) return i;
    // eff[i] > d → descendant of an earlier sibling: keep skipping
  }
  return -1;
}

/**
 * Move the unit anchored at `blockId` one step (`dir`: -1 up / +1 down) among its
 * siblings, stepping into and out of containers at the edges: a non-container
 * block past an adjacent sibling container enters it (as its last child going
 * up, its first child going down) — a container swaps with it instead; at its
 * container's first child going up (last child going down) a block steps out
 * above (below) the container. Otherwise a same-depth swap with the
 * adjacent sibling unit, so depths are preserved. Tables are not stepped into
 * or out of (a block swaps past a table; at a cell's edge it stays): cells
 * change by drag. No-op (returns the SAME doc reference) at an edge / when there
 * is no move in that direction.
 */
export function moveBlockUnit(
  doc: RichDoc,
  blockId: string,
  dir: -1 | 1,
): { doc: RichDoc; selection: Range } {
  const blocks = doc.blocks;
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed(blockId) };
  const u = blockUnitRange(blocks, idx);
  const eff = effectiveDepths(blocks);
  const d = eff[idx];
  const tree = resolveTree(blocks);
  const { parent, body } = tree;
  // The own container: the nearest preceding block carrying the parent id.
  let own = -1;
  if (parent[idx] !== undefined)
    for (let i = idx - 1; i >= 0 && own === -1; i -= 1) if (blocks[i].id === parent[idx]) own = i;
  const ownTable = own !== -1 && blocks[own].type === 'table';
  const stepOut = (at: number) =>
    moveBlockUnitToIndex(doc, blockId, at, parent[own], tree.bodyCell[own]);

  // Only a non-container steps INTO a neighbour (never a table); nesting a container is a drag.
  const enters = (k: number) =>
    !isContainer(blocks[idx]) && isContainer(blocks[k]) && blocks[k].type !== 'table';
  if (dir < 0) {
    const p = prevSiblingAnchor(blocks, idx);
    if (p !== -1 && enters(p)) return moveBlockUnitToIndex(doc, blockId, u.start, blocks[p].id);
    if (p === -1 && own !== -1 && own === idx - 1 && !ownTable) return stepOut(own);
    if (p === -1) return { doc, selection: collapsed(blockId) };
    const moving = blocks.slice(u.start, u.end);
    const before = blocks.slice(p, u.start);
    const next = [...blocks.slice(0, p), ...moving, ...before, ...blocks.slice(u.end)];
    return { doc: { blocks: next }, selection: collapsed(blockId) };
  }

  // The next sibling: the first later block of the same body (other cells skipped).
  let n = u.end;
  if (ownTable) {
    // From the unit's end (a list head's deeper items share its body).
    const stop = subtreeEnd(doc, own);
    while (n < stop && body[n] !== body[idx]) n += 1;
  }
  const hasNext = n < blocks.length && eff[n] === d && body[n] === body[idx];
  if (hasNext && enters(n)) return moveBlockUnitToIndex(doc, blockId, n + 1, blocks[n].id);
  if (!hasNext && own !== -1 && !ownTable && d === 0 && u.end === subtreeEnd(doc, own))
    return stepOut(u.end);
  if (!hasNext) return { doc, selection: collapsed(blockId) };
  const nextUnit = blockUnitRange(blocks, n);
  const moving = blocks.slice(u.start, u.end);
  const after = blocks.slice(u.end, nextUnit.end);
  const next = [...blocks.slice(0, u.start), ...after, ...moving, ...blocks.slice(nextUnit.end)];
  return { doc: { blocks: next }, selection: collapsed(blockId) };
}

/**
 * Clone blocks with fresh ids (inline runs copied so marks aren't shared).
 * `parent` refs to blocks inside `blocks` are remapped to the clones' ids.
 */
function cloneBlocks(blocks: Block[]): Block[] {
  const ids = new Map(blocks.map((b) => [b.id, nextId()]));
  return blocks.map((b) => ({
    ...b,
    id: ids.get(b.id)!,
    ...(b.parent !== undefined && ids.has(b.parent) ? { parent: ids.get(b.parent) } : {}),
    // `?? []` so duplicating a void block (an `attachment` carries no `inlines`)
    // can't crash on undefined.
    inlines: (b.inlines ?? []).map((r) => ({ ...r, marks: r.marks.slice() })),
  }));
}

/**
 * Duplicate the unit anchored at `blockId`, inserting the clones immediately
 * after the unit. Fresh ids (a cloned container's children point at the cloned
 * container); depths and the anchor's `parent` preserved. Caret lands on the
 * clone's anchor.
 */
export function duplicateBlockUnit(
  doc: RichDoc,
  blockId: string,
): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed(blockId) };
  const u = blockUnitRange(doc.blocks, idx);
  const copies = cloneBlocks(doc.blocks.slice(u.start, u.end));
  const blocks = [...doc.blocks.slice(0, u.end), ...copies, ...doc.blocks.slice(u.end)];
  return { doc: { blocks }, selection: collapsed(copies[0].id) };
}

/**
 * Remove the unit anchored at `blockId`. Empties to a single empty paragraph if
 * it was the whole document. Caret lands on the next surviving block, else the
 * previous, else the new empty paragraph.
 */
export function removeBlockUnit(doc: RichDoc, blockId: string): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed(blockId) };
  const u = blockUnitRange(doc.blocks, idx);
  const blocks = [...doc.blocks.slice(0, u.start), ...doc.blocks.slice(u.end)];
  if (blocks.length === 0) {
    const fresh = emptyDoc();
    return { doc: fresh, selection: collapsed(fresh.blocks[0].id) };
  }
  const caretIdx = Math.min(u.start, blocks.length - 1);
  return { doc: { blocks }, selection: collapsed(blocks[caretIdx].id) };
}

/**
 * Insert an empty paragraph directly after the block unit anchored at `blockId`,
 * as its sibling (same `parent` and `cell`).
 */
export function insertEmptyBlockBelow(
  doc: RichDoc,
  blockId: string,
): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed(blockId) };
  const u = blockUnitRange(doc.blocks, idx);
  const fresh = withBody(createBlock('paragraph'), doc.blocks[idx]);
  const blocks = [...doc.blocks.slice(0, u.end), fresh, ...doc.blocks.slice(u.end)];
  return { doc: { blocks }, selection: collapsed(fresh.id) };
}

/**
 * Move the unit anchored at `blockId` so its first block lands at array index
 * `target` (coordinates of the CURRENT array), as a child of container
 * `parentId` (undefined = top level) — in a table, in its cell `cell` (required
 * there, and must name an existing row × column). The unit's top level is re-parented (the
 * head, plus a list head's deeper items, which share its parent); blocks nested
 * inside a moved container keep their `parent`. The moved unit's top depth is
 * clamped to a value valid for its new predecessor in that sibling group
 * (`prevListDepth + 1`, else 0); descendants shift by the same delta. No-op
 * (same doc ref) when `target` falls inside the unit, `parentId` is inside the
 * unit, `parentId` is not an existing container, `cell` is missing / unknown
 * for a table (or given for a non-table), `target` is not a gap at that
 * container's child level (or at top level for `undefined`), a moved container
 * would nest past `MAX_CONTAINER_DEPTH`, `nestingAllowed` refuses, or nothing
 * would change — so a wrong caller never writes a malformed
 * `parent`.
 */
export function moveBlockUnitToIndex(
  doc: RichDoc,
  blockId: string,
  target: number,
  parentId?: string,
  cell?: string,
): { doc: RichDoc; selection: Range } {
  const blocks = doc.blocks;
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed(blockId) };
  const u = blockUnitRange(blocks, idx);
  const oldTree = resolveTree(blocks);
  if (target > u.start && target < u.end) return { doc, selection: collapsed(blockId) };
  const moving = blocks.slice(u.start, u.end);
  if (moving.some((b) => b.id === parentId)) return { doc, selection: collapsed(blockId) };
  const rest = [...blocks.slice(0, u.start), ...blocks.slice(u.end)];
  let insertAt = target > u.start ? target - moving.length : target;
  insertAt = Math.max(0, Math.min(insertAt, rest.length));
  // No movement (dropped back onto its own slot, same container) → same doc ref,
  // like moveBlockUnit's no-ops.
  if (insertAt === u.start && moving[0].parent === parentId && moving[0].cell === cell) {
    return { doc, selection: collapsed(blockId) };
  }

  // The gap must sit at `parentId`'s child level: inside its body (or anywhere
  // for top level), with the following block no deeper than a child (a deeper
  // one belongs to a nested container the insertion would split).
  const restTree = resolveTree(rest);
  const nextDepth = insertAt < rest.length ? restTree.depth[insertAt] : 0;
  let box: number | undefined;
  if (parentId === undefined) {
    if (nextDepth > 0 || cell !== undefined) return { doc, selection: collapsed(blockId) };
  } else {
    const p = rest.findIndex((b) => b.id === parentId);
    box = p;
    if (
      p === -1 ||
      !isContainer(rest[p]) ||
      // A cell is required in a table (and must exist), and meaningless elsewhere.
      (rest[p].type === 'table'
        ? cell === undefined || !isCellOf(rest[p], cell)
        : cell !== undefined) ||
      insertAt <= p ||
      insertAt > subtreeEnd({ blocks: rest }, p) ||
      nextDepth > restTree.depth[p] + 1
    )
      return { doc, selection: collapsed(blockId) };
    // Past the cap a container's children would read as its siblings, and the
    // next edit would rewrite their stored `parent`: refuse instead.
    const local = resolveTree(moving).depth;
    const height = Math.max(0, ...moving.map((b, k) => (isContainer(b) ? local[k] + 1 : 0)));
    if (restTree.depth[p] + 1 + height > MAX_CONTAINER_DEPTH)
      return { doc, selection: collapsed(blockId) };
  }
  if (box !== undefined && !nestingAllowed(moving, rest[box], rest))
    return { doc, selection: collapsed(blockId) };

  // Re-parent the unit's top level: the head plus any block sharing its old
  // body (a list head's deeper items are siblings, not children).
  let adjusted = moving.map((b, k) =>
    oldTree.body[u.start + k] === oldTree.body[u.start]
      ? withBody(b, { parent: parentId, cell })
      : b,
  );
  if (isListItem(moving[0])) {
    const prev = insertAt - 1;
    // Clamp against the predecessor's EFFECTIVE depth (what the renderer shows),
    // consistent with the rest of the engine's depth reasoning — but only when it
    // is a sibling in the destination group.
    const effRest = effectiveDepths(rest);
    const restParent = restTree.parent;
    const prevDepth =
      prev >= 0 &&
      isListItem(rest[prev]) &&
      restParent[prev] === parentId &&
      (restTree.bodyCell[prev] ?? undefined) === cell
        ? effRest[prev]
        : -1;
    const maxDepth = prevDepth + 1;
    const topRaw = moving[0].depth ?? 0;
    const newTop = Math.max(0, Math.min(topRaw, maxDepth));
    const delta = newTop - topRaw;
    if (delta !== 0) {
      adjusted = adjusted.map((b) =>
        isListItem(b) ? { ...b, depth: Math.max(0, (b.depth ?? 0) + delta) } : b,
      );
    }
  }
  const next = [...rest.slice(0, insertAt), ...adjusted, ...rest.slice(insertAt)];
  return { doc: { blocks: next }, selection: collapsed(blockId) };
}

/**
 * INTERNAL. Whether the unit `moving` may become a child of container `box`
 * (a block of `blocks`, the doc it lands in): never a table into a table cell,
 * i.e. into a table or anything below one.
 */
export function nestingAllowed(moving: Block[], box: Block, blocks: Block[] = [box]): boolean {
  if (!moving.some((b) => b.type === 'table')) return true;
  const i = blocks.indexOf(box);
  return box.type !== 'table' && (i === -1 || outermostTable(blocks, i) === -1);
}
