// attachment.ts — attachment (void) block helpers + transforms. Pure + immutable.
import type { RichDoc, Block, Point, Range } from './model';
import { createBlock, nextId, rightHalf } from './model';
import { findBlockIndex, blockLength, collapsedRange } from './position';
import { sliceInlines, normalizeInlines } from './inlines';
import { calloutCaret, withBody } from './containers';

/**
 * Fields for creating/patching an attachment block. All optional; only the
 * provided keys are written (so a block stays canonical — no `undefined` keys).
 * Mirrors the attachment fields on {@link Block}.
 */
export interface AttachmentAttrs {
  /** Display name / chip label (usually the File's name). */
  name?: string;
  /** MIME type — `image/*` renders an inline preview, else a file chip. */
  mime?: string;
  /** The uploaded URL. Absent while `status: 'uploading'`. */
  src?: string;
  /** Natural image dimensions (layout hints). */
  width?: number;
  height?: number;
  /**
   * Image alt text. An EMPTY string is honoured, not treated as unset —
   * `alt=""` is HTML's marker for a decorative image. This is the library's
   * one exception to "an empty label means unset".
   */
  alt?: string;
  /** Image alignment. */
  align?: 'left' | 'center' | 'right';
  /** Upload state. Defaults to `'ready'` when omitted. */
  status?: 'uploading' | 'ready' | 'error';
  /** Failure reason shown on an `error` block (from an `UploadError`). */
  uploadError?: string;
}

/** True for void blocks (no editable text; caret sits adjacent, never inside). */
export function isVoidBlock(block: Block): boolean {
  return (
    block.type === 'attachment' ||
    block.type === 'divider' ||
    block.type === 'linkCard' ||
    block.type === 'embed'
  );
}

/**
 * Whether an attachment should render/serialize as an inline image (vs a file
 * chip). Decided by `mime` (`image/*`), falling back to the URL extension. Shared
 * by the renderer and the HTML/Markdown serializers so the rule never drifts.
 */
export function attachmentIsImage(block: Pick<Block, 'mime' | 'src'>): boolean {
  if (block.mime) return block.mime.startsWith('image/');
  return /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(block.src ?? '');
}

/**
 * Whether an attachment is "settled" — its upload finished (`status: 'ready'`) OR
 * it is a persisted/imported block whose transient `status` was dropped on
 * serialization (`status` absent). Excludes in-flight (`uploading`) and failed
 * (`error`) blocks. This is the SAME set the renderer treats as displayable, so
 * the editor's resize-handle / Configure gates must use it (not a stricter
 * `status === 'ready'`) or they silently disagree on persisted docs. See #263.
 */
export function isAttachmentSettled(block: Pick<Block, 'status'>): boolean {
  return block.status === 'ready' || block.status == null;
}

function attachmentBlock(attrs: AttachmentAttrs): Block {
  return {
    id: nextId(),
    type: 'attachment',
    inlines: [],
    status: attrs.status ?? 'ready',
    ...(attrs.name !== undefined ? { name: attrs.name } : {}),
    ...(attrs.mime !== undefined ? { mime: attrs.mime } : {}),
    ...(attrs.src !== undefined ? { src: attrs.src } : {}),
    ...(attrs.width !== undefined ? { width: attrs.width } : {}),
    ...(attrs.height !== undefined ? { height: attrs.height } : {}),
    ...(attrs.alt !== undefined ? { alt: attrs.alt } : {}),
    ...(attrs.align !== undefined ? { align: attrs.align } : {}),
  };
}

/**
 * Split the block at `point` and insert the void `voidBlock` between the halves.
 * Always leaves an editable block AFTER the void (the caret's home, offset 0). If
 * `point` is inside a void block, inserts after it (plus a fresh paragraph)
 * instead of splitting. `null` when `point.blockId` isn't found. Shared by
 * attachment and divider insertion. The void and the new editable block land in
 * the target block's body (`parent` and `cell`); at a toggle summary they open
 * the toggle's body. A point on a callout acts in its first line, on a table in
 * its first cell (see `calloutCaret`); a table with no cells → `null`.
 */
export function insertVoidBlock(
  doc: RichDoc,
  point: Point,
  voidBlock: Block,
): { doc: RichDoc; selection: Range } | null {
  ({ doc, point } = calloutCaret(doc, point));
  const idx = findBlockIndex(doc, point.blockId);
  if (idx === -1) return null;
  const block = doc.blocks[idx];
  if (block.type === 'table') return null;

  if (isVoidBlock(block)) {
    const after = createBlock('paragraph', '', { parent: block.parent, cell: block.cell });
    const blocks = [
      ...doc.blocks.slice(0, idx + 1),
      withBody(voidBlock, block),
      after,
      ...doc.blocks.slice(idx + 1),
    ];
    return { doc: { blocks }, selection: collapsedRange(after.id) };
  }

  const left: Block = {
    ...block,
    inlines: normalizeInlines(sliceInlines(block.inlines, 0, point.offset)),
  };
  const rightInlines = normalizeInlines(
    sliceInlines(block.inlines, point.offset, blockLength(block)),
  );
  const right = rightHalf(block, rightInlines);
  const blocks = [
    ...doc.blocks.slice(0, idx),
    left,
    withBody(voidBlock, right),
    right,
    ...doc.blocks.slice(idx + 1),
  ];
  return { doc: { blocks }, selection: collapsedRange(right.id) };
}

/**
 * Split the block at `point` and insert an attachment block between the halves
 * (see {@link insertVoidBlock}). Returns the new block's `attachmentId` so callers
 * needn't re-derive it from array position (`null` on the no-op path when
 * `point.blockId` isn't found).
 */
export function insertAttachmentBlock(
  doc: RichDoc,
  point: Point,
  attrs: AttachmentAttrs,
): { doc: RichDoc; selection: Range; attachmentId: string | null } {
  const att = attachmentBlock(attrs);
  const r = insertVoidBlock(doc, point, att);
  return r
    ? { ...r, attachmentId: att.id }
    : { doc, selection: collapsedRange(point.blockId, point.offset), attachmentId: null };
}

// Blocks carrying the image width/align fields: attachments and embeds (same resize UI).
const sized = (b: Block) => b.type === 'attachment' || b.type === 'embed';

/** Patch an attachment (or embed: width/align) block's fields by id. Same-ref no-op if absent/neither. */
export function updateAttachmentBlock(doc: RichDoc, id: string, patch: AttachmentAttrs): RichDoc {
  const idx = findBlockIndex(doc, id);
  if (idx === -1 || !sized(doc.blocks[idx])) return doc;
  // Only write keys that were actually provided, so the block stays canonical
  // (no `key: undefined` entries) — mirrors how attachmentBlock() builds one.
  const clean: AttachmentAttrs = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) (clean as Record<string, unknown>)[k] = v;
  }
  const blocks = doc.blocks.slice();
  blocks[idx] = { ...blocks[idx], ...clean };
  return { blocks };
}

/**
 * Remove the given keys from an attachment (or embed) block (canonical "unset" — e.g.
 * resetting width/height to natural size). Same-ref no-op if the id is absent,
 * neither, or none of the keys are present.
 */
export function clearAttachmentFields(
  doc: RichDoc,
  id: string,
  keys: ('width' | 'height' | 'align' | 'alt' | 'uploadError')[],
): RichDoc {
  const idx = findBlockIndex(doc, id);
  if (idx === -1 || !sized(doc.blocks[idx])) return doc;
  const block = doc.blocks[idx];
  if (!keys.some((k) => k in block)) return doc;
  const next = { ...block };
  for (const k of keys) delete next[k as keyof typeof next];
  const blocks = doc.blocks.slice();
  blocks[idx] = next;
  return { blocks };
}
