// transforms.ts — Layer D. Document transforms. Pure + immutable; each returns
// { doc, selection } (the new doc + where the caret/selection should land).
import type { RichDoc, Block, Point, Range, Mark, MarkType } from './model';
import { createBlock, nextId, rightHalf } from './model';
import { normalizeInlines, sliceInlines, mapMarksOverRange, runsLength } from './inlines';
import { withMark, withoutMark, hasMark } from './marks';
import {
  blockLength,
  findBlockIndex,
  orderedRange,
  isCollapsed,
  collapsedRange,
  marksForTypedText,
} from './position';
import { isVoidBlock } from './attachment';
import { isListItem } from './listDepths';
import {
  MAX_CONTAINER_DEPTH,
  bodyOf,
  calloutCaret,
  capContainerDepth,
  isContainer,
  isTextless,
  liftTables,
  outermostTable,
  parentChain,
  parentIndexes,
  prevInBody,
  resolveTree,
  textDescendant,
  visualRanks,
  withBody,
} from './containers';

/**
 * INTERNAL. Ordered range ends with any end on a callout (which holds no text)
 * snapped to its first (start) / last (end) text descendant, as if the user had
 * selected that text. Without one, or if snapping would cross the other end, the
 * callout end stays put. Shared by `deleteRange` and the editor's copy slice so
 * cut deletes exactly what copy took.
 */
export function snapCalloutEnds(
  doc: RichDoc,
  start: Point,
  end: Point,
): { start: Point; end: Point } {
  const si = findBlockIndex(doc, start.blockId);
  const ei = findBlockIndex(doc, end.blockId);
  if (si === -1 || ei === -1) return { start, end };
  // First / last text descendant in visual order (a table's cells row-major).
  const tree = resolveTree(doc.blocks);
  const textIn = (i: number, last: boolean): number => textDescendant(doc.blocks, tree, i, last);
  let s = si;
  if (isTextless(doc.blocks[si])) {
    const t = textIn(si, false);
    if (t !== -1 && t <= ei) {
      s = t;
      start = { blockId: doc.blocks[t].id, offset: 0 };
    }
  }
  if (isTextless(doc.blocks[ei])) {
    const t = textIn(ei, true);
    if (t !== -1 && t >= s) end = { blockId: doc.blocks[t].id, offset: blockLength(doc.blocks[t]) };
  }
  return { start, end };
}

/**
 * INTERNAL. Range ends (any order) made safe for an edit over tables, in VISUAL
 * order (see `visualRanks`): a range from inside a table cell to outside it (or
 * into another cell) stops at the end of the start cell; one from outside a
 * table into a cell stops before that table. Cell-rectangle selection is the
 * editor's, not this. Same points (same refs) when the doc has no table or both
 * ends sit in one block. Shared by `deleteRange` and the editor's copy slice, so
 * every range edit (typing over, Delete, cut, paste) and copy act on the same span.
 */
export function tableSafeEnds(
  doc: RichDoc,
  start: Point,
  end: Point,
): { start: Point; end: Point } {
  if (start.blockId === end.blockId || !doc.blocks.some((b) => b.type === 'table'))
    return { start, end };
  let si = findBlockIndex(doc, start.blockId);
  let ei = findBlockIndex(doc, end.blockId);
  if (si === -1 || ei === -1) return { start, end };
  const tree = resolveTree(doc.blocks);
  const rank = visualRanks(doc.blocks, tree);
  if (rank[si] > rank[ei]) [start, end, si, ei] = [end, start, ei, si];
  const up = parentIndexes(doc.blocks);
  // The table cell holding block `i` (at any depth) as [tableIndex, body key]; none for over-cap content.
  const cellOf = (i: number): [number, string] | undefined => {
    for (let a = i, n = 0; up[a] !== -1 && n <= MAX_CONTAINER_DEPTH; a = up[a], n += 1)
      if (doc.blocks[up[a]].type === 'table')
        return tree.cell[a] === undefined ? undefined : [up[a], tree.body[a]];
    return undefined;
  };
  const text = (k: number) =>
    !tree.hidden[k] && !isVoidBlock(doc.blocks[k]) && !isTextless(doc.blocks[k]);
  // The visually last text block among `ks` (or `start`'s own when none).
  const lastText = (ks: Iterable<number>): Point => {
    let best = -1;
    for (const k of ks)
      if (text(k) && rank[k] >= rank[si] && (best === -1 || rank[k] > rank[best])) best = k;
    return best === -1
      ? start
      : { blockId: doc.blocks[best].id, offset: blockLength(doc.blocks[best]) };
  };
  // A range over ALL of table `t`'s text (from its first text's start, or before,
  // to its last text's end, or past) takes the table whole: never clamped.
  const covered = (t: number): boolean => {
    const f = textDescendant(doc.blocks, tree, t, false);
    const l = textDescendant(doc.blocks, tree, t, true);
    return (
      f !== -1 &&
      (rank[si] < rank[f] || (si === f && start.offset === 0)) &&
      (rank[ei] > rank[l] || (ei === l && end.offset >= blockLength(doc.blocks[l])))
    );
  };
  const cs = cellOf(si);
  const ce = cellOf(ei);
  const range = (from: number, to: number) => Array.from({ length: to - from }, (_, k) => from + k);
  if (
    cs &&
    (!ce || ce[0] !== cs[0] || ce[1] !== cs[1]) &&
    !(covered(cs[0]) && (!ce || ce[0] === cs[0]))
  ) {
    const inCell = range(cs[0] + 1, subtreeEndIn(tree.depth, cs[0])).filter((k) => {
      const c = cellOf(k);
      return c !== undefined && c[0] === cs[0] && c[1] === cs[1];
    });
    end = lastText(inCell);
  } else if (!cs && ce && !covered(ce[0])) {
    const before = range(0, doc.blocks.length).filter(
      (k) => rank[k] >= rank[si] && rank[k] < rank[ce[0]],
    );
    end = lastText(before);
  }
  return { start, end };
}

/** Exclusive end of block `index`'s subtree, read from a `Tree`'s `depth`. */
function subtreeEndIn(depth: number[], index: number): number {
  let end = index + 1;
  while (end < depth.length && depth[end] > depth[index]) end += 1;
  return end;
}

function collapsed(point: Point): Range {
  return collapsedRange(point.blockId, point.offset);
}

function replaceBlock(doc: RichDoc, index: number, block: Block): RichDoc {
  const blocks = doc.blocks.slice();
  blocks[index] = block;
  return { blocks };
}

/** Bounds of the mention run strictly containing `offset`, or null. */
function mentionRunBoundsAt(block: Block, offset: number): { start: number; end: number } | null {
  let pos = 0;
  for (const run of block.inlines ?? []) {
    const s = pos;
    const e = pos + run.text.length;
    pos = e;
    if (offset > s && offset < e && run.marks.some((m) => m.type === 'mention')) {
      return { start: s, end: e };
    }
  }
  return null;
}

/** Snap a range START leftward out of any mention it bisects. */
function snapStartOffset(block: Block, offset: number): number {
  const b = mentionRunBoundsAt(block, offset);
  return b ? b.start : offset;
}

/** Snap a range END rightward out of any mention it bisects. */
function snapEndOffset(block: Block, offset: number): number {
  const b = mentionRunBoundsAt(block, offset);
  return b ? b.end : offset;
}

/**
 * Pure/immutable. Insert `text` at `point`, inheriting the marks of the character
 * immediately before the cursor (see {@link marksForTypedText} for the `mention`
 * and `link` boundary exceptions). Returns `{ doc, selection }` with the caret
 * placed after the inserted text. On a void block the text opens a new paragraph
 * after the void. No-op (returns input unchanged) when `text` is empty or
 * `point.blockId` does not exist in `doc`.
 */
export function insertText(
  doc: RichDoc,
  point: Point,
  text: string,
): { doc: RichDoc; selection: Range } {
  if (text === '') return { doc, selection: collapsed(point) };
  ({ doc, point } = calloutCaret(doc, point));
  const idx = findBlockIndex(doc, point.blockId);
  if (idx === -1) return { doc, selection: collapsed(point) };
  const block = doc.blocks[idx];
  // A void block (e.g. an attachment) holds no editable text — never splice the
  // typed text into it. The caret sits beside it (e.g. after a doc-final image),
  // so the text opens a new paragraph AFTER the void, like insertFragment does.
  // ponytail: a caret BEFORE a void maps to the same {void, 0} point, so it also
  // lands after; distinguishing would need a second void offset in the model.
  // A table with no cells holds no text and has nowhere to put it.
  if (block.type === 'table') return { doc, selection: collapsed(point) };
  if (isVoidBlock(block)) {
    const after = createBlock('paragraph', text, { parent: block.parent, cell: block.cell });
    const blocks = [...doc.blocks.slice(0, idx + 1), after, ...doc.blocks.slice(idx + 1)];
    return { doc: { blocks }, selection: collapsed({ blockId: after.id, offset: text.length }) };
  }
  const inlines = normalizeInlines([
    ...sliceInlines(block.inlines, 0, point.offset),
    { text, marks: marksForTypedText(doc, point) },
    ...sliceInlines(block.inlines, point.offset, blockLength(block)),
  ]);
  return {
    doc: replaceBlock(doc, idx, { ...block, inlines }),
    selection: collapsed({ blockId: block.id, offset: point.offset + text.length }),
  };
}

/**
 * Pure/immutable. Delete the content covered by `range`. If `range` is collapsed
 * (anchor === focus) returns `{ doc, selection }` unchanged — no-op. Cross-block
 * ranges remove every block in between and merge the surviving text of the start
 * and end blocks. Across container boundaries (the two ends have different
 * bodies — effective parent or table cell — or the end is a container) the ends are only trimmed, not
 * merged, and containers that enclose the end block survive (a toggle's
 * covered summary is emptied). Returns `{ doc, selection }` with the caret at
 * the deletion point.
 */
export function deleteRange(doc: RichDoc, range: Range): { doc: RichDoc; selection: Range } {
  const ord = orderedRange(doc, range);
  let start = ord.start;
  let end = ord.end;
  // Collapsed input → no-op (never snap a collapsed caret into a deletion).
  if (start.blockId === end.blockId && start.offset === end.offset) {
    return { doc, selection: collapsed(start) };
  }
  if (findBlockIndex(doc, start.blockId) === -1 || findBlockIndex(doc, end.blockId) === -1)
    return { doc, selection: collapsed(start) };
  // A callout holds no text: an endpoint on one snaps into it (see snapCalloutEnds).
  ({ start, end } = snapCalloutEnds(doc, start, end));
  // Over tables: visual order, never across cells (see tableSafeEnds).
  ({ start, end } = tableSafeEnds(doc, start, end));
  if (start.blockId === end.blockId && start.offset >= end.offset) {
    return { doc, selection: collapsed(start) };
  }
  const si = findBlockIndex(doc, start.blockId);
  const ei = findBlockIndex(doc, end.blockId);
  // Snap endpoints out of any mention run they bisect, so a partial selection (or
  // a one-char backspace/forward-delete at a chip edge) removes the whole chip.
  start = { ...start, offset: snapStartOffset(doc.blocks[si], start.offset) };
  end = { ...end, offset: snapEndOffset(doc.blocks[ei], end.offset) };
  const startBlock = doc.blocks[si];
  const endBlock = doc.blocks[ei];
  const startVoid = isVoidBlock(startBlock);
  const endVoid = isVoidBlock(endBlock);
  const startInlines = startVoid ? [] : sliceInlines(startBlock.inlines, 0, start.offset);
  const endInlines = endVoid
    ? []
    : sliceInlines(endBlock.inlines, end.offset, blockLength(endBlock));
  const selection = collapsed({ blockId: startBlock.id, offset: startVoid ? 0 : start.offset });
  // Merge only within one body: never across containers or table cells.
  const tree = resolveTree(doc.blocks);
  const { body } = tree;
  const merge =
    si === ei || (body[si] === body[ei] && !isContainer(endBlock) && !isTextless(startBlock));
  // "Between" the ends is visual (a table's cells row-major, over-cap content
  // after it): document order alone would reach into unrelated cells.
  // One block: nothing lies between, so skip the (whole-doc) visual ranks.
  const rank =
    si !== ei && doc.blocks.some((b) => b.type === 'table') ? visualRanks(doc.blocks, tree) : null;
  const between = rank
    ? (k: number) => rank[k] > rank[si] && rank[k] < rank[ei]
    : (k: number) => k > si && k < ei;

  if (!merge) {
    // Keep the containers that enclose the end block; everything else between goes.
    const enclosing = new Set(parentChain(doc, endBlock.id));
    const startTrim: Block = startVoid
      ? withBody(createBlock('paragraph', '', { id: startBlock.id }), startBlock)
      : isTextless(startBlock)
        ? startBlock
        : { ...startBlock, inlines: normalizeInlines(startInlines) };
    const blocks: Block[] = [];
    doc.blocks.forEach((b, k) => {
      if (k === si) blocks.push(startTrim);
      else if (k === ei) {
        if (!endVoid) blocks.push({ ...endBlock, inlines: normalizeInlines(endInlines) });
      } else if (!between(k)) blocks.push(b);
      else if (enclosing.has(b.id))
        blocks.push(blockLength(b) > 0 ? { ...b, inlines: [{ text: '', marks: [] }] } : b);
    });
    return { doc: { blocks }, selection };
  }

  // A void block contributes no text to the merge. Crucially, the survivor must be
  // a TEXT block — never `{...void, inlines: text}` (a model-illegal "attachment
  // with text" that also drops the text from render/serialize). When the start is
  // void, base the survivor on the end block (if it's text) else a fresh paragraph,
  // but keep the start block's id so the caret target stays valid.
  const inlines = normalizeInlines([...startInlines, ...endInlines]);
  let survivor: Block;
  if (!startVoid) {
    survivor = { ...startBlock, inlines };
  } else if (!endVoid) {
    survivor = { ...endBlock, id: startBlock.id, inlines };
  } else {
    survivor = withBody(
      { ...createBlock('paragraph', '', { id: startBlock.id }), inlines },
      startBlock,
    );
  }
  const blocks: Block[] = [];
  doc.blocks.forEach((b, k) => {
    if (k === si) blocks.push(survivor);
    else if (k !== ei && !between(k)) blocks.push(b);
  });
  return { doc: { blocks }, selection };
}

/**
 * Pure/immutable. Split the block at `point` into two blocks of the same type,
 * `parent` and `cell`, placing the caret at offset 0 of the new (right) block. Splitting
 * a `toggle` summary makes the right half a paragraph at the start of the
 * toggle's body; at the start of a non-empty summary an empty paragraph opens
 * ABOVE the toggle instead (the caret stays put). On a void block it inserts an
 * empty paragraph (same `parent`) after the void instead; a point on a callout
 * acts in its first line (see `calloutCaret`). Returns `{ doc, selection }`.
 * No-op (returns input) when `point.blockId` is not found.
 */
export function splitBlock(doc: RichDoc, point: Point): { doc: RichDoc; selection: Range } {
  ({ doc, point } = calloutCaret(doc, point));
  const idx = findBlockIndex(doc, point.blockId);
  if (idx === -1) return { doc, selection: collapsed(point) };
  const block = doc.blocks[idx];
  if (block.type === 'table') return { doc, selection: collapsed(point) }; // no cells to act in
  if (isVoidBlock(block)) {
    // Can't split a void — Enter beside it opens an empty paragraph after it.
    const after = createBlock('paragraph', '', { parent: block.parent, cell: block.cell });
    const blocks = [...doc.blocks.slice(0, idx + 1), after, ...doc.blocks.slice(idx + 1)];
    return { doc: { blocks }, selection: collapsed({ blockId: after.id, offset: 0 }) };
  }
  if (block.type === 'toggle' && point.offset === 0 && blockLength(block) > 0) {
    // Enter at a summary's start opens a line above the toggle, not a body line.
    const above = withBody(createBlock('paragraph'), bodyOf(resolveTree(doc.blocks), idx));
    const blocks = [...doc.blocks.slice(0, idx), above, ...doc.blocks.slice(idx)];
    return { doc: { blocks }, selection: collapsed({ blockId: block.id, offset: 0 }) };
  }
  const left: Block = {
    ...block,
    inlines: normalizeInlines(sliceInlines(block.inlines, 0, point.offset)),
  };
  const rightInlines = normalizeInlines(
    sliceInlines(block.inlines, point.offset, blockLength(block)),
  );
  const right = rightHalf(block, rightInlines);
  const blocks = doc.blocks.slice();
  blocks.splice(idx, 1, left, right);
  return { doc: { blocks }, selection: collapsed({ blockId: right.id, offset: 0 }) };
}

/**
 * Pure/immutable. Merge the block identified by `blockId` into the preceding
 * sibling (same body: effective parent and table cell; blocks of other cells in
 * between are skipped), appending its inlines. Returns `{ doc,
 * selection }` with the caret at the join point. Container-aware cases return
 * the SAME doc ref (nothing merged):
 * - the block is a table → caret at offset 0 of its visually first text block
 *   (first cell row-major), or put when it holds none;
 * - first block in the doc, first child of a container or of a table cell, or
 *   the block is itself a container → caret stays at offset 0 of `blockId` (the editor decides
 *   whether to unwrap / exit);
 * - the preceding sibling is a container → the block is never merged into it;
 *   the caret moves to the end of the container's visually last text
 *   descendant (a toggle summary counts; a table's cells read row-major; an
 *   all-void / empty callout leaves the caret put).
 */
export function mergeBlockBackward(
  doc: RichDoc,
  blockId: string,
): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  const stay = { doc, selection: collapsed({ blockId, offset: 0 }) };
  if (idx === -1) return stay;
  const cur = doc.blocks[idx];
  const tree = resolveTree(doc.blocks);
  if (cur.type === 'table') {
    // Merging into a table (Delete before it): caret to its visually first text.
    const f = textDescendant(doc.blocks, tree, idx, false);
    return f === -1
      ? stay
      : { doc, selection: collapsed({ blockId: doc.blocks[f].id, offset: 0 }) };
  }
  if (idx === 0) return stay;
  // The previous block of the same body (container body or table cell); blocks
  // of other cells in between are skipped.
  const j = isContainer(cur) ? -1 : prevInBody(doc.blocks, tree, idx);
  if (j === -1) return stay;
  if (isContainer(doc.blocks[j])) {
    // The preceding sibling is a container: caret to its visually last text
    // descendant (a toggle's summary is its last resort; a table's last cell
    // row-major, else the nearest earlier cell with text).
    const t = textDescendant(doc.blocks, tree, j, true);
    return t === -1 ? stay : textEnd(doc, doc.blocks[t]);
  }
  const prev = doc.blocks[j];
  if (isVoidBlock(prev)) {
    const blocks = doc.blocks.slice();
    blocks.splice(j, 1); // drop the preceding void
    return { doc: { blocks }, selection: collapsed({ blockId: cur.id, offset: 0 }) };
  }
  if (isVoidBlock(cur)) {
    const blocks = doc.blocks.slice();
    blocks.splice(idx, 1); // drop the void; caret to end of prev
    return {
      doc: { blocks },
      selection: collapsed({ blockId: prev.id, offset: blockLength(prev) }),
    };
  }
  const joinOffset = blockLength(prev);
  const inlines = normalizeInlines([...prev.inlines, ...cur.inlines]);
  const blocks = doc.blocks.slice();
  blocks[j] = { ...prev, inlines };
  blocks.splice(idx, 1);
  return { doc: { blocks }, selection: collapsed({ blockId: prev.id, offset: joinOffset }) };
}

function textEnd(doc: RichDoc, block: Block): { doc: RichDoc; selection: Range } {
  return { doc, selection: collapsed({ blockId: block.id, offset: blockLength(block) }) };
}

function transformMarksOverRange(
  doc: RichDoc,
  range: Range,
  fn: (marks: Mark[]) => Mark[],
): { doc: RichDoc; selection: Range } {
  const { start, end } = orderedRange(doc, range);
  const si = findBlockIndex(doc, start.blockId);
  const ei = findBlockIndex(doc, end.blockId);
  if (si === -1 || ei === -1) return { doc, selection: range };
  const blocks = doc.blocks.slice();
  for (let i = si; i <= ei; i += 1) {
    const block = blocks[i];
    const from = i === si ? start.offset : 0;
    const to = i === ei ? end.offset : blockLength(block);
    if (to <= from) continue;
    blocks[i] = { ...block, inlines: mapMarksOverRange(block.inlines, from, to, fn) };
  }
  return { doc: { blocks }, selection: range };
}

/**
 * Pure/immutable. Apply `mark` to every character in `range`, splitting inline
 * runs at the boundaries as needed. Returns `{ doc, selection }` with the
 * original range preserved.
 */
export function applyMark(
  doc: RichDoc,
  range: Range,
  mark: Mark,
): { doc: RichDoc; selection: Range } {
  return transformMarksOverRange(doc, range, (m) => withMark(m, mark));
}

/**
 * Pure/immutable. Remove the mark of `type` from every character in `range`.
 * Returns `{ doc, selection }` with the original range preserved.
 */
export function removeMark(
  doc: RichDoc,
  range: Range,
  type: MarkType,
): { doc: RichDoc; selection: Range } {
  return transformMarksOverRange(doc, range, (m) => withoutMark(m, type));
}

/** True iff every character in the (non-empty) range carries `type`. */
function rangeHasMarkEverywhere(doc: RichDoc, range: Range, type: MarkType): boolean {
  const { start, end } = orderedRange(doc, range);
  if (start.blockId === end.blockId && start.offset === end.offset) return false;
  const si = findBlockIndex(doc, start.blockId);
  const ei = findBlockIndex(doc, end.blockId);
  if (si === -1 || ei === -1) return false;
  for (let i = si; i <= ei; i += 1) {
    const block = doc.blocks[i];
    const from = i === si ? start.offset : 0;
    const to = i === ei ? end.offset : blockLength(block);
    if (to <= from) continue;
    let pos = 0;
    for (const run of block.inlines) {
      const rs = pos;
      const re = pos + run.text.length;
      pos = re;
      const f = Math.max(from, rs);
      const t = Math.min(to, re);
      if (t > f && !hasMark(run.marks, type)) return false;
    }
  }
  return true;
}

/**
 * Pure/immutable. If every character in `range` already carries `mark.type`,
 * removes it (via `removeMark`); otherwise applies it (via `applyMark`). Returns
 * `{ doc, selection }` with the original range preserved.
 */
export function toggleMark(
  doc: RichDoc,
  range: Range,
  mark: Mark,
): { doc: RichDoc; selection: Range } {
  return rangeHasMarkEverywhere(doc, range, mark.type)
    ? removeMark(doc, range, mark.type)
    : applyMark(doc, range, mark);
}

/**
 * Pure/immutable. Set (or clear) the single color mark of `type`
 * (`'textColor'` | `'bgColor'`) over `range`. The run carries at most one color
 * mark of each type: a non-null `key` REPLACES any existing one (clear-then-apply);
 * a `null` key CLEARS it. `key` is a palette key (e.g. `'red'`), resolved to a
 * token at render/serialize time — see `colorMarks.ts`. Returns the new `RichDoc`.
 *
 * Note: returns a bare `RichDoc` (not `{ doc, selection }` like the lower-level
 * `applyMark`/`removeMark`) because a color change never moves the caret — callers
 * keep their existing selection.
 */
export function setColorMark(
  doc: RichDoc,
  range: Range,
  type: 'textColor' | 'bgColor',
  key: string | null,
): RichDoc {
  const cleared = removeMark(doc, range, type).doc;
  return key ? applyMark(cleared, range, { type, color: key }).doc : cleared;
}

/**
 * Pure/immutable. Patch the `type`, `level`, `depth`, `checked` and/or `language`
 * of the block identified by `blockId`. Cleans up fields the resulting type
 * doesn't use: `level` unless a heading, `depth` unless a list item, `checked`
 * unless a `checklist_item`, `language` unless a `code_block`, `tone`/`icon`
 * unless a `callout`, `defaultOpen` unless a `toggle`. Returns `{ doc, selection }`
 * with the caret at offset 0 of the block. No-op (returns input) when `blockId` is not found, or
 * when the target is a void block (an attachment can't become a heading/list —
 * converting it would strip the figure rendering and silently lose the file),
 * and when the type would change to or from a container (`callout` / `toggle`):
 * a container's body is the following blocks, so retyping one would orphan its
 * children, so the doc comes back unchanged. Containers are created and
 * removed through the editor's wrap / unwrap actions (toolbar, block menu,
 * slash menu), never by retyping a block.
 */
export function setBlockType(
  doc: RichDoc,
  blockId: string,
  patch: Partial<Pick<Block, 'type' | 'level' | 'depth' | 'checked' | 'language'>>,
): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed({ blockId, offset: 0 }) };
  if (isVoidBlock(doc.blocks[idx])) return { doc, selection: collapsed({ blockId, offset: 0 }) };
  const cur = doc.blocks[idx];
  if (
    patch.type !== undefined &&
    patch.type !== cur.type &&
    (isContainer(cur) || isContainer({ type: patch.type }))
  )
    return { doc, selection: collapsed({ blockId, offset: 0 }) };
  const next: Block = { ...doc.blocks[idx], ...patch };
  if (next.type !== 'heading') delete next.level;
  if (!isListItem(next)) delete next.depth;
  if (next.type !== 'checklist_item') delete next.checked;
  if (next.type !== 'code_block') delete next.language;
  if (next.type !== 'callout') {
    delete next.tone;
    delete next.icon;
  }
  if (next.type !== 'toggle') delete next.defaultOpen;
  return { doc: replaceBlock(doc, idx, next), selection: collapsed({ blockId, offset: 0 }) };
}

/**
 * Pure/immutable. Insert a multi-block `fragment` at `range`, replacing any
 * selection, with the conventional paste merge: the fragment's first block
 * continues the current line and its last block rejoins the trailing text.
 * Returns `{ doc, selection }` with the caret at the join. An empty fragment is
 * a no-op (returns the input doc + a collapsed caret).
 *
 * Containers: inserted blocks get fresh ids, and fragment-internal `parent`
 * refs are remapped to them; the fragment's top-level blocks take the caret
 * block's `parent` and `cell` (inside a toggle summary: the toggle's body).
 * Pasted into a table cell, the fragment's tables are flattened (a table never
 * sits in a cell). A container is
 * never merged with the caret block's text — like a void, it splits at the caret.
 */
export function insertFragment(
  doc: RichDoc,
  range: Range,
  fragment: RichDoc,
): { doc: RichDoc; selection: Range; ids: ReadonlyMap<string, string> } {
  const none = new Map<string, string>();
  const fragEmpty =
    fragment.blocks.length === 0 ||
    (fragment.blocks.length === 1 &&
      !isVoidBlock(fragment.blocks[0]) &&
      blockLength(fragment.blocks[0]) === 0);

  const cleared = isCollapsed(range) ? { doc, selection: range } : deleteRange(doc, range);
  if (fragEmpty)
    return { doc: cleared.doc, selection: collapsed(cleared.selection.anchor), ids: none };
  const { doc: baseDoc, point: caret } = calloutCaret(cleared.doc, cleared.selection.anchor);
  const base = { doc: baseDoc };

  const idx = findBlockIndex(base.doc, caret.blockId);
  if (idx === -1) return { doc: base.doc, selection: collapsed(caret), ids: none };
  const B = base.doc.blocks[idx];
  // A table never lands in a table cell: inside one, the fragment's tables are
  // flattened (their cells' content, row-major).
  const inCell = outermostTable(base.doc.blocks, idx) !== -1;
  // Containers that would nest past the cap are flattened into the deepest one that fits.
  const frag = capContainerDepth(
    inCell ? liftTables(fragment) : fragment,
    resolveTree(base.doc.blocks).depth[idx] + (B.type === 'toggle' ? 1 : 0),
  ).blocks;
  // Fresh ids for every fragment block, with `parent` remapped: internal refs →
  // the new ids, top-level blocks → the target's body (parent and cell). A
  // fragment-internal `cell` survives only under a table of the fragment.
  const target = B.type === 'toggle' ? { parent: B.id } : { parent: B.parent, cell: B.cell };
  const fragTree = resolveTree(frag);
  const fragParent = fragTree.parent;
  const newIds = new Map(frag.map((b) => [b.id, nextId()]));
  const adopt = (b: Block, i: number): Block => {
    const p = fragParent[i];
    return withBody(
      { ...b, id: newIds.get(b.id)! },
      p === undefined ? target : { parent: newIds.get(p), cell: fragTree.bodyCell[i] },
    );
  };
  // Caret resting on a void block (e.g. paste while the caret sits on an
  // attachment): never merge the fragment's text INTO the void — splice the
  // fragment's blocks (fresh ids) immediately after it, caret at the last block.
  if (isVoidBlock(B)) {
    const inserted = frag.map(adopt);
    const blocks = base.doc.blocks.slice();
    blocks.splice(idx + 1, 0, ...inserted);
    const lastInserted = inserted[inserted.length - 1];
    return {
      doc: { blocks },
      selection: collapsed({ blockId: lastInserted.id, offset: blockLength(lastInserted) }),
      ids: newIds,
    };
  }
  const left = sliceInlines(B.inlines, 0, caret.offset);
  const right = sliceInlines(B.inlines, caret.offset, blockLength(B));

  const first = frag[0];
  const last = frag[frag.length - 1];
  // Text is never merged into a void or a container: a leading one splits at the caret, a
  // trailing void leaves the text after the caret as its own block after it. A last block
  // inside a fragment container counts too: the rest of the line stays at the caret's level.
  const firstVoid = isVoidBlock(first) || isContainer(first);
  const lastVoid =
    isVoidBlock(last) || isContainer(last) || fragParent[frag.length - 1] !== undefined;
  if (frag.length === 1 && !firstVoid) {
    const merged = normalizeInlines([...left, ...first.inlines, ...right]);
    const offset = caret.offset + runsLength(first.inlines);
    return {
      doc: replaceBlock(base.doc, idx, { ...B, inlines: merged }),
      selection: collapsed({ blockId: B.id, offset }),
      ids: new Map([[first.id, B.id]]),
    };
  }
  // Where each fragment block landed: a leading text block merges into the caret block.
  const ids = new Map(newIds);
  if (!firstVoid) ids.set(first.id, B.id);

  const from = firstVoid ? 0 : 1;
  const middle = frag.slice(from, lastVoid ? frag.length : -1).map((b, k) => adopt(b, from + k));
  const bleft: Block = {
    ...B,
    inlines: normalizeInlines(firstVoid ? left : [...left, ...first.inlines]),
  };
  // A text block ending inside a fragment container, with no rest of the line:
  // no empty block after it — the caret ends the pasted text.
  if (
    lastVoid &&
    runsLength(right) === 0 &&
    !isVoidBlock(last) &&
    !isContainer(last) &&
    middle.length > 0
  ) {
    const blocks = base.doc.blocks.slice();
    blocks.splice(idx, 1, bleft, ...middle);
    const end = middle[middle.length - 1];
    return {
      doc: { blocks },
      selection: collapsed({ blockId: end.id, offset: blockLength(end) }),
      ids,
    };
  }
  const bright: Block = lastVoid
    ? rightHalf(B, normalizeInlines(right))
    : { ...adopt(last, frag.length - 1), inlines: normalizeInlines([...last.inlines, ...right]) };
  const blocks = base.doc.blocks.slice();
  blocks.splice(idx, 1, bleft, ...middle, bright);
  return {
    doc: { blocks },
    selection: collapsed({ blockId: bright.id, offset: lastVoid ? 0 : runsLength(last.inlines) }),
    ids,
  };
}

/**
 * Pure/immutable. Replace the block-relative span `[range.from, range.to)` with a
 * mention chip run (`text: trigger + mention.label`, mark `{type:'mention', id,
 * label}`) followed by a single trailing space. Returns `{ doc, selection }` with
 * the caret after the trailing space. No-op (collapsed caret at `range.from`) when
 * `blockId` is not found.
 */
export function insertMention(
  doc: RichDoc,
  blockId: string,
  range: { from: number; to: number },
  trigger: string,
  mention: { id: string; label: string },
): { doc: RichDoc; selection: Range } {
  const idx = findBlockIndex(doc, blockId);
  if (idx === -1) return { doc, selection: collapsed({ blockId, offset: range.from }) };
  // Defense-in-depth: a void block holds no text to replace (no UI path forms a
  // mention inside one, but keep the engine uniformly void-safe).
  if (isVoidBlock(doc.blocks[idx]) || isTextless(doc.blocks[idx]))
    return { doc, selection: collapsed({ blockId, offset: range.from }) };
  // Defensive clamp: tolerate an inverted range (from > to). No-op for valid input.
  const from = Math.min(range.from, range.to);
  const to = Math.max(range.from, range.to);
  const block = doc.blocks[idx];
  const chipText = `${trigger}${mention.label}`;
  const inlines = normalizeInlines([
    ...sliceInlines(block.inlines, 0, from),
    { text: chipText, marks: [{ type: 'mention', id: mention.id, label: mention.label }] },
    { text: ' ', marks: [] },
    ...sliceInlines(block.inlines, to, blockLength(block)),
  ]);
  const offset = from + chipText.length + 1;
  return {
    doc: replaceBlock(doc, idx, { ...block, inlines }),
    selection: collapsed({ blockId, offset }),
  };
}
