// commands.ts — pure active-state derivation + command runners for the toolbar.
// Every runner composes the existing engine transforms; no new model logic.
import type {
  RichDoc,
  Block,
  CalloutTone,
  Inline,
  Mark,
  MarkType,
  BlockType,
  Point,
  Range,
} from '../RichText/engine/model';
import { createBlock } from '../RichText/engine/model';
import {
  toggleMark,
  setBlockType,
  applyMark,
  removeMark,
  deleteRange,
  insertText,
  snapCalloutEnds,
  tableSafeEnds,
} from '../RichText/engine/transforms';
import { insertVoidBlock, isVoidBlock } from '../RichText/engine/attachment';
import {
  createLinkCard,
  linkOnlyHref,
  linkParagraph,
  type LinkPreviewData,
} from '../RichText/engine/linkCard';
import { createEmbed, findProvider, type EmbedProvider } from '../RichText/engine/embed';
import {
  orderedRange,
  findBlockIndex,
  blockLength,
  isCollapsed,
  marksBeforeCaret,
  collapsedRange,
} from '../RichText/engine/position';
import { hasMark } from '../RichText/engine/marks';
import { normalizeInlines, runsText, sliceInlines } from '../RichText/engine/inlines';
import { isListItem } from '../RichText/engine/listDepths';
import { blockUnitRange, moveBlockUnit } from '../RichText/engine/blockUnit';
import {
  MAX_CONTAINER_DEPTH,
  bodyOf,
  calloutCaret,
  calloutIcon,
  childRange,
  firstInBody,
  isContainer,
  overflowUnits,
  isTextless,
  parentIndexes,
  resolveTree,
  subtreeEnd,
  textDescendant,
  unwrapContainer,
  visualRanks,
  withBody,
} from '../RichText/engine/containers';

/** The `{ doc, selection }` pair returned by every command runner. */
export type CommandResult = { doc: RichDoc; selection: Range };

const MARK_TYPES: MarkType[] = ['bold', 'italic', 'underline', 'strike', 'code', 'link'];

// Value-carrying color marks. Kept SEPARATE from MARK_TYPES (which drives the
// toolbar pressed-state path, where color must not appear) but flushed alongside
// them in applyExactMarks so a pending color survives the next keystroke.
const COLOR_FLUSH: MarkType[] = ['textColor', 'bgColor'];

function blocksInRange(doc: RichDoc, range: Range): { si: number; ei: number } {
  const { start, end } = orderedRange(doc, range);
  return { si: findBlockIndex(doc, start.blockId), ei: findBlockIndex(doc, end.blockId) };
}

/** Mark types of the character immediately before the caret (none at a block start). */
function marksAtCaret(doc: RichDoc, caret: Point): MarkType[] {
  return marksBeforeCaret(doc, caret).map((m) => m.type);
}

/**
 * Derives the set of mark types active across the selection (for toolbar pressed
 * state). Returns the intersection — only marks present on every character in
 * the range are considered "active."
 *
 * When the range is collapsed the function returns the marks of the character
 * immediately before the caret (what the next typed character would inherit).
 * When `pending` marks are supplied they override the caret-based look-up —
 * the user has toggled a mark at a collapsed caret before typing.
 *
 * @example
 * const marks = activeMarks(doc, range, null); // ['bold'] when all chars are bold
 * const marks = activeMarks(doc, range, [{ type: 'bold' }]); // pending override
 */
export function activeMarks(doc: RichDoc, range: Range, pending: Mark[] | null): MarkType[] {
  if (isCollapsed(range)) {
    return pending ? pending.map((m) => m.type) : marksAtCaret(doc, range.anchor);
  }
  const { start, end } = orderedRange(doc, range);
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return [];
  const out: MarkType[] = [];
  for (const type of MARK_TYPES) {
    let any = false;
    let all = true;
    for (let i = si; i <= ei && all; i += 1) {
      const block = doc.blocks[i];
      const from = i === si ? start.offset : 0;
      const to = i === ei ? end.offset : blockLength(block);
      // Skip a zero-length slice — incl. a void `attachment` (no `inlines`), which
      // would otherwise crash iterating undefined. Mirrors the transforms guard.
      if (to <= from) continue;
      let pos = 0;
      // `?? []` so the iteration is safe even if a caller hands a void block a
      // non-zero end offset (the `to <= from` skip already covers the editor path).
      for (const run of block.inlines ?? []) {
        const rs = pos;
        const re = pos + run.text.length;
        pos = re;
        const f = Math.max(from, rs);
        const t = Math.min(to, re);
        if (t > f) {
          any = true;
          if (!hasMark(run.marks, type)) {
            all = false;
            break;
          }
        }
      }
    }
    if (any && all) out.push(type);
  }
  return out;
}

/** The single color KEY active per color type across a selection. */
export interface ActiveColors {
  /** Palette key (e.g. `'red'`) shared by every char's `textColor`, else absent. */
  textColor?: string;
  /** Palette key shared by every char's `bgColor`, else absent. */
  bgColor?: string;
}

const COLOR_TYPES = ['textColor', 'bgColor'] as const;

/** The color KEY of `type` carried by `marks`, if any. */
function colorOf(marks: Mark[], type: 'textColor' | 'bgColor'): string | undefined {
  const m = marks.find((x) => x.type === type);
  return m && 'color' in m ? m.color : undefined;
}

/**
 * Derives the single color key active per color type across the selection (drives
 * the active badge ring in the color menu). For each of `textColor` / `bgColor`,
 * returns the key only when EVERY character in the range carries that type with
 * the SAME key — a mixed or partial color is omitted (so the menu shows "none
 * active").
 *
 * When the range is collapsed the function reads the marks of the character
 * immediately before the caret. When `pending` marks are supplied they override
 * the caret look-up — the user has staged a color at a collapsed caret before
 * typing. Mirrors {@link activeMarks}, but tracks the color value rather than
 * just mark presence.
 *
 * @example
 * activeColors(doc, range, null); // { textColor: 'red' } when all chars are red
 * activeColors(doc, range, [{ type: 'bgColor', color: 'blue' }]); // pending override
 */
export function activeColors(doc: RichDoc, range: Range, pending: Mark[] | null): ActiveColors {
  if (isCollapsed(range)) {
    const marks = pending ?? marksBeforeCaret(doc, range.anchor);
    const out: ActiveColors = {};
    for (const type of COLOR_TYPES) {
      const c = colorOf(marks, type);
      if (c !== undefined) out[type] = c;
    }
    return out;
  }
  const { start, end } = orderedRange(doc, range);
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return {};
  const out: ActiveColors = {};
  for (const type of COLOR_TYPES) {
    let any = false;
    let all = true;
    let color: string | undefined;
    for (let i = si; i <= ei && all; i += 1) {
      const block = doc.blocks[i];
      const from = i === si ? start.offset : 0;
      const to = i === ei ? end.offset : blockLength(block);
      // Skip a zero-length slice — incl. a void `attachment` (no `inlines`), which
      // would otherwise crash iterating undefined. Mirrors the transforms guard.
      if (to <= from) continue;
      let pos = 0;
      // `?? []` so the iteration is safe even if a caller hands a void block a
      // non-zero end offset (the `to <= from` skip already covers the editor path).
      for (const run of block.inlines ?? []) {
        const rs = pos;
        const re = pos + run.text.length;
        pos = re;
        const f = Math.max(from, rs);
        const t = Math.min(to, re);
        if (t > f) {
          any = true;
          const c = colorOf(run.marks, type);
          if (c === undefined || (color !== undefined && c !== color)) {
            all = false;
            break;
          }
          color = c;
        }
      }
    }
    if (any && all && color !== undefined) out[type] = color;
  }
  return out;
}

/**
 * Returns the block type (and heading level) shared by all blocks in the
 * selection, or `null` when the selection spans blocks of different types.
 *
 * @example
 * currentBlock(doc, range); // { type: 'heading', level: 2 }
 * currentBlock(doc, mixedRange); // null
 */
export function currentBlock(
  doc: RichDoc,
  range: Range,
): { type: BlockType; level?: 1 | 2 | 3 } | null {
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return null;
  const first = doc.blocks[si];
  for (let i = si; i <= ei; i += 1) {
    if (doc.blocks[i].type !== first.type || doc.blocks[i].level !== first.level) return null;
  }
  return first.level !== undefined
    ? { type: first.type, level: first.level }
    : { type: first.type };
}

/**
 * Marks inline code excludes: applying `code` strips them from the range, and
 * toggling them is a no-op where the selection is entirely code. Links may wrap
 * code. Only user actions enforce this — stored documents are never normalised.
 */
export const CODE_EXCLUDED_MARKS: readonly MarkType[] = [
  'bold',
  'italic',
  'underline',
  'strike',
  'textColor',
  'bgColor',
];

/**
 * Toggle `mark` on/off over `range` using the engine's `toggleMark` transform.
 * Applying `code` also strips {@link CODE_EXCLUDED_MARKS} from the range.
 *
 * @example
 * const { doc, selection } = runToggleMark(doc, range, { type: 'bold' });
 */
export function runToggleMark(doc: RichDoc, range: Range, mark: Mark): CommandResult {
  const r = toggleMark(doc, range, mark);
  if (
    mark.type !== 'code' ||
    isCollapsed(range) ||
    !activeMarks(r.doc, range, null).includes('code')
  )
    return r;
  let d = r.doc;
  for (const type of CODE_EXCLUDED_MARKS) d = removeMark(d, range, type).doc;
  return { doc: d, selection: range };
}

/**
 * Set (or clear, with `undefined`) a code block's `language`. Same-ref no-op when
 * the block isn't a `code_block` or already has that language.
 *
 * @example
 * const next = runSetCodeLanguage(doc, 'code-1', 'python');
 */
export function runSetCodeLanguage(
  doc: RichDoc,
  blockId: string,
  language: string | undefined,
): RichDoc {
  const b = doc.blocks.find((x) => x.id === blockId);
  const lang = language || undefined;
  if (!b || b.type !== 'code_block' || b.language === lang) return doc;
  // Rebuilt without the key so "plain" stores no `language: undefined`.
  const { language: _old, ...rest } = b;
  const next: Block = lang ? { ...rest, language: lang } : rest;
  return { blocks: doc.blocks.map((x) => (x === b ? next : x)) };
}

/**
 * Indent (`'in'`: two spaces before each line) or outdent (`'out'`: up to two
 * leading spaces per line) every code-block line the selection touches. A
 * collapsed caret touches its own line. Non-code blocks are skipped; the
 * selection is shifted with the text. Same-ref doc when nothing changes.
 *
 * @example
 * const { doc, selection } = runCodeIndent(doc, range, 'out');
 */
export function runCodeIndent(doc: RichDoc, range: Range, dir: 'in' | 'out'): CommandResult {
  const { start, end } = orderedRange(doc, range);
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return { doc, selection: range };
  let d = doc;
  const shift = { anchor: range.anchor.offset, focus: range.focus.offset };
  for (let i = si; i <= ei; i += 1) {
    const block = doc.blocks[i];
    if (block.type !== 'code_block') continue;
    const text = block.inlines.map((r) => r.text).join('');
    const from = i === si ? start.offset : 0;
    let to = i === ei ? end.offset : text.length;
    // A selection ending at a line start doesn't touch that line.
    if (to > from && text[to - 1] === '\n') to -= 1;
    const starts = [0];
    for (let k = 0; k < text.length; k += 1) if (text[k] === '\n') starts.push(k + 1);
    const lines = starts.filter((s, k) => s <= to && (starts[k + 1] ?? Infinity) > from);
    // Last line first, so earlier offsets stay valid while editing.
    for (const ls of [...lines].reverse()) {
      const n = dir === 'in' ? 2 : (/^ {0,2}/.exec(text.slice(ls))?.[0].length ?? 0);
      if (n === 0) continue;
      const p = { blockId: block.id, offset: ls };
      d =
        dir === 'in'
          ? insertText(d, p, '  ').doc
          : deleteRange(d, { anchor: p, focus: { blockId: block.id, offset: ls + n } }).doc;
      for (const k of ['anchor', 'focus'] as const) {
        if (range[k].blockId !== block.id) continue;
        const o = range[k].offset;
        if (dir === 'in') {
          if (o >= ls) shift[k] += 2;
        } else if (o >= ls + n) shift[k] -= n;
        else if (o > ls) shift[k] -= o - ls;
      }
    }
  }
  if (d === doc) return { doc, selection: range };
  return {
    doc: d,
    selection: {
      anchor: { ...range.anchor, offset: shift.anchor },
      focus: { ...range.focus, offset: shift.focus },
    },
  };
}

/**
 * Apply `patch` (type / level / depth) to every block spanned by `range`,
 * preserving the original selection. Used by the block-type dropdown and
 * `runToggleList` / `runIndent`.
 *
 * @example
 * const { doc } = runSetBlock(doc, range, { type: 'heading', level: 2 });
 */
export function runSetBlock(
  doc: RichDoc,
  range: Range,
  patch: Partial<Pick<Block, 'type' | 'level' | 'depth'>>,
): CommandResult {
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return { doc, selection: range };
  let d = doc;
  for (let i = si; i <= ei; i += 1) {
    d = setBlockType(d, d.blocks[i].id, patch).doc;
  }
  return { doc: d, selection: range };
}

/**
 * Toggle a list type on/off for the selection. If every block in the range is
 * already `listType`, converts them all to `paragraph`; otherwise converts them
 * all to `listType` at depth 0.
 *
 * @example
 * const { doc } = runToggleList(doc, range, 'bullet_item');
 */
export function runToggleList(
  doc: RichDoc,
  range: Range,
  listType: 'bullet_item' | 'ordered_item' | 'checklist_item',
): CommandResult {
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return { doc, selection: range };
  let allList = true;
  for (let i = si; i <= ei; i += 1) {
    if (doc.blocks[i].type !== listType) {
      allList = false;
      break;
    }
  }
  return runSetBlock(doc, range, allList ? { type: 'paragraph' } : { type: listType, depth: 0 });
}

/**
 * Flip `checked` on a checklist item. Any other (or missing) block returns the
 * same doc reference (no-op).
 *
 * @example
 * const next = runToggleCheck(doc, 'item-1');
 */
export function runToggleCheck(doc: RichDoc, blockId: string): RichDoc {
  const b = doc.blocks.find((x) => x.id === blockId);
  if (!b || b.type !== 'checklist_item') return doc;
  return setBlockType(doc, blockId, { checked: b.checked !== true }).doc;
}

/**
 * Indent (`dir: 'in'`) or outdent (`dir: 'out'`) every list item in the
 * selection by one level. Depth is clamped to a minimum of 0. Non-list blocks
 * are skipped silently.
 *
 * @example
 * const { doc } = runIndent(doc, range, 'in');  // increases nesting
 * const { doc } = runIndent(doc, range, 'out'); // decreases nesting (floor 0)
 */
export function runIndent(doc: RichDoc, range: Range, dir: 'in' | 'out'): CommandResult {
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return { doc, selection: range };
  let d = doc;
  for (let i = si; i <= ei; i += 1) {
    const b = d.blocks[i];
    if (!isListItem(b)) continue;
    const depth = Math.max(0, (b.depth ?? 0) + (dir === 'in' ? 1 : -1));
    d = setBlockType(d, b.id, { depth }).doc;
  }
  return { doc: d, selection: range };
}

/**
 * Force the marks of every character in `range` to exactly `marks`, used when
 * flushing pending marks on the next typed character. Each known mark type —
 * including the value-carrying `textColor`/`bgColor` — is applied if present in
 * `marks`, or removed if absent.
 *
 * @example
 * const newDoc = applyExactMarks(doc, span, [{ type: 'bold' }]);
 * // Pending color survives the next keystroke:
 * const colored = applyExactMarks(doc, span, [{ type: 'textColor', color: 'red' }]);
 */
export function applyExactMarks(doc: RichDoc, range: Range, marks: Mark[]): RichDoc {
  let d = doc;
  for (const type of [...MARK_TYPES, ...COLOR_FLUSH]) {
    const mark = marks.find((m) => m.type === type);
    d = mark ? applyMark(d, range, mark).doc : removeMark(d, range, type).doc;
  }
  return d;
}

/**
 * Insert a divider at the selection (a non-collapsed range is deleted first) and
 * put the caret in the block after it. At a text block's start — incl. an empty
 * paragraph, which it thereby replaces — the divider goes BEFORE the block, so no
 * empty block is left above it; at a block's end the trailing block is a fresh
 * paragraph; otherwise the block splits around it (the `insertAttachmentBlock`
 * shape). The new blocks take the caret block's container and table cell; in a toggle summary
 * (at its start or end) they open the toggle's body, and a caret on a callout
 * acts in its first line. Same-ref no-op if the caret's block isn't found.
 */
export function runInsertDivider(doc: RichDoc, range: Range): CommandResult {
  const cleared = isCollapsed(range) ? { doc, selection: range } : deleteRange(doc, range);
  const { doc: d, point } = calloutCaret(cleared.doc, cleared.selection.anchor);
  const idx = findBlockIndex(d, point.blockId);
  if (idx === -1) return { doc, selection: range };
  const block = d.blocks[idx];
  // New blocks sit in the caret block's body (container + table cell); in a toggle summary, its body.
  const level = block.type === 'toggle' ? { parent: block.id } : bodyOf(resolveTree(d.blocks), idx);
  const divider = withBody(createBlock('divider'), level);
  const at = (i: number, ...ins: Block[]) => [
    ...d.blocks.slice(0, i),
    ...ins,
    ...d.blocks.slice(i),
  ];
  const len = blockLength(block);
  if (!isVoidBlock(block) && block.type !== 'toggle' && point.offset === 0) {
    return { doc: { blocks: at(idx, divider) }, selection: collapsedRange(block.id) };
  }
  if (
    !isVoidBlock(block) &&
    (point.offset >= len || (block.type === 'toggle' && point.offset === 0))
  ) {
    const next = withBody(createBlock('paragraph'), level);
    return { doc: { blocks: at(idx + 1, divider, next) }, selection: collapsedRange(next.id) };
  }
  return insertVoidBlock(d, point, divider) ?? { doc, selection: range };
}

// ── Containers (callout / toggle) ────────────────────────────────────────────

/** A text block holding no text (not a void, not a container). */
function isEmptyText(b: Block | undefined): boolean {
  return !!b && !isVoidBlock(b) && !isContainer(b) && blockLength(b) === 0;
}

/**
 * Wrap the caret's block unit — or every unit the selection touches, at the
 * level of the nearest container holding both ends — in one new `type`
 * container (never across table cells: same-ref no-op; inside one cell the new
 * container takes that cell). A toggle takes the first wrapped block as its summary (text and
 * id) when it is a paragraph, else gets an empty summary; a container left with
 * no body gets one empty paragraph. Ids are kept, so the selection is unchanged.
 * Same-ref no-op for an unknown block, or a single unit that already is a `type`.
 *
 * @example
 * const { doc, selection } = runWrap(doc, range, 'callout');
 */
export function runWrap(doc: RichDoc, range: Range, type: 'callout' | 'toggle'): CommandResult {
  const same = { doc, selection: range };
  const { si, ei } = blocksInRange(doc, range);
  if (si === -1 || ei === -1) return same;
  const blocks = doc.blocks;
  const up = parentIndexes(blocks);
  // Ancestors of the end block; climb the start block until its container is one.
  const endAncestors = new Set<number>();
  for (let i = up[ei]; i !== -1; i = up[i]) endAncestors.add(i);
  let s = si;
  while (up[s] !== -1 && !endAncestors.has(up[s])) s = up[s];
  let e = ei;
  while (up[e] !== up[s]) e = up[e];
  const tree = resolveTree(blocks);
  // Never across table cells: both ends must sit in one body.
  if (tree.body[s] !== tree.body[e]) return same;
  const end = blockUnitRange(blocks, e).end;
  const first = blocks[s];
  if (first.type === type && end === subtreeEnd(doc, s)) return same;
  // Every wrapped block goes one level deeper: refuse if a child would pass the cap.
  const { depth } = tree;
  for (let k = s; k < end; k += 1)
    if (depth[k] + (isContainer(blocks[k]) ? 1 : 0) + 1 > MAX_CONTAINER_DEPTH) return same;
  const asSummary = type === 'toggle' && first.type === 'paragraph';
  const head = withBody(
    asSummary
      ? { ...createBlock('toggle', '', { id: first.id }), inlines: first.inlines }
      : createBlock(type),
    bodyOf(tree, s),
  );
  const from = asSummary ? s + 1 : s;
  // In a table cell, interleaved units of other cells stay out of the wrap
  // (moved after it: cell order in the flat list is free).
  const body: Block[] = [];
  const others: Block[] = [];
  let mine = true;
  for (let k = from; k < end; k += 1) {
    if (up[k] === up[s]) mine = tree.body[k] === tree.body[s];
    const b = blocks[k];
    if (!mine) others.push(b);
    else body.push(up[k] === up[s] ? withBody(b, { parent: head.id }) : b);
  }
  if (body.length === 0) body.push(createBlock('paragraph', '', { parent: head.id }));
  return {
    doc: { blocks: [...blocks.slice(0, s), head, ...body, ...others, ...blocks.slice(end)] },
    selection: range,
  };
}

/**
 * Remove container `id`, lifting its children to its own parent (a toggle's
 * summary stays as a paragraph, same id). The caret lands at the start of the
 * first lifted child; an empty callout leaves an empty paragraph for it, an
 * empty toggle puts it at the end of the summary; a table's cells come out
 * row-major (see `unwrapContainer`). Same-ref no-op for a
 * non-container.
 *
 * @example
 * const { doc, selection } = runUnwrap(doc, 'callout-1');
 */
export function runUnwrap(doc: RichDoc, id: string): CommandResult {
  const idx = findBlockIndex(doc, id);
  const box = doc.blocks[idx];
  if (!box || !isContainer(box)) return { doc, selection: collapsedRange(id) };
  if (box.type === 'table') {
    // Cells' content lifted row-major; the caret on the first lifted block.
    const d = unwrapContainer(doc, id);
    if (d.blocks.length === 0) {
      const p = createBlock('paragraph');
      return { doc: { blocks: [p] }, selection: collapsedRange(p.id) };
    }
    return { doc: d, selection: collapsedRange(d.blocks[Math.min(idx, d.blocks.length - 1)].id) };
  }
  const [cs, ce] = childRange(doc, idx);
  let d = doc;
  if (cs === ce && box.type === 'callout') {
    const blocks = doc.blocks.slice();
    blocks.splice(idx + 1, 0, createBlock('paragraph', '', { parent: id }));
    d = { blocks };
  }
  const kid = d.blocks[idx + 1];
  const selection =
    cs === ce && box.type === 'toggle'
      ? collapsedRange(id, blockLength(box))
      : collapsedRange(kid.id);
  return { doc: unwrapContainer(d, id), selection };
}

/**
 * Set a callout's tone. Same-ref no-op when `id` is not a callout or already
 * has that tone (an absent tone reads as `'info'`).
 *
 * @example
 * const next = runSetCalloutTone(doc, 'callout-1', 'warning');
 */
export function runSetCalloutTone(doc: RichDoc, id: string, tone: CalloutTone): RichDoc {
  const b = doc.blocks.find((x) => x.id === id);
  if (!b || b.type !== 'callout' || (b.tone ?? 'info') === tone) return doc;
  return { blocks: doc.blocks.map((x) => (x === b ? { ...b, tone } : x)) };
}

/**
 * Set (an emoji) or remove (`undefined`) a callout's icon. Same-ref no-op when
 * `id` is not a callout, nothing changes, or `icon` is not a short emoji.
 *
 * @example
 * const next = runSetCalloutIcon(doc, 'callout-1', '🔥');
 */
export function runSetCalloutIcon(doc: RichDoc, id: string, icon: string | undefined): RichDoc {
  const b = doc.blocks.find((x) => x.id === id);
  if (!b || b.type !== 'callout' || b.icon === icon) return doc;
  if (icon !== undefined && calloutIcon(icon) === undefined) return doc;
  const { icon: _old, ...rest } = b;
  const next: Block = icon === undefined ? rest : { ...rest, icon };
  return { blocks: doc.blocks.map((x) => (x === b ? next : x)) };
}

/**
 * Leave container `id`: a new empty paragraph right after its subtree, at the
 * container's own level (its body, table cell included), holding the caret. Same-ref no-op for an unknown id.
 */
export function runExitContainer(doc: RichDoc, id: string): CommandResult {
  const idx = findBlockIndex(doc, id);
  if (idx === -1) return { doc, selection: collapsedRange(id) };
  const p = withBody(createBlock('paragraph'), bodyOf(resolveTree(doc.blocks), idx));
  const blocks = doc.blocks.slice();
  blocks.splice(subtreeEnd(doc, idx), 0, p);
  return { doc: { blocks }, selection: collapsedRange(p.id) };
}

/**
 * Enter on an empty last child of a callout / toggle body exits the container:
 * the empty block moves to right after it, at the container's level. When it is
 * the only child it stays (a container keeps ≥1 child) and a new paragraph
 * opens after the container instead. `null` when the caret is anywhere else,
 * and in a table cell (Enter there never leaves the table).
 */
export function runContainerEnter(doc: RichDoc, range: Range): CommandResult | null {
  if (!isCollapsed(range)) return null;
  const idx = findBlockIndex(doc, range.anchor.blockId);
  if (idx === -1 || !isEmptyText(doc.blocks[idx])) return null;
  const up = parentIndexes(doc.blocks);
  const box = up[idx];
  // A table cell is left with Tab / arrows, never Enter: a cell's last line just splits.
  if (box === -1 || doc.blocks[box].type === 'table') return null;
  const end = subtreeEnd(doc, box);
  if (end !== idx + 1) return null;
  if (idx === box + 1) return runExitContainer(doc, doc.blocks[box].id);
  const blocks = doc.blocks.slice();
  const [b] = blocks.splice(idx, 1);
  blocks.splice(end - 1, 0, withBody(b, bodyOf(resolveTree(doc.blocks), box)));
  return { doc: { blocks }, selection: collapsedRange(b.id) };
}

/**
 * Backspace at a container edge (caret at offset 0): in a toggle summary → unwrap
 * the toggle (summary → paragraph, body lifted; an empty toggle whose body is
 * empty becomes one empty paragraph); in a container's only child that is empty,
 * or a callout's only child → unwrap the container; in a toggle body's first
 * child → a text block merges into the end of the summary (its nested list items
 * stay in the body), a void / code block / container only moves the caret there
 * (same doc); in a callout's other first child → lift that unit out above the
 * callout (`moveBlockUnit` up), caret kept at its start; at a table cell's first
 * block → a no-op (same doc). `null` elsewhere.
 */
export function runContainerBackspace(doc: RichDoc, range: Range): CommandResult | null {
  if (!isCollapsed(range) || range.anchor.offset !== 0) return null;
  const idx = findBlockIndex(doc, range.anchor.blockId);
  if (idx === -1) return null;
  const b = doc.blocks[idx];
  if (b.type === 'toggle') {
    // An empty toggle with an empty body leaves just the (empty) paragraph.
    const [cs, ce] = childRange(doc, idx);
    const bare =
      blockLength(b) === 0 && (ce === cs || (ce === cs + 1 && isEmptyText(doc.blocks[cs])));
    const blocks = bare ? doc.blocks.filter((_, i) => i < cs || i >= ce) : doc.blocks;
    return { doc: unwrapContainer({ blocks }, b.id), selection: collapsedRange(b.id) };
  }
  const box = parentIndexes(doc.blocks)[idx];
  // A cell's first block: nothing to merge into or unwrap — a no-op.
  if (box !== -1 && doc.blocks[box].type === 'table')
    return firstInBody(doc, idx) ? { doc, selection: range } : null;
  if (box === -1 || idx !== box + 1) return null;
  const only = subtreeEnd(doc, box) === blockUnitRange(doc.blocks, idx).end;
  // The only child: an empty one, or any callout's, takes the container with it.
  if (only && (isEmptyText(b) || doc.blocks[box].type === 'callout'))
    return runUnwrap(doc, doc.blocks[box].id);
  const head = doc.blocks[box];
  if (head.type === 'toggle') {
    // Never jump over the summary: a text line joins its end (nested items stay
    // in the body); a void, code block or container only moves the caret there.
    const join = collapsedRange(head.id, blockLength(head));
    if (isVoidBlock(b) || isContainer(b) || b.type === 'code_block')
      return { doc, selection: join };
    const blocks = doc.blocks.slice();
    blocks.splice(box, 2, { ...head, inlines: normalizeInlines([...head.inlines, ...b.inlines]) });
    return { doc: { blocks }, selection: join };
  }
  return { doc: moveBlockUnit(doc, b.id, -1).doc, selection: collapsedRange(b.id) };
}

/**
 * The selected part of `doc` as its own doc (the clipboard payload): the blocks
 * from the start block to the end block, ends trimmed to the selection. A
 * container keeps its structure when its own block is inside the range; a block
 * whose container is not reads as top level. A callout or table holds no text, so a range
 * that covers all of its text (from the start of its first text line, or before,
 * to the end of its last, or past it) takes the callout too — part of one is just
 * its text; a selection ending at the end of a summary of a toggle
 * `hidden` reports closed also takes its (unseen) body when the whole summary is
 * selected. A toggle summary copied
 * without any of its body is just text (a paragraph). `text` is the plain-text
 * form: one line per text block. `whole` lists the containers taken whole that
 * the range itself does not delete (see `cutSlice`).
 */
export function selectionSlice(
  doc: RichDoc,
  range: Range,
  hidden: (toggleId: string) => boolean,
): { doc: RichDoc; text: string; whole: string[] } {
  const ord = orderedRange(doc, range);
  const snapped = snapCalloutEnds(doc, ord.start, ord.end);
  // Over tables: the span every range edit acts on (see tableSafeEnds).
  const { start, end } = tableSafeEnds(doc, snapped.start, snapped.end);
  let si = findBlockIndex(doc, start.blockId);
  const ei = findBlockIndex(doc, end.blockId);
  if (si === -1 || ei === -1) return { doc: { blocks: [] }, text: '', whole: [] };
  const tree = resolveTree(doc.blocks);
  const { parent } = tree;
  const whole: string[] = [];
  const last = doc.blocks[ei];
  const atEnd = end.offset === blockLength(last);
  // Only a whole summary counts: part of one is just its text.
  const takeBody =
    last.type === 'toggle' && atEnd && hidden(last.id) && (si < ei || start.offset === 0);
  let stop = takeBody ? subtreeEnd(doc, ei) : ei + 1;
  if (stop > ei + 1) whole.push(last.id);
  const s0 = si;
  // Callout `c` is covered when the range runs from (or before) the start of its
  // first text descendant to (or past) the end of its last one.
  const covers = (c: number): boolean => {
    const e = subtreeEnd(doc, c);
    const text: number[] = [];
    for (let k = c + 1; k < e; k += 1)
      if (!isVoidBlock(doc.blocks[k]) && !isTextless(doc.blocks[k])) text.push(k);
    const f = text[0] ?? e;
    const l = text.at(-1) ?? c;
    return (s0 < f || (s0 === f && start.offset === 0)) && (ei > l || (ei === l && atEnd));
  };
  // From a covered callout's first child: the callout (and any callout it opens) too.
  while (
    si > 0 &&
    parent[si] === doc.blocks[si - 1].id &&
    isTextless(doc.blocks[si - 1]) &&
    covers(si - 1)
  ) {
    si -= 1;
    whole.push(doc.blocks[si].id);
  }
  // To a covered callout's last child's end: the callout is taken whole (cut
  // removes its shell too); one opening before the slice heads it.
  const heads: Block[] = [];
  for (let c = parent[ei] === undefined ? -1 : findBlockIndex(doc, parent[ei]!); ; ) {
    if (c === -1 || !isTextless(doc.blocks[c]) || !covers(c)) break;
    if (c < si) heads.unshift(doc.blocks[c]);
    if (!whole.includes(doc.blocks[c].id)) whole.push(doc.blocks[c].id);
    c = parent[c] === undefined ? -1 : findBlockIndex(doc, parent[c]!);
  }
  // A callout taken whole brings its trailing text-less blocks (cut removes them too).
  for (const id of whole) stop = Math.max(stop, subtreeEnd(doc, findBlockIndex(doc, id)));
  // Over tables, what lies visually between the ends (a cell's blocks are
  // interleaved with other cells' in the flat list; over-cap content reads after
  // the table), in visual order; a container taken whole comes with its subtree.
  let picked = Array.from({ length: stop - si }, (_, k) => si + k);
  if (doc.blocks.some((b) => b.type === 'table')) {
    const rank = visualRanks(doc.blocks, tree);
    // A table an end sits in, with all of its text in range, is taken whole
    // (visual first / last text: a table's cells read row-major).
    doc.blocks.forEach((b, t) => {
      if (b.type !== 'table' || tree.hidden[t] || whole.includes(b.id)) return;
      const e = subtreeEnd(doc, t);
      if (!(s0 > t && s0 < e) && !(ei > t && ei < e)) return;
      const f = textDescendant(doc.blocks, tree, t, false);
      const l = textDescendant(doc.blocks, tree, t, true);
      if (
        f !== -1 &&
        (rank[s0] < rank[f] || (s0 === f && start.offset === 0)) &&
        (rank[ei] > rank[l] || (ei === l && atEnd))
      )
        whole.push(b.id);
    });
    const inWhole = whole.map((id) => {
      const w = findBlockIndex(doc, id);
      return [w, subtreeEnd(doc, w)] as const;
    });
    // A whole table is what shows as the table: its over-cap content (shown after
    // it) only when the range itself runs over it.
    const over = overflowSet(doc.blocks, tree);
    picked = doc.blocks
      .map((_, k) => k)
      .filter(
        (k) =>
          (rank[k] >= rank[s0] && rank[k] <= rank[ei]) ||
          (!over.has(k) && inWhole.some(([w, e]) => k >= w && k < e)),
      )
      .sort((x, y) => rank[x] - rank[y] || x - y);
  }
  const sliced = picked.map((i) => {
    const b = doc.blocks[i];
    if (isVoidBlock(b) || isTextless(b)) return b;
    const from = i === s0 ? start.offset : 0;
    const to = i === ei ? end.offset : blockLength(b);
    return { ...b, inlines: normalizeInlines(sliceInlines(b.inlines, from, to)) };
  });
  const first = sliced[0];
  if (first?.type === 'toggle' && !sliced.some((b) => b.parent === first.id)) {
    const { defaultOpen: _open, ...rest } = first;
    sliced[0] = { ...rest, type: 'paragraph' };
  }
  const blocks = [...heads, ...sliced];
  const text = blocks
    .filter((b) => !isVoidBlock(b) && !isTextless(b))
    .map((b) => runsText(b.inlines))
    .join('\n');
  return { doc: { blocks }, text, whole };
}

/** Indexes of every table's over-cap children and their subtrees (see `overflowUnits`). */
function overflowSet(blocks: Block[], tree: ReturnType<typeof resolveTree>): Set<number> {
  const out = new Set<number>();
  blocks.forEach((b, t) => {
    if (b.type === 'table')
      for (const [s, e] of overflowUnits(blocks, tree, t))
        for (let k = s; k < e; k += 1) out.add(k);
  });
  return out;
}

/**
 * Cut: delete `range` plus every container `selectionSlice` took whole (with its
 * subtree), so the doc loses exactly what was copied. One edit.
 */
export function cutSlice(doc: RichDoc, range: Range, whole: string[]): CommandResult {
  let { doc: d, selection } = deleteRange(doc, range);
  for (const id of whole) {
    const i = findBlockIndex(d, id);
    if (i === -1) continue;
    // A table's over-cap content (shown after it, what the range left of it)
    // stays, lifted into the table's own body in its visual order.
    const kept: Block[] = [];
    if (d.blocks[i].type === 'table') {
      const tree = resolveTree(d.blocks);
      for (const [s, e] of overflowUnits(d.blocks, tree, i))
        for (let k = s; k < e; k += 1)
          kept.push(tree.overflow[k] ? withBody(d.blocks[k], bodyOf(tree, i)) : d.blocks[k]);
    }
    const blocks = [...d.blocks.slice(0, i), ...kept, ...d.blocks.slice(subtreeEnd(d, i))];
    d = blocks.length ? { blocks } : { blocks: [createBlock('paragraph')] };
    if (!d.blocks.some((b) => b.id === selection.anchor.blockId)) {
      const at = d.blocks[Math.min(i, d.blocks.length - 1)];
      selection = collapsedRange(at.id, 0);
    }
  }
  return { doc: d, selection };
}

// ── Link ↔ card ↔ embed conversions (DS-98/105). Each keeps id/parent/cell and returns
// the SAME doc when the block isn't the expected shape.

function replaceAt(doc: RichDoc, blockId: string, make: (b: Block) => Block | null): RichDoc {
  const idx = findBlockIndex(doc, blockId);
  const next = idx === -1 ? null : make(doc.blocks[idx]);
  if (!next) return doc;
  const blocks = doc.blocks.slice();
  blocks[idx] = next;
  return { ...doc, blocks };
}

/**
 * A link-only paragraph holding `href` (Show as card) or a card on `href` (Refresh
 * preview) → a `linkCard` with the resolved snapshot `data`.
 */
export function toLinkCard(
  doc: RichDoc,
  blockId: string,
  href: string,
  data: LinkPreviewData,
): RichDoc {
  return replaceAt(doc, blockId, (b) =>
    linkOnlyHref(b) === href || (b.type === 'linkCard' && b.href === href)
      ? createLinkCard(href, data, b)
      : null,
  );
}

/** A link-only paragraph whose href `provider` matches → an `embed`. */
export function toEmbed(doc: RichDoc, blockId: string, provider: EmbedProvider): RichDoc {
  return replaceAt(doc, blockId, (b) => {
    const href = linkOnlyHref(b);
    return href && findProvider(href, [provider]) ? createEmbed(href, provider, b) : null;
  });
}

/** A `linkCard` / `embed` → a paragraph holding one link (text = its title, else the href). */
export function toLink(doc: RichDoc, blockId: string): RichDoc {
  return replaceAt(doc, blockId, (b) =>
    (b.type === 'linkCard' || b.type === 'embed') && b.href
      ? linkParagraph(b.href, b.title, b)
      : null,
  );
}

/**
 * Typing / Enter with the caret BEFORE a void block: a new paragraph holding `text` (with `marks`, e.g. pending ones) opens
 * before it (same parent / cell), caret at its end. (After the void, insertText /
 * splitBlock already open one after it.)
 */
export function paragraphBeforeVoid(
  doc: RichDoc,
  blockId: string,
  text: string,
  marks: Mark[] = [],
): { doc: RichDoc; selection: Range } {
  return paragraphsBeforeVoid(doc, blockId, [[{ text, marks }]]);
}

/** Plain-text paste before a void block: one paragraph per `lines` entry, caret at the last one's end. */
export function paragraphsBeforeVoid(
  doc: RichDoc,
  blockId: string,
  lines: Inline[][],
): { doc: RichDoc; selection: Range } {
  const i = findBlockIndex(doc, blockId);
  if (i === -1 || lines.length === 0) return { doc, selection: collapsedRange(blockId) };
  const b = doc.blocks[i];
  const ps = lines.map((inlines) => ({
    ...createBlock('paragraph', '', { parent: b.parent, cell: b.cell }),
    inlines,
  }));
  const blocks = [...doc.blocks.slice(0, i), ...ps, ...doc.blocks.slice(i)];
  const last = ps[ps.length - 1];
  return { doc: { ...doc, blocks }, selection: collapsedRange(last.id, blockLength(last)) };
}

/**
 * After a paragraph became a card / embed: the caret goes into the next block when it is
 * a text block in the same place (same parent / cell), else into a new empty paragraph
 * inserted after it (keeping parent / cell). Part of the conversion's own commit, so it
 * costs no extra undo step. A void block holds no caret the browser can type into.
 */
export function caretAfterConversion(
  doc: RichDoc,
  blockId: string,
): { doc: RichDoc; selection: Range } {
  const i = findBlockIndex(doc, blockId);
  if (i === -1) return { doc, selection: collapsedRange(blockId) };
  const b = doc.blocks[i];
  const next = doc.blocks[i + 1];
  if (
    next &&
    next.parent === b.parent &&
    next.cell === b.cell &&
    !isVoidBlock(next) &&
    !isContainer(next)
  )
    return { doc, selection: collapsedRange(next.id) };
  const p = createBlock('paragraph', '', { parent: b.parent, cell: b.cell });
  const blocks = [...doc.blocks.slice(0, i + 1), p, ...doc.blocks.slice(i + 1)];
  return { doc: { ...doc, blocks }, selection: collapsedRange(p.id) };
}
