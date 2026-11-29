import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import clsx from 'clsx';
import type {
  Block,
  CalloutTone,
  RichDoc,
  Range as RichRange,
  Mark,
  MarkType,
  Point,
} from '../RichText/engine/model';
import { nextId, createBlock } from '../RichText/engine/model';
import {
  calloutTone,
  cellPos,
  columnFractions,
  degradeContainers,
  gridIds,
  idList,
  isCellOf,
  isContainer,
  parentChain,
} from '../RichText/engine/containers';
import { UploadOwnerContext } from '../RichText/RichTextAttachment';
import { RichTextPresenceOverlay } from './RichTextPresence';
import { RichTextSyncStatus as SyncStatusArea } from './RichTextSyncStatus';
import { renderDoc } from '../RichText/engine/renderDoc';
import { isListItem } from '../RichText/engine/listDepths';
import type { RenderLink } from '../RichText/engine/renderLink';
import type { RenderMention } from '../RichText/engine/renderMention';
import {
  blockLength,
  isCollapsed,
  wholeBlockRange,
  marksForTypedText,
  collapsedRange,
} from '../RichText/engine/position';
import { linkAt, setLink } from './links';
import { applyTypeAutolink, atomicLinkDeleteRange } from './autolinkInput';
import { RichTextLinkEditor } from './RichTextLinkEditor';
import { useLinkEditor } from './useLinkEditor';
import {
  insertText,
  insertFragment,
  insertMention,
  deleteRange,
  setColorMark,
} from '../RichText/engine/transforms';
import { linkifyRuns, findUrl } from '../RichText/engine/autolink';
import { useMention } from './useMention';
import { RichTextMentionMenu } from './RichTextMentionMenu';
import { useSlashMenu } from './useSlashMenu';
import { RichTextSlashMenu } from './RichTextSlashMenu';
import {
  applySlashItem,
  defaultSlashItems,
  type RichTextSlashMenuOption,
  type SlashItem,
} from './slashItems';
import type { MentionItem, MentionsConfig } from './mentions';
import { fromHtml } from '../RichText/engine/fromHtml';
import { looksLikeMarkdown } from '../RichText/engine/looksLikeMarkdown';
import { toHtml } from '../RichText/engine/toHtml';
import { hasMark, withMark, withoutMark } from '../RichText/engine/marks';
import { useTranslation } from '../../i18n';
import { overlayStack, useFloatingSurface } from '../_internal/overlay';
import {
  readSelection,
  writeSelection,
  rangeRect,
  voidCaretSide,
  blockOwnText,
  emptyContainerAt,
  virtualParagraphOf,
  cellElementAt,
  blockWithin,
  caretOnEdgeLine,
  type EmptyBox,
} from './selection';
import { applyInput, voidDelete } from './input';
import { matchBlockRule, applyBlockRule } from './inputRules';
import { matchInlineCodeAt, applyInlineCode } from './inlineCodeRule';
import { RichTextCodeLanguagePicker } from './RichTextCodeLanguagePicker';
import { runsText } from '../RichText/engine/inlines';
import { isLetterKey } from '../_internal/letterKey';
import { shortcutMark } from './shortcuts';
import {
  activeMarks as deriveActiveMarks,
  activeColors as deriveActiveColors,
  currentBlock as deriveCurrentBlock,
  runToggleMark,
  runSetBlock,
  runInsertDivider,
  runToggleList,
  runToggleCheck,
  runIndent,
  runCodeIndent,
  runSetCodeLanguage,
  runWrap,
  runUnwrap,
  runExitContainer,
  runSetCalloutTone,
  runSetCalloutIcon,
  runContainerBackspace,
  selectionSlice,
  cutSlice,
  CODE_EXCLUDED_MARKS,
  applyExactMarks,
} from './commands';
import { RichTextToolbar, type BlockChoice } from './RichTextToolbar';
import {
  moveBlockUnit,
  moveBlockUnitToIndex,
  duplicateBlockUnit,
  removeBlockUnit,
  insertEmptyBlockBelow,
} from '../RichText/engine/blockUnit';
import {
  addColumn,
  addRow,
  createTable,
  deleteColumn,
  deleteRow,
  deleteTable,
  resizeColumn,
  setColumnWidths,
  toggleHeaderRow,
} from '../RichText/engine/table';
import { RichTextTableToolbar, type TableAction } from './RichTextTableToolbar';
import { RichTextPasteChooser, type PasteChoice } from './RichTextPasteChooser';
import {
  clearRect,
  fillCells,
  moveCell,
  parseTsv,
  rectCells,
  rectCorners,
  rectFragment,
  rectRange,
  rectTopLeft,
  tableMatrix,
  textMatrix,
  type CellSelection,
} from './tableSelection';
import { RichTextBlockControls } from './RichTextBlockControls';
import { RichTextAttachmentConfig } from './RichTextAttachmentConfig';
import { RichTextCalloutIconPicker } from './RichTextCalloutIconPicker';
import { useAttachmentConfig } from './useAttachmentConfig';
import { RichTextImageResizer } from './RichTextImageResizer';
import { LiveRegion } from '../LiveRegion';
import { FOCUSABLE_SELECTOR } from '../_internal/overlay/useFocusTrap';
import { capWidthToHeight } from './imageSize';
import { imageMaxHeightStyle } from '../RichText/imageMaxHeightStyle';
import { attachmentIsImage, isAttachmentSettled, isVoidBlock } from '../RichText/engine/attachment';
import { safeHref } from '../RichText/engine/safeHref';
import type { BlockAction, MediaAction } from './RichTextBlockMenu';
import { useLinkPreview, type LinkPreviewConfig } from './useLinkPreview';
import {
  caretAfterConversion,
  paragraphBeforeVoid,
  paragraphsBeforeVoid,
  toEmbed,
  toLink,
} from './commands';
import { degradeMedia } from '../RichText/engine/media';
import { findProvider, resolveEmbed, type EmbedsConfig } from '../RichText/engine/embed';
import { isHttpUrl, linkOnlyHref } from '../RichText/engine/linkCard';
import { useUpload, type UploadConfig } from './useUpload';
import {
  reset as historyReset,
  record as historyRecord,
  undo as historyUndo,
  redo as historyRedo,
  canUndo as historyCanUndo,
  canRedo as historyCanRedo,
} from './history';
import type { History, EditKind } from './history';
import styles from './RichTextEditor.module.scss';

// Stable sentinel ReactNode passed as `renderLink`'s `defaultNode` when probing
// whether a link is "resolved" (the consumer returns a custom chip) vs. declined
// (returns the fallback). A custom return is `!== FALLBACK_SENTINEL` by identity;
// declining returns the exact sentinel back. A frozen one-off element keeps a
// stable reference across calls.
const FALLBACK_SENTINEL: React.ReactNode = Object.freeze(<span key="rt-fallback-sentinel" />);

/**
 * What a local edit was, reported by `onEdit` before its `onChange`: `'type'` (typing),
 * `'delete'`, `'resize'` (an image width drag), `'other'` (formatting, Enter, paste, cut, block
 * actions, insert) or `'silent'` (an upload settling or a failed upload's removal — not an undo
 * step). With `history="external"`, group same-kind edits into one undo step (never `'other'`).
 */
export type RichTextEditKind = EditKind | 'silent';

/**
 * Another user in a shared document, as the app relays it (untrusted data: names and colours are
 * coerced to strings, and an entry the editor cannot place is skipped).
 */
export interface RichTextPresence {
  /** Stable per user / connection. Used to de-duplicate the "N others editing" text. */
  id: string;
  /** Shown on the user's caret flag and in the status area's accessible text. */
  name: string;
  /**
   * Any CSS colour for the user's caret, flag and selection tint. App data (like an avatar
   * colour): the one raw colour the library accepts. Pick colours that keep white flag text legible.
   */
  color: string;
  /** Their selection in this editor's model, or `null` when their editor is not focused. */
  selection: RichRange | null;
}

/**
 * Imperative handle for a sync layer (the `controller` prop).
 */
export interface RichTextEditorController {
  /**
   * The editor's model selection: the caret the next render places when there is one (inside
   * `onChange`, the edit's own caret), else the selection in the DOM; `null` when it is outside
   * the editor. Inside `onEdit` it is the selection before the edit.
   */
  getSelection(): RichRange | null;
  /**
   * The caret the editor's next render places (`null`: none). Call it right before passing an
   * outside `value` whose change moved text under the caret; without it the editor keeps its
   * current selection, clamped to the new doc. Never moves focus: while focus is outside the
   * editable (e.g. in its block menu), the caret is held and placed once the editable is focused.
   */
  setSelection(range: RichRange | null): void;
  /**
   * True during an IME composition. Don't pass outside `value` changes until `onCompositionEnd`
   * (the DOM belongs to the IME): skip them, then rebuild once from your shared state.
   */
  isComposing(): boolean;
}

/**
 * Connection state of the app's sync transport: `'synced'` (quiet), `'connecting'`
 * (reconnecting; edits are kept) or `'offline'` (no connection; edits sync on reconnect).
 */
export type RichTextSyncStatus = 'synced' | 'connecting' | 'offline';

/**
 * Who owns an `uploading` / `error` attachment's upload: `'mine'` (this editor started it and
 * holds the file: Retry offered), `'theirs'` (another present user's), `'orphaned'` (its uploader
 * left: "Upload interrupted" with Remove), or `undefined` (unknown: no Retry).
 */
export type RichTextUploadOwner = 'mine' | 'theirs' | 'orphaned' | undefined;

// Clamp `range` into `doc`: offsets past a block's end move to its end; a point on a block `doc`
// lacks moves to the block now at that block's index in the first of `before` that has it (the
// doc the DOM showed, then the editor's last emitted doc — where a commit's new block lives),
// offset 0. A block none of them knows has no index to keep: the point goes to the doc start.
function clampRange(range: RichRange, doc: RichDoc, before: readonly RichDoc[]): RichRange {
  const clamp = (p: Point): Point => {
    const b = doc.blocks.find((x) => x.id === p.blockId);
    if (b) return { blockId: b.id, offset: Math.min(p.offset, blockLength(b)) };
    let i = -1;
    for (const d of before) if (i < 0) i = d.blocks.findIndex((x) => x.id === p.blockId);
    const at = doc.blocks[Math.min(Math.max(i, 0), doc.blocks.length - 1)];
    return { blockId: at.id, offset: 0 };
  };
  return { anchor: clamp(range.anchor), focus: clamp(range.focus) };
}

// Write a pending caret into the DOM. `afterVoid` (a commit / undo / redo bundled it with this
// selection) puts it at the END of that figure's content — where Chrome's own Ctrl+End puts it:
// a root-level caret after a trailing contentEditable=false figure has no visible position,
// Chrome snaps it to the start of the editor.
function placeCaret(root: HTMLElement, pending: { range: RichRange; afterVoid: string | null }) {
  writeSelection(root, pending.range);
  const fig = pending.afterVoid
    ? root.querySelector(`[data-block-id="${CSS.escape(pending.afterVoid)}"]`)
    : null;
  if (!fig) return;
  const r = fig.ownerDocument.createRange();
  r.setStart(fig, fig.childNodes.length);
  r.collapse(true);
  const sel = fig.ownerDocument.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

// A document of only void blocks (DS-114) has no text position, so Chromium gives a
// focused editor no selection at all and fires no beforeinput beside a figure: the editor
// parks the caret after the last figure (like placeCaret's afterVoid) and handles typing,
// Enter and Backspace in keydown. Only the DOM selection moves; nothing is committed.
function allVoid(doc: RichDoc): boolean {
  return doc.blocks.length > 0 && doc.blocks.every(isVoidBlock);
}
/** In a doc of only voids, whether the DOM caret sits before `range`'s void. */
function caretBeforeVoid(root: HTMLElement, base: RichDoc, range: RichRange): boolean {
  return (
    isCollapsed(range) &&
    allVoid(base) &&
    voidCaretSide(root, range.anchor.blockId)?.side === 'before'
  );
}
/**
 * With the caret before `range`'s void (`before`, see caretBeforeVoid), move the blocks
 * an insert spliced after it to before it (the DOM side picks, as for typing).
 */
function landBeforeVoid<R extends { doc: RichDoc }>(
  before: boolean,
  base: RichDoc,
  range: RichRange,
  r: R,
): R {
  if (!before) return r;
  const i = base.blocks.findIndex((b) => b.id === range.anchor.blockId);
  const k = r.doc.blocks.length - base.blocks.length;
  if (i === -1 || k <= 0) return r;
  const b = r.doc.blocks;
  const blocks = [...b.slice(0, i), ...b.slice(i + 1, i + 1 + k), b[i], ...b.slice(i + 1 + k)];
  return { ...r, doc: { ...r.doc, blocks } };
}
function parkVoidCaret(root: HTMLElement, doc: RichDoc): void {
  const sel = root.ownerDocument.getSelection();
  if (!allVoid(doc) || (sel?.anchorNode && root.contains(sel.anchorNode))) return;
  const last = doc.blocks[doc.blocks.length - 1].id;
  placeCaret(root, { range: collapsedRange(last), afterVoid: last });
}

// Give blocks new in `result.doc` (not in any of `before`) ids from `newId`, moving the caret
// with them. A table's new row / column ids (not in that table in `before`: addRow, createTable
// — per-session counters that collide between peers) are renamed the same way, and its
// children's `cell` keys and `colWidths` keys follow.
function renameNewBlocks(
  result: { doc: RichDoc; selection: RichRange },
  before: readonly RichDoc[],
  newId: () => string,
): { doc: RichDoc; selection: RichRange; renamed: Map<string, string> | null } {
  const known = new Set(before.flatMap((d) => d.blocks.map((b) => b.id)));
  const knownAxis = new Map<string, Set<string>>(); // table id → its row and column ids
  for (const d of before)
    for (const b of d.blocks)
      if (b.type === 'table') {
        const ids = knownAxis.get(b.id) ?? new Set<string>();
        for (const x of [...idList(b.rowIds), ...idList(b.colIds)]) ids.add(x);
        knownAxis.set(b.id, ids);
      }
  const renamed = new Map<string, string>();
  // Old table id → its axis renames, and its row / column id sets (to split cell keys).
  const axes = new Map<
    string,
    { map: Map<string, string>; rows: Set<string>; cols: Set<string> }
  >();
  const blocks = result.doc.blocks.map((b) => {
    let out = b;
    if (!known.has(b.id)) {
      const id = newId();
      renamed.set(b.id, id);
      out = { ...b, id };
    }
    if (b.type !== 'table') return out;
    const had = knownAxis.get(b.id);
    const map = new Map<string, string>();
    const rename = (v: unknown) =>
      Array.isArray(v)
        ? v.map((x) => {
            if (typeof x !== 'string' || had?.has(x)) return x;
            if (!map.has(x)) map.set(x, newId());
            return map.get(x)!;
          })
        : v;
    const rowIds = rename(b.rowIds) as Block['rowIds'];
    const colIds = rename(b.colIds) as Block['colIds'];
    if (!map.size) return out;
    axes.set(b.id, { map, rows: new Set(idList(b.rowIds)), cols: new Set(idList(b.colIds)) });
    out = { ...out, rowIds, colIds };
    if (b.colWidths && typeof b.colWidths === 'object')
      out.colWidths = Object.fromEntries(
        Object.entries(b.colWidths).map(([c, w]) => [map.get(c) ?? c, w]),
      );
    return out;
  });
  if (!renamed.size && !axes.size) return { ...result, renamed: null };
  // `cell` of a child of a table whose axes were renamed: split at the ':' that names a row × column.
  const recell = (axis: NonNullable<ReturnType<typeof axes.get>>, cell: string): string => {
    for (let k = cell.indexOf(':'); k !== -1; k = cell.indexOf(':', k + 1)) {
      const r = cell.slice(0, k);
      const c = cell.slice(k + 1);
      if (axis.rows.has(r) && axis.cols.has(c))
        return `${axis.map.get(r) ?? r}:${axis.map.get(c) ?? c}`;
    }
    return cell;
  };
  const move = (p: Point): Point => ({ ...p, blockId: renamed.get(p.blockId) ?? p.blockId });
  return {
    // A renamed container's children follow it.
    doc: {
      blocks: blocks.map((b) => {
        if (b.parent === undefined) return b;
        const axis = axes.get(b.parent);
        const parent = renamed.get(b.parent);
        if (!parent && !(axis && b.cell !== undefined)) return b;
        const next = { ...b, parent: parent ?? b.parent };
        if (axis && b.cell !== undefined) next.cell = recell(axis, b.cell);
        return next;
      }),
    },
    selection: { anchor: move(result.selection.anchor), focus: move(result.selection.focus) },
    renamed: renamed.size ? renamed : null,
  };
}

export interface RichTextEditorProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange' | 'children'
> {
  /** Controlled document. Render the doc returned by `onChange` back into `value` as-is, right away — a cloned/normalized copy reads as an outside replacement and resets undo history; one stored only after a later edit (debounced, or a deferred render the next keystroke beats) is treated as rejected. Defer expensive consumers (preview, save), not `value`. */
  value: RichDoc;
  /** `aria-invalid` on the textbox. Field / SettingRow inject it (#568). @default false */
  invalid?: boolean;
  /** `aria-required` on the textbox. Field / SettingRow inject it (#568). @default false */
  required?: boolean;
  /** Fires with the new document after every edit. */
  onChange: (doc: RichDoc) => void;
  /** Non-editable: renders the content read-only (prefer `<RichText>` for pure display). */
  readOnly?: boolean;
  /** Shown when the document is empty. */
  placeholder?: string;
  /** Focus the editor on mount. */
  autoFocus?: boolean;
  /**
   * Render the built-in formatting toolbar above the editor — Undo/Redo buttons,
   * mark toggle buttons (bold/italic/underline/strike/inline code), a block-type
   * dropdown (paragraph/headings/quote/code/divider), and bullet/numbered/checklist
   * list toggles. The
   * toolbar dispatches through the same commit path the keyboard uses and
   * reflects the active marks + current block of the live selection. Default
   * `false` (keyboard-only). When `readOnly`, the toolbar renders disabled.
   *
   * `'auto'` shows the toolbar only when the editor is **focused or non-empty**,
   * and keeps it shown while the editor's own overlays (the link editor / mention
   * menu / slash menu) are open — so opening the link editor on a focused-but-empty composer
   * doesn't collapse the bar. The editable is NOT remounted as the bar appears or
   * hides (the bar toggles in a stable shell), so there's no focus/selection loss.
   * Use it for a compact, focus-gated composer (e.g. a comment box) instead of
   * hand-rolling the show-on-focus logic and working around overlay focus theft.
   */
  toolbar?: boolean | 'auto';
  /**
   * Enable `@`-mention autocomplete. Supply `onQuery` to resolve candidates for
   * the text typed after the trigger (default `@`); the editor renders a floating
   * combobox and inserts a styled mention chip carrying the chosen item's `id`.
   * Omit to disable mentions. See {@link MentionsConfig}.
   */
  mentions?: MentionsConfig;
  /**
   * Enable the `/` insert menu: typing `/` at the start of a paragraph or heading
   * (or after a space) opens a filterable list of blocks — paragraph, headings,
   * quote, code, lists, checklist, divider, and image/file when `upload` is set.
   * Arrow keys move, Enter picks, Escape closes and keeps the typed text. Picking
   * an item (plus removing the typed `/query`) is one undo step. Pass
   * `{ items: (defaults) => [...] }` to filter, reorder or add items (e.g. templates
   * that call `api.insertBlocks`). Off by default; never opens in code blocks,
   * read-only editors or during IME composition. See {@link SlashItem}.
   * @default false
   */
  slashMenu?: boolean | RichTextSlashMenuOption;
  /**
   * Turn typed and pasted URLs into links automatically. While typing, a URL is
   * linked when you type a space after it; on paste, plain-text URLs are linked
   * (a single bare URL pasted over a selection links the selection). Default
   * `true`. Set `false` to disable both the type rule and paste autolinking (the
   * ⌘/Ctrl+K link tool still works). The href is sanitized — only safe schemes
   * (http/https/`www.`) become links. With `false`, pasting a lone URL into an empty
   * paragraph offers no Link / Card / Embed chooser and runs no `pasteDefault`
   * conversion (`linkPreview` / `embeds`): the URL is pasted as plain text.
   */
  autolink?: boolean;
  /**
   * Convert pasted Markdown source (e.g. an answer copied from ChatGPT or Claude) into
   * formatting. Only plain-text pastes — HTML on the clipboard takes the rich-paste path.
   * - `false` (default): paste text literally.
   * - `'auto'`: convert only text that clearly is Markdown — at least 2 lines, no code
   *   signals outside fences (`;` / `{` / `}` line ends, prompts, diffs, YAML), and a
   *   complete fenced code block, 2+ block-marker lines (column-0 heading or `> ` quote,
   *   list or task items, `|…|` rows) or 2+ different inline signals (`**bold**`, `` `code` ``,
   *   `[text](url)`). Recommended for most editors.
   * - `true`: parse every plain-text paste (a lone `1. …` line becomes a list item); text
   *   that parses to plain paragraphs pastes as before.
   *
   * The literal text lands first, then the conversion as its own undo step (`onEdit` kind
   * `'other'`): one ⌘Z gives back the source. Each paragraph line stays its own paragraph;
   * bare URLs autolink unless `autolink={false}`. The parser chunk is fetched on mount (a
   * failed load retries on the next mount or paste); a paste before it arrives converts
   * later unless the doc or caret moved or the editor unmounted (with
   * `history="external"`, a `value` rebuilt with a new identity counts as moved). Never
   * converts into a code block, a lone URL, or Shift+⌘/Ctrl+V (the context menu's "Paste
   * as plain text" still converts). Converted blocks follow the same gating as other
   * pasted content (`blocks`, `linkPreview`, `embeds`).
   * @default false
   */
  pasteMarkdown?: boolean | 'auto';
  /**
   * Substitute how a link renders. Called per link with `{ href, text }` and the
   * default `<a>`; return your own node (e.g. a task/member chip) or the
   * `defaultNode` to keep the standard anchor. A custom node renders as a
   * non-editable **atomic chip** — the caret steps over it and a single Backspace/
   * Delete removes the whole link.
   *
   * @remarks Render-time only — the model is unchanged, so `toHtml`/`toMarkdown`
   * still serialize a plain link. Keep it cheap (it runs on every render): don't
   * do heavy synchronous work or block on the network inside `renderLink`; return
   * a component that fetches/caches the lookup itself (falling back to
   * `defaultNode` while loading). Because the chip is atomic and not editable
   * text, only links your `renderLink` actually replaces become chips — links you
   * return `defaultNode` for stay plain, editable anchors.
   */
  renderLink?: RenderLink;
  /**
   * Substitute how an `@`-mention renders. Called per mention with `{ id, label }`
   * and the default mention span; return your own node (e.g. an interactive member
   * chip / popover trigger) or the `defaultNode` to keep the standard
   * non-interactive span. A custom node renders as a non-editable **atomic chip** —
   * the caret steps over it as a single unit. Composes with `renderLink` (both
   * usable together).
   *
   * @remarks Render-time only — the model is unchanged, so `toHtml`/`toMarkdown`
   * still serialize the mention mark. Keep it cheap (it runs on every render):
   * don't do heavy synchronous work or block on the network inside `renderMention`;
   * return a component that fetches/caches the lookup itself (falling back to
   * `defaultNode` while loading).
   */
  renderMention?: RenderMention;
  /**
   * Maximum DISPLAYED height of image attachments, in px. Default: the
   * `--size-rich-text-image-max-height` token (480px). A taller image shrinks
   * (width follows, aspect preserved); the resize handle and width slider stop
   * where the image hits the cap. Render-time only — stored `width`/`height` are
   * unchanged. Pass the same value to the read-only `<RichText>` so both agree.
   */
  imageMaxHeight?: number;
  /**
   * Show Notion-style per-block controls: a left gutter that appears on the
   * hovered/focused block with an insert button (`＋`, adds an empty paragraph
   * below) and a drag handle (`⠿`) that opens a block menu (Turn into ▸,
   * Duplicate, Move up/down, Delete). Reordering is subtree-aware for nested
   * lists. Keyboard: Shift+F10 / the ContextMenu key opens the focused block's
   * menu; ⌘/Ctrl+⇧↑ / ⌘/Ctrl+⇧↓ move the block; ⌘/Ctrl+D duplicates. Default
   * `false`. Ignored when `readOnly`. Independent of `toolbar`.
   */
  blockControls?: boolean;
  /**
   * Enable file upload: a toolbar button (when `toolbar`) and clipboard-file paste.
   * `onUpload(file)` resolves with where the file landed; images render inline as a
   * preview, other files as a download chip. Reject `onUpload` to show a retry/remove
   * error; reject with `new UploadError(message)` to also show that (user-facing,
   * localized) reason on the block — any other rejection shows only "Upload
   * failed". `onUploadingChange` fires while any upload is in flight — wire it to your
   * submit button's disabled state. Validation (size/type) belongs in `onUpload`
   * (`accept` is only a native-picker hint and is bypassed by paste). Omit to
   * disable. Ignored when `readOnly`.
   * When `blockControls` is also on, a ready image attachment can be configured
   * (alt text, alignment, replace, open/download) via the block menu's
   * "Configure" item. The width slider appears only for an image that renders as
   * a preview (a safe, fetchable src — an embed); an uploaded image whose
   * object-URL src renders as a download chip isn't resizable here. Alignment +
   * width round-trip through HTML but not Markdown.
   */
  upload?: UploadConfig;
  /**
   * Turn link preview cards on (DS-98). A link-only paragraph's block menu gets "Show as
   * card"; a card's gets "Show as link" and "Refresh preview". `resolve(url, signal)` is
   * the ONLY source of card data (the DS never fetches): nothing is written while it runs,
   * a result replaces the paragraph in one undo step (discarded if the paragraph changed
   * meanwhile), and `null` / a rejection leaves the link and announces the failure. Omit to
   * keep cards unreachable (pasted cards degrade to a link; existing cards still render).
   */
  linkPreview?: LinkPreviewConfig;
  /**
   * Turn media embeds on (DS-105): the allowed `providers` (e.g. `embedProviders.youtube`),
   * `privacy` (click-to-load placeholder) and `pasteDefault`. A link-only paragraph whose
   * URL a provider matches gets "Embed" in its block menu; an embed gets "Show as link"
   * and the image align/width controls. Pass the same value to `<RichText>`. Omit to keep
   * embeds unreachable (pasted embeds degrade to a link; existing ones render as a link).
   * Pass a stable reference: a new object each render rebuilds every embed block.
   */
  embeds?: EmbedsConfig;
  /**
   * Who keeps the undo history. `'internal'` (default): the editor's own. `'external'`: a sync
   * layer's (e.g. per-user undo over a shared doc) — the editor keeps none, sends ⌘Z / ⌘⇧Z /
   * menu undo and the toolbar buttons to `onUndo` / `onRedo`, and accepts an outside `value` as-is
   * (never a rejected edit or a history reset), keeping the caret where `controller.setSelection`
   * puts it (default: the current selection, clamped to the new doc).
   * @default 'internal'
   */
  history?: 'internal' | 'external';
  /** Undo, with `history="external"` (keyboard, menu and toolbar). */
  onUndo?: () => void;
  /** Redo, with `history="external"` (keyboard, menu and toolbar). */
  onRedo?: () => void;
  /** Whether the toolbar's Undo button is enabled, with `history="external"`. @default false */
  canUndo?: boolean;
  /** Whether the toolbar's Redo button is enabled, with `history="external"`. @default false */
  canRedo?: boolean;
  /**
   * Fires once per local edit, right before its `onChange`, with its kind (see
   * {@link RichTextEditKind}; `'silent'` edits are not undo steps). Not fired for undo / redo.
   */
  onEdit?: (edit: { kind: RichTextEditKind }) => void;
  /**
   * Id source for every block the editor creates (Enter, paste, insert, duplicate, attachments),
   * per editor instance. Use it when ids must be unique across users of a shared doc (e.g. prefix
   * a client id). Omit for session-unique `rtN` ids.
   */
  createBlockId?: () => string;
  /**
   * Fires on every selection change with the model selection, and with `null` when the editor
   * loses focus or the selection leaves it. Relay it (throttled) as this user's presence.
   */
  onSelectionChange?: (selection: RichRange | null) => void;
  /** Receives the {@link RichTextEditorController} for a sync layer. */
  controller?: Ref<RichTextEditorController>;
  /**
   * Fires after the editor committed an IME composition (and its `onChange`): if remote changes
   * arrived during it, rebuild the doc once from your shared state now and pass it as `value`.
   */
  onCompositionEnd?: () => void;
  /**
   * Other users in a shared doc: drawn as carets with a name flag and selection tints in each
   * user's colour (hidden from assistive tech), and named in the status area's accessible text
   * ("2 others editing: …", one per `id` with a non-empty name; nameless peers are drawn but
   * not counted). Leave out the local user. Setting it (or `syncStatus`)
   * wraps the editable in a root element that holds the overlay and status, so set it from the
   * first render (`[]` while nobody else is there): switching it between `undefined` and set
   * remounts the editable when neither `toolbar` nor `blockControls` already wraps it.
   */
  presence?: readonly RichTextPresence[];
  /**
   * Connection state of the app's sync transport, shown as a small text + icon indicator in the
   * toolbar row (`toolbar={true}`) or below the editable, and announced politely on change.
   * Omit to show none. Set it from the first render (e.g. `'connecting'`): going from `undefined`
   * to set announces nothing (the live region mounts with it) and, like `presence`, can remount
   * the editable.
   */
  syncStatus?: RichTextSyncStatus;
  /**
   * Who owns each in-flight or failed upload in a shared doc (see {@link RichTextUploadOwner}):
   * `'orphaned'` shows "Upload interrupted" with Remove; Retry appears only for `'mine'`. Omit
   * and every failed upload offers Retry, and none reads as interrupted. Its identity drives
   * re-rendering: pass a new function whenever ownership changes (e.g. `useMemo` on presence).
   */
  uploadOwner?: (blockId: string) => RichTextUploadOwner;
  /**
   * Which container block types the user can CREATE (toolbar, block menu, slash
   * menu, input rules; pasted content of a disabled type degrades to its text).
   * `callout`: a toned note box holding blocks. `toggle`: a collapsible block —
   * an editable summary line and a body of blocks. `table`: a grid of cells,
   * each holding blocks (inserted 3 × 3 with a header row; a table toolbar and
   * column-resize handles appear while editing one). Containers already in
   * `value` always render and stay editable whatever the flags. Turn a type on
   * only once everything that stores or syncs the doc handles it (`parent`
   * links, the new block types; for tables `cell`, `rowIds`, `colIds`,
   * `headerRow`, `colWidths`).
   * @default {} (all off)
   */
  blocks?: { callout?: boolean; toggle?: boolean; table?: boolean };
}

// A pasted fragment's containers / embeds the editor can't create degrade (gating). Pasted
// cards ALWAYS degrade: a page can forge one (any site name / image on any href), so the
// HTML paste re-resolves them through `linkPreview.resolve` instead.
type Enabled = Parameters<typeof degradeContainers>[1] & { linkCard?: boolean; embed?: boolean };
const degradePasted = (doc: RichDoc, enabled: Enabled) =>
  degradeMedia(degradeContainers(doc, enabled), { ...enabled, linkCard: false });

// The `pasteMarkdown` converter (Markdown parser) is reached ONLY through this dynamic
// import, so it lands in its own chunk (pasteMarkdown.test.ts guards it). Module-level:
// one import per session. A rejected chunk resolves to null (that paste stays literal)
// and resets the loader, so the next mount or paste retries.
type MarkdownModule = typeof import('./pasteMarkdown');
let markdownLoading: Promise<MarkdownModule | null> | undefined;
let markdownModule: MarkdownModule | undefined;
function sameRange(a: RichRange, b: RichRange): boolean {
  const eq = (p: RichRange['anchor'], q: RichRange['anchor']) =>
    p.blockId === q.blockId && p.offset === q.offset;
  return eq(a.anchor, b.anchor) && eq(a.focus, b.focus);
}
function loadMarkdown(): Promise<MarkdownModule | null> {
  markdownLoading ??= import('./pasteMarkdown').then(
    (m) => (markdownModule = m),
    () => {
      markdownLoading = undefined;
      return null;
    },
  );
  return markdownLoading;
}

/**
 * A paste (HTML or Markdown) into an empty paragraph: its first block keeps its own type
 * (`<h1>` / `# Title` lands a heading), which insertFragment's merge into the caret block
 * would drop.
 */
function adoptFirstType<R extends { doc: RichDoc }>(
  at: { doc: RichDoc; range: RichRange },
  fragment: RichDoc,
  result: R,
): R {
  const target = at.doc.blocks.find((b) => b.id === at.range.anchor.blockId);
  const { id: _id, parent: _p, cell: _c, inlines: _i, ...first } = fragment.blocks[0];
  if (
    !isCollapsed(at.range) ||
    target?.type !== 'paragraph' ||
    blockLength(target) !== 0 ||
    first.type === 'paragraph' ||
    isVoidBlock(fragment.blocks[0]) ||
    isContainer(fragment.blocks[0])
  )
    return result;
  const blocks = result.doc.blocks.map((b) => (b.id === target.id ? { ...b, ...first } : b));
  return { ...result, doc: { blocks } };
}

/** One empty TEXT block — a lone void (card, embed, image, divider) has length 0 but is content. */
function isEmptyDoc(doc: RichDoc): boolean {
  const b = doc.blocks[0];
  return doc.blocks.length === 1 && !isVoidBlock(b) && !isContainer(b) && blockLength(b) === 0;
}

/** Toggle `mark` within a `Mark[]` (used to fold a shortcut into pending marks). */
function toggleInList(marks: Mark[], mark: Mark): Mark[] {
  return hasMark(marks, mark.type) ? withoutMark(marks, mark.type) : withMark(marks, mark);
}

/**
 * An empty container's virtual paragraph made real (see `emptyContainerAt`): `doc`
 * with the container's first child paragraph inserted, and a caret in it. Callers
 * fold their input into the same edit, so the child becomes real only through the
 * user's own keystroke / paste — one commit, one undo step. Null when the
 * container is no longer in the model (a stale DOM): nothing to attach a child to.
 */
function withEmptyChild(doc: RichDoc, box: EmptyBox): { doc: RichDoc; range: RichRange } | null {
  const at = doc.blocks.findIndex((b) => b.id === box.id);
  // An empty cell's first block: `parent` + `cell` (the cell must still exist).
  if (at < 0 || (box.cell !== undefined && !isCellOf(doc.blocks[at], box.cell))) return null;
  const child = createBlock('paragraph', '', { parent: box.id, cell: box.cell });
  const blocks = doc.blocks.slice();
  blocks.splice(at + 1, 0, child);
  return { doc: { blocks }, range: collapsedRange(child.id) };
}

/** Typing `text` in an empty container's virtual paragraph (see `withEmptyChild`). */
function typeIntoEmptyContainer(
  doc: RichDoc,
  box: EmptyBox,
  text: string,
): { doc: RichDoc; selection: RichRange } | null {
  const m = withEmptyChild(doc, box);
  return m && insertText(m.doc, m.range.anchor, text);
}

/** Caret for a callout tone / icon change: `last` while still valid, else the callout's first child. */
function caretFor(doc: RichDoc, id: string, last: RichRange | null): RichRange {
  if (last && doc.blocks.some((b) => b.id === last.focus.blockId)) return last;
  const i = doc.blocks.findIndex((b) => b.id === id);
  return collapsedRange(doc.blocks[i + 1]?.id ?? id);
}

/** The empty container (or table cell) whose virtual paragraph holds the DOM selection, or null. */
function emptyContainerAtSelection(root: HTMLElement): EmptyBox | null {
  const node = root.ownerDocument.getSelection()?.anchorNode;
  return node ? emptyContainerAt(root, node) : null;
}

/** Whether `el` lays out right-to-left. */
const isRtl = (el: Element) => getComputedStyle(el).direction === 'rtl';

// DS-112: the Escape-armed Tab (and Tab from a separator) leaves the editor by the
// browser's own Tab order, so summaries, other editors, iframes, hidden controls
// and focus traps all behave natively. Only for that keypress, the editor's own
// stops are taken out of the order — checklist checkboxes, code / table scroll
// regions and embeds (browsers make scrollers and iframes Tab stops without a
// tabindex), links, toggle chevrons — but not the caret table's separators (the
// documented route out of a table). Each element's tabindex attribute is restored
// exactly on the next focusin, keyup or task, whichever comes first.
const INNER_STOPS = `${FOCUSABLE_SELECTOR},[contenteditable="true"],pre,iframe,summary,[data-table-scroll]`;
const pendingRestore = new WeakMap<HTMLElement, () => void>();
function skipInnerStops(root: HTMLElement) {
  pendingRestore.get(root)?.(); // a repeat keydown before the restore: never save our own -1
  const saved = Array.from(root.querySelectorAll<HTMLElement>(INNER_STOPS))
    .filter((el) => !el.hasAttribute('data-col-resize'))
    .map((el) => {
      const prev = el.getAttribute('tabindex');
      el.setAttribute('tabindex', '-1');
      return [el, prev] as const;
    });
  const doc = root.ownerDocument;
  const win = doc.defaultView!;
  const restore = () => {
    pendingRestore.delete(root);
    win.clearTimeout(timer);
    doc.removeEventListener('focusin', restore, true);
    doc.removeEventListener('keyup', restore, true);
    for (const [el, prev] of saved) {
      if (prev == null) el.removeAttribute('tabindex');
      else el.setAttribute('tabindex', prev);
    }
  };
  const timer = win.setTimeout(restore, 0);
  doc.addEventListener('focusin', restore, true);
  doc.addEventListener('keyup', restore, true);
  pendingRestore.set(root, restore);
}
// What the paste chooser watches: any change to it (text, marks, type) closes it.
const pasteShape = (b: Block) => JSON.stringify([b.type, b.inlines]);

/** Caret at the start / end (`end`) of table cell element `cell`; an empty one: its virtual paragraph. */
function caretToCell(root: HTMLElement, doc: RichDoc, cell: Element, end: boolean) {
  const el = blockWithin(cell, end ? 'last' : 'first');
  if (el) {
    const b = doc.blocks.find((x) => x.id === el.getAttribute('data-block-id'));
    const len = b && el.tagName !== 'FIGURE' ? blockLength(b) : 0;
    writeSelection(root, collapsedRange(el.getAttribute('data-block-id')!, end ? len : 0));
    return;
  }
  const v = virtualParagraphOf(cell);
  const sel = root.ownerDocument.getSelection();
  if (!v || !sel) return;
  const r = root.ownerDocument.createRange();
  r.setStart(v, 0);
  sel.removeAllRanges();
  sel.addRange(r);
}

/** Cell `key` of table `tableId`'s element. */
const cellElement = (root: HTMLElement, tableId: string, key: string) =>
  root.querySelector(
    `[data-container-id="${CSS.escape(tableId)}"] [data-cell="${CSS.escape(key)}"]`,
  );

/** The table cell holding the caret, and the table's reading direction. */
type TableCaret = { tableId: string; cell: string; rtl: boolean };

/** The table and cell holding the DOM selection's anchor (an empty cell's virtual paragraph too), or null. */
function tableCaretAt(root: HTMLElement): TableCaret | null {
  const cell = cellElementAt(root, root.ownerDocument.getSelection()?.anchorNode ?? null);
  const key = cell?.getAttribute('data-cell');
  const tableId = cell?.closest('[data-table]')?.getAttribute('data-container-id');
  return cell && key != null && tableId ? { tableId, cell: key, rtl: isRtl(cell) } : null;
}

const sameTableCaret = (a: TableCaret | null, b: TableCaret | null) =>
  a === b || (!!a && !!b && a.tableId === b.tableId && a.cell === b.cell && a.rtl === b.rtl);

/**
 * Insert `text` at `point` carrying exactly `marks` (staged pending marks). The
 * span comes from the insert's resulting caret, not `point`: beside a void block
 * the text lands in a NEW paragraph after it.
 */
function insertWithMarks(
  doc: RichDoc,
  point: Point,
  text: string,
  marks: Mark[],
): { doc: RichDoc; selection: RichRange } {
  const inserted = insertText(doc, point, text);
  const end = inserted.selection.focus;
  const span: RichRange = {
    anchor: { blockId: end.blockId, offset: end.offset - text.length },
    focus: end,
  };
  return { doc: applyExactMarks(inserted.doc, span, marks), selection: inserted.selection };
}

/** Whether any column width changed at the stored 0.01% precision (see commitWidths). */
const widthsMoved = (a: number[], b: number[]) => b.some((w, i) => Math.abs(w - a[i]) >= 5e-5);

/**
 * Controlled rich-text editor: a contentEditable surface over the in-house engine with marks, lists, links, mentions, uploads and undo/redo.
 * @see docs/components/RichTextEditor.md
 */
export const RichTextEditor = forwardRef<HTMLDivElement, RichTextEditorProps>(
  function RichTextEditor(
    {
      value,
      onChange,
      readOnly = false,
      placeholder,
      autoFocus,
      toolbar = false,
      blockControls = false,
      mentions,
      slashMenu = false,
      autolink = true,
      pasteMarkdown = false,
      renderLink,
      renderMention,
      imageMaxHeight,
      upload,
      linkPreview,
      embeds,
      invalid = false,
      required = false,
      history = 'internal',
      onUndo: onUndoProp,
      onRedo: onRedoProp,
      canUndo: canUndoProp = false,
      canRedo: canRedoProp = false,
      onEdit,
      createBlockId,
      onSelectionChange,
      controller,
      onCompositionEnd: onCompositionEndProp,
      presence,
      syncStatus,
      uploadOwner,
      blocks,
      className,
      style,
      ...rest
    },
    ref,
  ) {
    const t = useTranslation();
    // Shared-editing hooks, read through a ref so handlers keep a stable identity.
    const external = history === 'external';
    const sync = useRef({
      external,
      onUndo: onUndoProp,
      onRedo: onRedoProp,
      onEdit,
      createBlockId,
      onSelectionChange,
      onCompositionEnd: onCompositionEndProp,
    });
    sync.current = {
      external,
      onUndo: onUndoProp,
      onRedo: onRedoProp,
      onEdit,
      createBlockId,
      onSelectionChange,
      onCompositionEnd: onCompositionEndProp,
    };
    // Ids the last commit renamed (createBlockId): an upload tracks its block by the new one.
    const renamedRef = useRef<Map<string, string> | null>(null);
    const rootRef = useRef<HTMLDivElement | null>(null);
    const isComposingRef = useRef(false);
    // Selection to restore after the next model-driven re-render.
    // `afterVoid`: a void block whose DOM caret goes AFTER its figure (voidDelete's
    // caretAfterVoid — a spot the model's single void point can't name). Bundled
    // with the selection so every path that places a caret replaces both at once:
    // a stale marker can never fire with someone else's selection. A block id, so
    // it survives a parent that copies the doc in onChange. `held`: a selection from outside the
    // editor (an outside value's kept caret, controller.setSelection) — written only while the
    // editable has focus, else held until it gets focus back (a menu / slider keeps its focus).
    const pendingSelectionRef = useRef<{
      range: RichRange;
      afterVoid: string | null;
      held?: boolean;
    } | null>(null);
    // Which committed docs had their caret after a void — keyed by the exact doc
    // object history keeps, so undo/redo restore the same side.
    const caretAfterVoidDocs = useRef(new WeakMap<RichDoc, string>());
    // Creatable container types (`blocks` prop), read by the creation paths.
    const enabled = {
      callout: blocks?.callout === true,
      toggle: blocks?.toggle === true,
      table: blocks?.table === true,
      linkCard: !!linkPreview,
      embed: !!embeds,
    };
    // Latest props for the native beforeinput listener (avoids stale closures).
    const latest = useRef({
      value,
      onChange,
      readOnly,
      enabled,
      autolink,
      pasteMarkdown,
      renderLink,
      upload,
      embeds,
    });
    latest.current = {
      value,
      onChange,
      readOnly,
      enabled,
      autolink,
      pasteMarkdown,
      renderLink,
      upload,
      embeds,
    };
    // Set by a Shift+⌘/Ctrl+V keydown: the paste that follows stays literal.
    const plainPasteRef = useRef(false);
    // The synchronous "live" doc — the doc the parent has taken, possibly ahead of
    // the last render's `value`, so several async upload settles chain off each
    // other's result instead of all reading a stale `value` (which would make the
    // last settle clobber the earlier ones). Never an edit the parent hasn't taken
    // yet (see unconfirmedRef). Re-synced to `value` each render so external
    // replacements flow in.
    const liveDocRef = useRef(value);
    liveDocRef.current = value;

    // Stable getters for the synchronously-latest doc/flags — passed to the
    // feature hooks so their handlers read current values without re-subscribing
    // or depending on `latest`'s shape (keeps the handlers' identity stable).
    const getValue = useCallback(() => latest.current.value, []);
    const getLiveDoc = useCallback(() => liveDocRef.current, []);
    const getReadOnly = useCallback(() => latest.current.readOnly, []);

    // Focus state — only consulted by `toolbar="auto"` to gate the bar's visibility.
    // Focus moving to an editor overlay (the link editor / mention menu, portaled to
    // <body>) fires a blur, so `focused` flips false there; the `showToolbar`
    // formula keeps the bar up via the overlay-open term instead.
    const [focused, setFocused] = useState(false);
    // True while any toolbar popover is open — it blurs the editable by opening,
    // which would otherwise unmount the bar and the popover with it.
    const [toolbarOverlayOpen, setToolbarOverlayOpen] = useState(false);
    const autoToolbar = toolbar === 'auto';

    // Toolbar state: the live selection (tracked via `selectionchange`) and any
    // marks staged at a collapsed caret to apply to the next typed character.
    const [selection, setSelection] = useState<RichRange | null>(null);
    const [pendingMarks, setPendingMarks] = useState<Mark[] | null>(null);
    // Mirror pending marks into a ref so the native beforeinput listener reads
    // the current value without re-subscribing.
    const pendingMarksRef = useRef<Mark[] | null>(null);
    pendingMarksRef.current = pendingMarks;
    // The collapsed caret where pending marks were staged. Used to clear them
    // when the caret moves to a different spot (vs. typing at the same point).
    const pendingAtRef = useRef<Point | null>(null);
    // The most recent NON-null editor selection. Survives focus moving into a toolbar
    // popover (e.g. the emoji/search box), where the live selection reads null. Used by
    // popover-driven inserts so they target where the caret actually was.
    const lastSelectionRef = useRef<RichRange | null>(null);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        rootRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref],
    );

    const controlsOn = blockControls && !readOnly;
    // Whether the stable `.shell` wrapper is rendered (a toolbar mode is active or
    // block controls need the anchor). The image resize handle anchors into the
    // shell, so its hover tracking + element are gated on this. Declared up here
    // (vs. near the shell render) so the image-hover effect below can depend on it.
    // Shared editing always uses it: the presence overlay and status must stay inside one root.
    const sharedChrome = presence !== undefined || syncStatus !== undefined;
    const usesShell = toolbar === true || autoToolbar || controlsOn || sharedChrome;
    // The same gate the mention menu uses — drives both `useMention`'s `enabled`
    // and the consolidated selectionchange listener's mention fan-out below.
    const mentionsEnabled = !!mentions && !readOnly;
    const shellRef = useRef<HTMLDivElement | null>(null);
    // Active block = hover wins, else the caret block (keyboard / after the mouse
    // leaves). Split so clearing hover on editor-leave never wipes the caret target.
    const [hoverBlockId, setHoverBlockId] = useState<string | null>(null);
    const [caretBlockId, setCaretBlockId] = useState<string | null>(null);
    const activeBlockId = hoverBlockId ?? caretBlockId;
    // The code block holding the caret (drives the language picker), plus the last
    // selection seen in it — restored when a pick commits (the picker holds focus).
    const [codeBlockId, setCodeBlockId] = useState<string | null>(null);
    const codeSelRef = useRef<RichRange | null>(null);
    // The table cell holding the caret (drives the table toolbar), plus the last
    // selection seen in a table — the toolbar's actions run against them while it
    // holds focus (the live selection then reads null).
    const [tableCaret, setTableCaret] = useState<TableCaret | null>(null);
    const tableBarRef = useRef<HTMLDivElement | null>(null);
    // The paste chooser (DS-98/105): open on the paragraph a lone URL was just pasted
    // into, while that paragraph still holds exactly the pasted link and the caret.
    const [pasteChooser, setPasteChooser] = useState<{
      blockId: string;
      /** The paragraph as pasted (type + inlines with marks): any change closes the chooser. */
      shape: string;
      card: boolean;
      embed: boolean;
      rtl: boolean;
    } | null>(null);
    const pasteBarRef = useRef<HTMLDivElement | null>(null);
    // Set each render (it reads the latest props); the paste handler calls it.
    const onUrlPastedRef = useRef<(block: Block, href: string) => void>(() => {});
    // useLinkPreview's `request`, for the paste handler (declared before it).
    const requestPreviewRef = useRef<(blockId: string, href: string) => void>(() => {});
    const tableSelRef = useRef<RichRange | null>(null);
    // Column-resize drag preview: the widths shown (not committed) mid-drag.
    const [tablePreview, setTablePreview] = useState<{
      tableId: string;
      widths: Record<string, number>;
    } | null>(null);
    // The table cell rectangle (DS-97): editor state, never stored nor a DOM range
    // (the DOM caret sits collapsed at its focus cell's end — `cellCaretRef`; the
    // selection moving off it drops the rectangle). Ref for handlers, state to render.
    const cellSelRef = useRef<CellSelection | null>(null);
    const [cellSel, setCellSelState] = useState<CellSelection | null>(null);
    const cellCaretRef = useRef<{ node: Node | null; offset: number } | null>(null);
    // True while a pointer drag across cells is selecting them.
    const cellDragRef = useRef(false);
    // The DOM selection a rectangle started from: shrinking back to one cell restores it.
    const preRectRef = useRef<{ a: Node; ao: number; f: Node; fo: number } | null>(null);
    // Dropping a rectangle (any path) forgets its start selection, so a later one
    // (a drag sets none: it falls back to its anchor cell) never restores a stale one.
    const setCellSel = useCallback((next: CellSelection | null) => {
      if (!next) preRectRef.current = null;
      cellSelRef.current = next;
      setCellSelState(next);
    }, []);
    // Set the rectangle (one cell = none) and park the caret at the end of its focus cell.
    const selectCells = useCallback(
      (next: CellSelection | null) => {
        const root = rootRef.current;
        const one = next && next.anchor === next.focus;
        const s0 = root?.ownerDocument.getSelection();
        if (!cellSelRef.current && next && !one)
          preRectRef.current = s0?.anchorNode
            ? { a: s0.anchorNode, ao: s0.anchorOffset, f: s0.focusNode!, fo: s0.focusOffset }
            : null;
        const shrunk = one && !!cellSelRef.current;
        const pre = preRectRef.current;
        setCellSel(one ? null : next);
        if (shrunk && root && next) {
          // Back to one cell: the selection it started from, else the anchor cell's end.
          if (pre && root.contains(pre.a) && root.contains(pre.f))
            s0?.setBaseAndExtent(pre.a, pre.ao, pre.f, pre.fo);
          else {
            const a = cellElement(root, next.tableId, next.anchor);
            if (a) caretToCell(root, latest.current.value, a, true);
          }
          return;
        }
        const el = root && next ? cellElement(root, next.tableId, next.focus) : null;
        if (!root || !el || one) return;
        caretToCell(root, latest.current.value, el, true);
        const s = root.ownerDocument.getSelection();
        cellCaretRef.current = { node: s?.anchorNode ?? null, offset: s?.anchorOffset ?? 0 };
      },
      [setCellSel],
    );
    // Escape arms this; the next Tab is then left to the browser (focus moves out).
    // Ref for the keydown handler, state for the floating-surface registration below.
    const escapeTabRef = useRef(false);
    const [escapeArmed, setEscapeArmedState] = useState(false);
    const setEscapeArmed = useCallback((armed: boolean) => {
      escapeTabRef.current = armed;
      setEscapeArmedState(armed);
    }, []);
    const [editableFocused, setEditableFocused] = useState(false);
    const [caretInList, setCaretInList] = useState(false);
    // While the focused caret sits in a code block or list item (where Tab is
    // captured), the first Escape is the editor's (it arms Tab-out), so register as a
    // floating surface: a host Modal/Drawer yields that press and closes on the next one.
    useFloatingSurface(
      (editableFocused && (codeBlockId != null || caretInList) && !escapeArmed && !readOnly) ||
        cellSel != null,
    );
    const [blockMenuOpen, setBlockMenuOpen] = useState(false);
    // Mirror the open state into a ref so the hover listener can read it without
    // re-subscribing: while the menu is open, hovering another block must NOT move
    // the active block (the menu's actions are bound to it — moving it would make
    // a click act on the wrong block).
    const blockMenuOpenRef = useRef(false);
    blockMenuOpenRef.current = blockMenuOpen;
    // Set by RichTextBlockControls' onDraggingChange. While a block drag is in
    // progress the active block must not change (it IS the block being dragged), so
    // the hover handlers below read this ref and bail — mirroring blockMenuOpenRef.
    const draggingRef = useRef(false);
    // Stable setter for draggingRef — passed to the image resizer so its memoized
    // shell doesn't re-render every keystroke on a fresh inline lambda. Used by the
    // resizer's OWN drag: it sets draggingRef only (NOT blockDragging), so a resize
    // never hides the handle mid-drag.
    const setDragging = useCallback((d: boolean) => {
      draggingRef.current = d;
    }, []);
    // The previewable image currently under the pointer → the resize-handle target.
    // Tracked independently of blockControls/upload/active-block so the handle shows
    // for ANY previewable image on hover (see the image-hover effect below).
    const [hoveredImageId, setHoveredImageId] = useState<string | null>(null);
    // True while a blockControls reorder drag is in flight. Hides the image resize
    // handle (it can't follow the block's in-place reflow); it reappears at the drop.
    const [blockDragging, setBlockDragging] = useState(false);
    // Block-drag report (passed to RichTextBlockControls): set draggingRef so the
    // hover/caret tracking bails AND set blockDragging so the image handle hides.
    // Separate from setDragging (which the resizer's own drag uses) on purpose.
    const onBlockDraggingChange = useCallback((d: boolean) => {
      draggingRef.current = d;
      setBlockDragging(d);
    }, []);

    // Resolve the [data-block-id] of the block element containing a DOM node.
    const blockIdFromNode = useCallback((node: Node | null): string | null => {
      let el: HTMLElement | null =
        node instanceof HTMLElement ? node : (node?.parentElement ?? null);
      while (el && el !== rootRef.current) {
        if (el.hasAttribute('data-block-id')) return el.getAttribute('data-block-id');
        el = el.parentElement;
      }
      return null; // reached the root (or ran out of ancestors) — no block
    }, []);

    // Resolve the [data-block-id] of the previewable-image FIGURE containing a DOM
    // node, or null. A previewable image renders `<figure data-block-id><img></figure>`;
    // a non-preview file chip renders `<figure data-block-id><a></figure>` — so a
    // figure that contains an <img> = a previewable image. DOM-based (no `value`
    // dep), so it stays stable; the editor re-validates the id against the model.
    const imageFigureIdAt = useCallback((node: Node | null): string | null => {
      let el: HTMLElement | null =
        node instanceof HTMLElement ? node : (node?.parentElement ?? null);
      while (el && el !== rootRef.current) {
        if (
          el.tagName === 'FIGURE' &&
          el.hasAttribute('data-block-id') &&
          // An attachment's image, or a rendered embed's box — never a link card's thumbnail.
          el.querySelector(':scope[data-attachment] img, :scope > [data-embed-box]')
        ) {
          return el.getAttribute('data-block-id');
        }
        el = el.parentElement;
      }
      return null;
    }, []);

    // The block whose vertical band contains viewport-y `clientY`, or null. Used to
    // resolve a hover over the gutter/padding column (where there is no block element
    // under the pointer) to the row beside it. Block elements are in document order =
    // top-to-bottom, so we can stop once a block starts below the pointer; among the
    // blocks that contain the pointer the LAST in document order is the deepest (a
    // nested list item comes after — and sits inside — its parent; a callout or
    // toggle child comes after its container, whose wrapper carries no block id),
    // matching how a direct hover resolves to the innermost block. Blocks in a
    // closed toggle body measure as an all-zero rect and never match. Reads a layout rect per block up
    // to the pointer's row — an accepted cost: the caller only invokes this for the
    // narrow no-block-under-pointer case (the gutter/padding column), never the hot
    // text-hover path, so there's no need to cache rects or rAF-throttle.
    const blockAtPointerY = useCallback((root: HTMLElement, clientY: number): string | null => {
      let found: string | null = null;
      // Container wrappers count too, so a callout's padding band resolves to it.
      for (const el of root.querySelectorAll<HTMLElement>('[data-block-id], [data-container-id]')) {
        const box = el.getBoundingClientRect();
        if (box.top > clientY) break;
        if (clientY <= box.bottom)
          found = el.getAttribute('data-block-id') ?? el.getAttribute('data-container-id');
      }
      return found;
    }, []);

    const historyRef = useRef<History>(historyReset({ doc: value, selection: null }));
    // Timestamp of the last ⌘Z/⌘⇧Z/⌘Y keydown — lets the beforeinput net skip the
    // historyUndo/historyRedo event that a keydown ALSO emits (already handled),
    // while still honoring a menu/trackpad undo that emits no keydown.
    const historyKeyAtRef = useRef(0);
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const syncHistoryFlags = useCallback(() => {
      setCanUndo(historyCanUndo(historyRef.current));
      setCanRedo(historyCanRedo(historyRef.current));
    }, []);

    // The last doc handed to onChange that `value` hasn't become yet, with the
    // history to restore if it never does. flushSync renders a synchronously-
    // accepting parent before onChange returns, so most edits never land here;
    // one that does was either REJECTED or is still on its way (a parent storing
    // it in startTransition / useDeferredValue — tolerated for a single edit,
    // discouraged; see the docs). Resolved by whichever comes
    // first: that doc arriving as `value` (accepted late — keep everything), a
    // different `value` arriving (rejected — the layout effect drops its pending
    // caret), or the next edit / undo / settle (reconcile() rolls its history
    // entry back). Meanwhile the live doc stays the SHOWN one, so async upload
    // settles never build on an edit the parent may have refused.
    const unconfirmedRef = useRef<{ doc: RichDoc; prevHistory: History } | null>(null);
    // The last doc this editor handed to onChange: coming back as `value`, it is the editor's own
    // edit, not an outside one (history="external" keeps the caret only for outside values).
    const emittedRef = useRef<RichDoc | null>(null);

    // Toggle open state: per view, never in the doc (a sync layer must not share
    // it). Each toggle's starting state is fixed the first time this editor
    // sees it — open when one of this editor's own edits created it (marked in
    // `emit`, by id, so a consumer that re-derives `value` keeps it), else its
    // `defaultOpen` (initial value, a peer); clicks override it.
    const toggleDefaultsRef = useRef(new Map<string, boolean>());
    const [toggleOpenState, setToggleOpenState] = useState<ReadonlyMap<string, boolean>>(
      () => new Map(),
    );
    const toggleOpenRef = useRef(toggleOpenState);
    toggleOpenRef.current = toggleOpenState;
    const isToggleOpen = useCallback(
      (id: string) => toggleOpenState.get(id) ?? toggleDefaultsRef.current.get(id) ?? true,
      [toggleOpenState],
    );
    // The same, read through refs (for event handlers).
    const toggleOpenNow = useCallback(
      (id: string) => toggleOpenRef.current.get(id) ?? toggleDefaultsRef.current.get(id) ?? true,
      [],
    );
    // Open every closed toggle around `blockId` so a caret placed there is visible
    // (Enter at the end of a closed toggle's summary goes into its body).
    const revealBlock = useCallback(
      (doc: RichDoc, blockId: string) => {
        const closed = parentChain(doc, blockId).filter((id) => !toggleOpenNow(id));
        if (closed.length === 0) return;
        setToggleOpenState((m) => {
          const next = new Map(m);
          for (const id of closed) next.set(id, true);
          return next;
        });
      },
      [toggleOpenNow],
    );

    // Every commit path calls this FIRST — before writing pendingSelectionRef —
    // since a rollback also drops the refused edit's pending caret.
    const reconcile = useCallback(() => {
      const u = unconfirmedRef.current;
      unconfirmedRef.current = null;
      if (u && latest.current.value !== u.doc) {
        historyRef.current = u.prevHistory;
        syncHistoryFlags();
        // Its caret too — a caller that returns early (an empty undo/redo) would
        // otherwise leave it for some unrelated re-render to write.
        pendingSelectionRef.current = null;
      }
    }, [syncHistoryFlags]);

    const emit = useCallback((doc: RichDoc, prevHistory: History) => {
      const before = latest.current.value;
      // Toggles this edit created (incl. an undo bringing one back) start open.
      const had = new Set(before.blocks.filter((b) => b.type === 'toggle').map((b) => b.id));
      for (const b of doc.blocks)
        if (b.type === 'toggle' && !had.has(b.id) && !toggleDefaultsRef.current.has(b.id))
          toggleDefaultsRef.current.set(b.id, true);
      liveDocRef.current = doc;
      emittedRef.current = doc;
      try {
        flushSync(() => latest.current.onChange(doc));
      } finally {
        // `finally`: an onChange that throws counts as not (yet) accepted too.
        if (latest.current.value === before) {
          unconfirmedRef.current = { doc, prevHistory };
          liveDocRef.current = before;
        }
      }
    }, []);

    const commit = useCallback(
      (
        edit: { doc: RichDoc; selection: RichRange },
        kind: EditKind = 'other',
        options?: {
          /**
           * Keep the DOM selection as-is — do NOT writeSelection on the re-render.
           * Used by edits applied from a floating UI that owns focus (e.g. the ⠿
           * block-color submenu): writing `result.selection` would both yank focus
           * out of the open menu and visibly select the whole block. `result.selection`
           * is still recorded in history so undo lands somewhere sensible.
           */
          keepSelection?: boolean;
          /** Place the DOM caret AFTER this void block's figure on the re-render. */
          caretAfterVoid?: string;
          /** Its own undo step: never merged into the same-kind step before it. */
          ownStep?: boolean;
        },
      ) => {
        // No-op transforms (e.g. Backspace at the very start of the document)
        // return the SAME doc reference — skip so we don't fire onChange or leave a
        // stale pending selection that React would never consume (no re-render).
        if (edit.doc === latest.current.value) return;
        const { createBlockId: newId, external: ext, onEdit: report } = sync.current;
        let result = edit;
        let afterVoid = options?.caretAfterVoid ?? null;
        renamedRef.current = null;
        if (newId) {
          const r = renameNewBlocks(edit, [latest.current.value, liveDocRef.current], newId);
          result = r;
          renamedRef.current = r.renamed;
          if (afterVoid) afterVoid = r.renamed?.get(afterVoid) ?? afterVoid;
        }
        if (afterVoid) caretAfterVoidDocs.current.set(result.doc, afterVoid);
        reconcile();
        const prevHistory = historyRef.current;
        if (!ext) {
          if (options?.ownStep) historyRef.current = { ...historyRef.current, lastKind: null };
          historyRef.current = historyRecord(
            historyRef.current,
            { doc: result.doc, selection: result.selection },
            kind,
            Date.now(),
          );
          syncHistoryFlags();
        } else {
          // No entry, but keep `present` current so the layout effect never takes this doc for
          // an outside replacement (it would recompute the mention menu from a stale selection).
          historyRef.current = {
            ...historyRef.current,
            present: { doc: result.doc, selection: result.selection },
          };
        }
        // Before the caret below is pending: getSelection() there is the pre-edit selection.
        report?.({ kind });
        // Any edit ends a cell rectangle (after onEdit, which still sees it as the selection).
        setCellSel(null);
        // Every commit path writes pendingSelectionRef (null = "place no caret on
        // this render"), so a pending selection left by a commit the parent
        // rejected can never fire on a later, unrelated render.
        // keepSelection keeps a held caret (outside value / setSelection) for when focus returns.
        pendingSelectionRef.current = options?.keepSelection
          ? pendingSelectionRef.current?.held
            ? pendingSelectionRef.current
            : null
          : { range: result.selection, afterVoid };
        emit(result.doc, prevHistory);
      },
      [syncHistoryFlags, emit, reconcile, setCellSel],
    );

    // Live-resize commit path for attachment width drags (used by
    // useAttachmentConfig's onConfigWidth and the image resizer). Records ONE
    // coalescing 'resize' history entry per drag (whole drag = one undo step),
    // clears the pending selection so no caret is placed (the slider/handle keeps
    // focus mid-drag — a writeSelection into the editable would yank it), and chains off
    // `liveDocRef` so rapid moves before a re-render stack on each other. The
    // no-op guard skips an unchanged doc (same width). This stays in the editor
    // so the history coupling is isolated from the hook.
    const commitResizeLive = useCallback(
      (doc: RichDoc) => {
        if (doc === liveDocRef.current) return;
        reconcile();
        sync.current.onEdit?.({ kind: 'resize' });
        pendingSelectionRef.current = null; // the slider/handle keeps focus
        const prevHistory = historyRef.current;
        if (!sync.current.external) {
          historyRef.current = historyRecord(
            historyRef.current,
            { doc, selection: historyRef.current.present.selection },
            'resize',
            Date.now(),
          );
          syncHistoryFlags();
        } else {
          historyRef.current = {
            ...historyRef.current,
            present: { ...historyRef.current.present, doc },
          };
        }
        emit(doc, prevHistory);
      },
      [syncHistoryFlags, emit, reconcile],
    );

    // Like commit, but records NO history entry — used for async upload settles so
    // Undo never steps through an upload resolving. Preserves the caret across the
    // model-driven re-render by re-pinning the current selection (or placing none
    // when the selection is outside the editor), and keeps the
    // history's `present` snapshot in sync with the new doc (without pushing a
    // past/future entry) so the layout effect's `value !== present.doc` external-
    // replacement heuristic doesn't mistake a settle for a doc swap and reset undo.
    const commitSilent = useCallback(
      (settled: RichDoc) => {
        if (settled === latest.current.value) return;
        let doc = settled;
        // A removal that empties the doc creates its fresh paragraph here.
        const newId = sync.current.createBlockId;
        if (newId) {
          const p = { blockId: doc.blocks[0].id, offset: 0 };
          doc = renameNewBlocks(
            { doc, selection: { anchor: p, focus: p } },
            [latest.current.value, liveDocRef.current],
            newId,
          ).doc;
        }
        reconcile();
        sync.current.onEdit?.({ kind: 'silent' });
        const root = rootRef.current;
        // A held caret stays; otherwise re-pin the DOM one, held while focus is elsewhere (a menu).
        const held = pendingSelectionRef.current?.held ? pendingSelectionRef.current : null;
        const sel = held?.range ?? (root ? readSelection(root) : null);
        pendingSelectionRef.current =
          held ??
          (sel && {
            range: sel,
            afterVoid: null,
            held: !root?.contains(root.ownerDocument.activeElement),
          });
        const prevHistory = historyRef.current;
        historyRef.current = {
          ...historyRef.current,
          present: { doc, selection: sel ?? historyRef.current.present.selection },
        };
        emit(doc, prevHistory);
      },
      [emit, reconcile],
    );

    const uploadOn = !!upload && !readOnly;
    // A failure usually lands while the user keeps typing elsewhere in the doc,
    // so the block's visible text alone is never heard: announce it (Hard rule 10).
    const [uploadFailure, setUploadFailure] = useState<{ name: string; reason?: string } | null>(
      null,
    );
    const uploader = useUpload({
      config: upload ?? { onUpload: async () => ({ url: '' }) },
      getValue: () => liveDocRef.current,
      applyInsert: (doc) => {
        const root = rootRef.current;
        const sel = (root ? readSelection(root) : null) ?? {
          anchor: { blockId: liveDocRef.current.blocks[0].id, offset: 0 },
          focus: { blockId: liveDocRef.current.blocks[0].id, offset: 0 },
        };
        commit({ doc, selection: sel }, 'other');
      },
      applySettle: commitSilent,
      resolveId: (id) => renamedRef.current?.get(id) ?? id,
      getCaret: () =>
        (rootRef.current ? readSelection(rootRef.current)?.anchor : undefined) ?? {
          blockId: liveDocRef.current.blocks[0].id,
          offset: 0,
        },
      // Cap a freshly-uploaded image's initial width to the editor content width
      // (mirrors the resizer's maxWidth measurement). `0` when unmounted → no cap.
      getContentWidth: () => rootRef.current?.getBoundingClientRect().width ?? 0,
      onFailureChange: setUploadFailure,
    });
    // The paste/click handlers close over a stale `uploader`; mirror it in a ref so
    // we read the current one without re-subscribing the native paste listener.
    const uploaderRef = useRef(uploader);
    uploaderRef.current = uploader;
    // The toolbar's Add-file button clicks this; the input is rendered by the shell.
    const uploadInputRef = useRef<HTMLInputElement>(null);

    // Drop any caret-staged pending mark — the doc + caret are about to change,
    // so a mark staged at the old caret must not bleed into the next typed text.
    const clearPendingMarks = useCallback(() => {
      setPendingMarks(null);
      pendingMarksRef.current = null; // ahead of the re-render, for same-tick events
      pendingAtRef.current = null;
    }, []);

    // Consume the staged pending marks if they were staged at `point`; marks staged
    // anywhere else are dropped. The selectionchange cleanup runs only with a
    // toolbar, so a keyboard-only editor relies on this to keep a ⌘B staged
    // elsewhere from leaking into text typed here.
    const takePendingAt = useCallback(
      (point: Point): Mark[] | null => {
        const pend = pendingMarksRef.current;
        const at = pendingAtRef.current;
        if (!pend) return null;
        clearPendingMarks();
        return at && at.blockId === point.blockId && at.offset === point.offset ? pend : null;
      },
      [clearPendingMarks],
    );

    // A voidDelete result that only moves the caret returns the SAME doc, which
    // commit() skips as a no-op — apply its selection directly instead.
    const applyVoidDelete = useCallback(
      (result: ReturnType<typeof voidDelete>) => {
        if (!result) return;
        if (result.doc === latest.current.value) {
          if (rootRef.current) writeSelection(rootRef.current, result.selection);
          return;
        }
        commit(result, 'delete', {
          caretAfterVoid: result.caretAfterVoid ? result.selection.anchor.blockId : undefined,
        });
      },
      [commit],
    );

    const onUndo = useCallback(() => {
      setCellSel(null);
      if (sync.current.external) {
        clearPendingMarks();
        return sync.current.onUndo?.();
      }
      reconcile();
      const h = historyRef.current;
      if (!historyCanUndo(h)) return;
      const next = historyUndo(h);
      historyRef.current = next;
      syncHistoryFlags();
      clearPendingMarks();
      pendingSelectionRef.current = next.present.selection && {
        range: next.present.selection,
        afterVoid: caretAfterVoidDocs.current.get(next.present.doc) ?? null,
      };
      emit(next.present.doc, h);
    }, [syncHistoryFlags, clearPendingMarks, emit, reconcile, setCellSel]);

    const onRedo = useCallback(() => {
      setCellSel(null);
      if (sync.current.external) {
        clearPendingMarks();
        return sync.current.onRedo?.();
      }
      reconcile();
      const h = historyRef.current;
      if (!historyCanRedo(h)) return;
      const next = historyRedo(h);
      historyRef.current = next;
      syncHistoryFlags();
      clearPendingMarks();
      pendingSelectionRef.current = next.present.selection && {
        range: next.present.selection,
        afterVoid: caretAfterVoidDocs.current.get(next.present.doc) ?? null,
      };
      emit(next.present.doc, h);
    }, [syncHistoryFlags, clearPendingMarks, emit, reconcile, setCellSel]);

    const insertMentionItem = useCallback(
      (
        blockId: string,
        range: { from: number; to: number },
        trigger: string,
        item: MentionItem,
      ) => {
        commit(insertMention(latest.current.value, blockId, range, trigger, item), 'other');
        clearPendingMarks();
      },
      [commit, clearPendingMarks],
    );

    const mention = useMention({
      enabled: mentionsEnabled,
      rootRef,
      doc: value,
      trigger: mentions?.trigger ?? '@',
      onQuery: mentions?.onQuery,
      onInsert: insertMentionItem,
    });
    const recomputeMention = mention.recompute;

    // `/` insert menu. Items rebuild when the prop/locale/upload change (cheap).
    const slashOn = !!slashMenu && !readOnly;
    const slashItems = useMemo(() => {
      const defaults = defaultSlashItems({
        t,
        hasUpload: !!upload,
        containers: { callout: enabled.callout, toggle: enabled.toggle, table: enabled.table },
      });
      return typeof slashMenu === 'object' && slashMenu.items
        ? slashMenu.items(defaults)
        : defaults;
    }, [slashMenu, t, upload, enabled.callout, enabled.toggle, enabled.table]);
    // Open the upload picker; `image` narrows the dialog to images unless `upload.accept` is set.
    const openPicker = useCallback((kind?: 'image' | 'file') => {
      const input = uploadInputRef.current;
      if (!input) return;
      const accept = latest.current.upload?.accept;
      input.accept = accept ?? (kind === 'image' ? 'image/*' : '');
      input.click();
    }, []);
    const runSlashItem = useCallback(
      (blockId: string, range: { from: number; to: number }, item: SlashItem) => {
        const { result, upload: kind } = applySlashItem(
          latest.current.value,
          { blockId, ...range, enabled: latest.current.enabled },
          item,
        );
        commit(result, 'other');
        clearPendingMarks();
        if (kind) openPicker(kind);
      },
      [commit, clearPendingMarks, openPicker],
    );
    const slash = useSlashMenu({
      enabled: slashOn,
      rootRef,
      doc: value,
      items: slashItems,
      isComposing: () => isComposingRef.current,
      onRun: runSlashItem,
    });
    const recomputeSlash = slash.recompute;
    const slashEmptyId = `${slash.listboxId}-empty`;
    // The open menu; slash wins. Both can open only with `mentions.trigger: '/'`
    // plus `slashMenu` — unsupported, the docs anti-pattern covers it.
    const triggerAria = slash.open
      ? { controls: slash.listboxId, active: slash.activeOptionId ?? slashEmptyId }
      : mention.open
        ? { controls: mention.listboxId, active: mention.activeOptionId }
        : null;

    // Shared by the keyboard shortcut and the toolbar: with a collapsed caret,
    // stage a pending mark for the next typed text (remembering where); with a
    // selection, toggle the mark over it now.
    const stageOrToggleMark = useCallback(
      (range: RichRange, mark: Mark) => {
        // Inline code excludes these marks: a no-op where everything is code.
        if (
          CODE_EXCLUDED_MARKS.includes(mark.type) &&
          deriveActiveMarks(latest.current.value, range, pendingMarksRef.current).includes('code')
        )
          return;
        if (isCollapsed(range)) {
          pendingAtRef.current = range.anchor;
          setPendingMarks((prev) => {
            const next = toggleInList(
              prev ?? marksForTypedText(latest.current.value, range.anchor),
              mark,
            );
            return mark.type === 'code' && hasMark(next, 'code')
              ? next.filter((m) => !CODE_EXCLUDED_MARKS.includes(m.type))
              : next;
          });
        } else {
          commit(runToggleMark(latest.current.value, range, mark));
        }
      },
      [commit],
    );

    // Color sibling of stageOrToggleMark: with a collapsed caret, stage the color
    // as a pending mark for the next typed text (replacing any pending color of the
    // same type, or clearing it when `key` is null); with a selection, set it now.
    const stageOrSetColor = useCallback(
      (range: RichRange, type: 'textColor' | 'bgColor', key: string | null) => {
        if (isCollapsed(range)) {
          pendingAtRef.current = range.anchor;
          setPendingMarks((prev) => {
            const base = (prev ?? marksForTypedText(latest.current.value, range.anchor)).filter(
              (m) => m.type !== type,
            );
            return key ? [...base, { type, color: key }] : base;
          });
        } else {
          // setColorMark returns a bare RichDoc (a color change never moves the
          // caret), so wrap it for commit and keep the existing selection.
          commit({ doc: setColorMark(latest.current.value, range, type, key), selection: range });
        }
      },
      [commit],
    );

    // Toolbar color dispatch — read the live selection (falling back to the most
    // recent one, which survives the Popover stealing focus) and route through the
    // shared color path, then restore focus so typing continues after the pick.
    const onSetColor = useCallback(
      (type: 'textColor' | 'bgColor', key: string | null) => {
        const root = rootRef.current;
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (range) {
          stageOrSetColor(range, type, key);
          root?.focus();
        }
      },
      [stageOrSetColor],
    );

    // Link editor: open-state + apply/remove/cancel handlers (see useLinkEditor).
    // The toolbar's `linkActive` derivation and the `<RichTextLinkEditor>` render
    // stay in this file — they need the live selection / render scope.
    const { linkEditor, openLinkEditor, onLinkApply, onLinkRemove, onLinkCancel } = useLinkEditor({
      rootRef,
      commit,
      getValue,
      getReadOnly,
    });

    // Restore the caret/selection after a model-driven re-render.
    // The `value` the layout effect last saw — it also re-runs on mentions/readOnly
    // changes, which must not be mistaken for a new value arriving.
    const seenValueRef = useRef(value);
    // history="external": the selection before an OUTSIDE value replaces the DOM, kept through
    // its render. Read during render because that is the last moment the DOM still shows the
    // previous doc (the layout effect runs after React rewrote it; hooks have no
    // getSnapshotBeforeUpdate). Tagged with the value it was read for, so a read from a render
    // React discarded never stands in for a later value. Never for the editor's own emitted doc:
    // a commit that places no caret (block-colour submenu, image width drag) must not get one
    // written back, which would pull focus out of the menu / slider.
    const keptSelectionRef = useRef<{ value: RichDoc; range: RichRange } | null>(null);
    if (
      external &&
      value !== seenValueRef.current &&
      value !== emittedRef.current &&
      !pendingSelectionRef.current &&
      !isComposingRef.current &&
      rootRef.current
    ) {
      const range = readSelection(rootRef.current);
      keptSelectionRef.current = range && { value, range };
    }
    useLayoutEffect(() => {
      const prevValue = seenValueRef.current;
      const valueChanged = value !== prevValue;
      seenValueRef.current = value;
      const kept =
        keptSelectionRef.current?.value === value ? keptSelectionRef.current.range : null;
      keptSelectionRef.current = null;
      // External value replacement (parent sets a wholly different doc) — reset
      // history so Undo can't travel back into the old document's timeline. Only
      // when `value` actually changed: during a pending (unconfirmed) edit,
      // present.doc runs ahead of an unchanged value. With history="external" an
      // outside value is the sync layer's: no history to reset.
      if (valueChanged && value !== historyRef.current.present.doc) {
        if (!external) {
          historyRef.current = historyReset({ doc: value, selection: null });
          syncHistoryFlags();
        }
        // A programmatic value swap fires no user `selectionchange`, so the
        // consolidated listener below never re-runs the mention menu for it.
        // Recompute here so an external swap updates/closes the menu. Internal
        // commits keep `present.doc === value`, so they DON'T reach this branch —
        // no per-keystroke double-recompute is reintroduced.
        if (mentionsEnabled) {
          const r = rootRef.current;
          recomputeMention(r ? readSelection(r) : null);
        }
      }
      const root = rootRef.current;
      // A pending edit's doc arriving late = accepted (keep its caret); any OTHER
      // value arriving first = it was rejected, so its caret must not fire here.
      const unconfirmed = unconfirmedRef.current;
      if (unconfirmed && valueChanged) {
        // history="external": not a rejection — the edit's caret is clamped below.
        if (value !== unconfirmed.doc && !external) pendingSelectionRef.current = null;
        unconfirmedRef.current = null;
      }
      let pending = pendingSelectionRef.current;
      if (!pending && kept && valueChanged) pending = { range: kept, afterVoid: null, held: true };
      if (pending && (external || pending.held) && valueChanged)
        pending = {
          ...pending,
          range: clampRange(pending.range, value, [prevValue, emittedRef.current ?? prevValue]),
        };
      // Not while an edit is still awaiting acceptance: its caret belongs to a doc
      // the DOM doesn't show yet (written once that value arrives, or dropped).
      if (root && pending && !unconfirmedRef.current) {
        // Focus is in a menu / slider (the DOM selection still sits in the editable): writing
        // the selection would pull focus out of it. Hold it until the editable is focused.
        if (pending.held && !root.contains(root.ownerDocument.activeElement)) {
          pendingSelectionRef.current = pending;
          return;
        }
        pendingSelectionRef.current = null;
        revealBlock(value, pending.range.focus.blockId);
        placeCaret(root, pending);
      }
    }, [value, syncHistoryFlags, mentionsEnabled, recomputeMention, external, revealBlock]);

    // Native beforeinput (React's onBeforeInput is NOT the modern beforeinput —
    // it's a legacy textInput polyfill that carries no `inputType`).
    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const onBeforeInput = (e: InputEvent) => {
        const { value: doc, readOnly: ro, autolink: autolinkOn, renderLink: rl } = latest.current;
        if (ro || isComposingRef.current) return;
        // Undo/redo via beforeinput. Always preventDefault so the browser's native
        // contentEditable undo never mutates the DOM under the controlled model.
        // A ⌘Z/⌘⇧Z/⌘Y keydown ALSO emits a paired historyUndo/historyRedo here —
        // the keydown handler already ran onUndo/onRedo, so skip that one (within a
        // short window of the keydown). A menu/trackpad undo emits no keydown, so it
        // falls through and is honored here.
        if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
          e.preventDefault();
          if (Date.now() - historyKeyAtRef.current < 100) return;
          if (e.inputType === 'historyUndo') onUndo();
          else onRedo();
          return;
        }
        const range = readSelection(root);
        if (!range) {
          // An empty container's virtual paragraph: typing (or a native
          // paste / drop of text) creates its first child.
          const box = emptyContainerAtSelection(root);
          const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? null;
          if (
            box &&
            text &&
            /^insert(Text|ReplacementText|FromPaste|FromDrop)$/.test(e.inputType)
          ) {
            e.preventDefault();
            const typed = typeIntoEmptyContainer(doc, box, text);
            if (typed) commit(typed, e.inputType.startsWith('insertFrom') ? 'other' : 'type');
            return;
          }
          // In an empty table cell, Enter makes the cell's first two blocks (it
          // stays in the cell); Backspace does nothing (cells never merge).
          if (box?.cell !== undefined && /^(insertParagraph|insertLineBreak)$/.test(e.inputType)) {
            e.preventDefault();
            const m = withEmptyChild(doc, box);
            const split = m && applyInput(m.doc, m.range, e.inputType, null);
            if (split) commit(split, 'other');
            return;
          }
          // Enter there leaves the container (a paragraph after it); Backspace
          // removes it (an empty callout leaves an empty paragraph behind).
          if (
            box?.cell === undefined &&
            box &&
            /^(insertParagraph|delete(Content|Word)Backward)$/.test(e.inputType)
          ) {
            e.preventDefault();
            commit(
              e.inputType === 'insertParagraph'
                ? runExitContainer(doc, box.id)
                : runUnwrap(doc, box.id),
              'other',
            );
            return;
          }
          // Unmappable selection: never cede an editing input to the browser —
          // an un-prevented default insert/delete mutates the contentEditable
          // DOM outside the model (permanent DOM/model divergence, #321). A
          // dropped keystroke is recoverable; a future resolver bug surfaces
          // as dropped keystrokes instead of DOM corruption — acceptable.
          if (e.inputType.startsWith('insert') || e.inputType.startsWith('delete'))
            e.preventDefault();
          return;
        }
        // Markdown block input rules: a marker + space at the start of a paragraph
        // converts the block (e.g. "# " → heading, "- " → bullet); Enter in a
        // paragraph holding only "---" inserts a divider. The trigger is consumed;
        // one commit → one undo step (⌘Z reverts the conversion).
        const ruleTrigger =
          e.inputType === 'insertText' && e.data === ' '
            ? ' '
            : e.inputType === 'insertParagraph'
              ? 'Enter'
              : null;
        if (ruleTrigger && isCollapsed(range)) {
          const block = doc.blocks.find((b) => b.id === range.anchor.blockId);
          const text = block ? runsText(block.inlines) : '';
          // Enter fires only with nothing after the caret ("---" alone in the block).
          if (block && (ruleTrigger === ' ' || range.anchor.offset === text.length)) {
            const before = text.slice(0, range.anchor.offset);
            const match = matchBlockRule(block.type, before, ruleTrigger, latest.current.enabled);
            const applied = match && applyBlockRule(doc, block.id, match);
            // A refused rule (same doc) lets the key through as typed text.
            if (applied && applied.doc !== doc) {
              e.preventDefault();
              clearPendingMarks();
              commit(applied, 'other');
              return;
            }
          }
        }
        // Inline code: a closing backtick after `text converts it (backticks dropped)
        // as one undo step. Typing then continues outside the code.
        if (e.inputType === 'insertText' && e.data === '`' && isCollapsed(range)) {
          const m = matchInlineCodeAt(doc, range.anchor);
          if (m) {
            e.preventDefault();
            const r = applyInlineCode(doc, range.anchor, m);
            commit(r, 'other');
            pendingAtRef.current = r.selection.anchor;
            setPendingMarks(withoutMark(marksForTypedText(r.doc, r.selection.anchor), 'code'));
            return;
          }
        }
        // Autolink on type: typing a space after a URL links the URL AND inserts the
        // space — both in one commit (one undo step). `applyTypeAutolink` inserts the
        // boundary first (so it stays OUTSIDE the link) and links only the URL. Skips
        // when the caret is already inside a link.
        if (
          autolinkOn !== false &&
          e.inputType === 'insertText' &&
          e.data === ' ' &&
          isCollapsed(range)
        ) {
          const linked = applyTypeAutolink(doc, range.anchor, e.data);
          if (linked) {
            e.preventDefault();
            clearPendingMarks();
            commit(linked, 'type');
            return;
          }
        }
        // Atomic delete: a Backspace just after (or Delete just before) a link that
        // `renderLink` resolves to a custom chip removes the whole link in one step.
        // `isResolved` probes `renderLink` with a stable fallback sentinel: a custom
        // return (chip) is `!== FALLBACK_SENTINEL`; declining returns the sentinel.
        if (
          rl &&
          (e.inputType === 'deleteContentBackward' || e.inputType === 'deleteContentForward') &&
          isCollapsed(range)
        ) {
          const dir = e.inputType === 'deleteContentBackward' ? 'backward' : 'forward';
          const isResolved = (href: string) =>
            rl({ href, text: href }, FALLBACK_SENTINEL) !== FALLBACK_SENTINEL;
          const delRange = atomicLinkDeleteRange(doc, range.anchor, dir, isResolved);
          if (delRange) {
            e.preventDefault();
            clearPendingMarks();
            commit(deleteRange(doc, delRange), 'delete');
            return;
          }
        }
        // Delete/Backspace beside a void: the model has one position per void, so
        // the DOM side decides (see voidDelete) — never delete it from the wrong side.
        if (/^delete.*(Backward|Forward)$/.test(e.inputType) && isCollapsed(range)) {
          const vside = voidCaretSide(root, range.anchor.blockId);
          if (vside) {
            e.preventDefault();
            const dir = /Backward$/.test(e.inputType) ? 'backward' : 'forward';
            applyVoidDelete(voidDelete(doc, range.anchor.blockId, vside.side, dir));
            return;
          }
        }
        // Backspace at a container edge restructures (unwrap / lift out): its own
        // 'other' step, never merged into a run of deletes.
        if (/^delete(Content|Word)Backward$/.test(e.inputType) && isCollapsed(range)) {
          const edge = runContainerBackspace(doc, range);
          if (edge) {
            e.preventDefault();
            // Same doc: a caret-only move (to a toggle summary's end).
            if (edge.doc === doc) writeSelection(root, edge.selection);
            else commit(edge, 'other');
            return;
          }
        }
        // Pending marks: a mark toggled at a collapsed caret applies to the next
        // text typed at that same caret (takePendingAt drops it anywhere else).
        const pend = takePendingAt(range.anchor);
        if (pend && e.inputType === 'insertText' && isCollapsed(range) && e.data) {
          e.preventDefault();
          commit(insertWithMarks(doc, range.anchor, e.data, pend), 'type');
          return;
        }
        const data = e.data ?? e.dataTransfer?.getData('text/plain') ?? null;
        const result = applyInput(doc, range, e.inputType, data);
        if (result === null) {
          // Unsupported (incl. format* from ⌘B) — stop the browser editing, no
          // model change. Marks are handled in onKeyDown to avoid a double-toggle.
          if (e.inputType.startsWith('format')) e.preventDefault();
          return;
        }
        e.preventDefault();
        if (result.doc === doc) {
          // Caret-only result (Backspace right after a container moves the caret
          // into it): no edit to commit, just the move. Backspace never opens a
          // collapsed toggle: the caret stops at the end of its summary instead.
          let to = result.selection;
          const closed = /Backward$/.test(e.inputType)
            ? parentChain(doc, to.focus.blockId).filter((id) => !toggleOpenNow(id))
            : [];
          const outer = doc.blocks.find((b) => b.id === closed[closed.length - 1]);
          if (outer) to = collapsedRange(outer.id, blockLength(outer));
          else revealBlock(doc, to.focus.blockId);
          writeSelection(root, to);
          return;
        }
        const kind: EditKind =
          e.inputType === 'insertText' ||
          e.inputType === 'insertCompositionText' ||
          e.inputType === 'insertReplacementText'
            ? 'type'
            : e.inputType.startsWith('delete')
              ? 'delete'
              : 'other';
        commit(result, kind);
      };
      root.addEventListener('beforeinput', onBeforeInput);
      return () => root.removeEventListener('beforeinput', onBeforeInput);
    }, [
      commit,
      onUndo,
      onRedo,
      takePendingAt,
      clearPendingMarks,
      applyVoidDelete,
      revealBlock,
      toggleOpenNow,
    ]);

    // `pasteMarkdown` on: fetch the converter chunk now, so a paste parses synchronously.
    useEffect(() => {
      if (pasteMarkdown) void loadMarkdown();
    }, [pasteMarkdown]);

    // Rich paste: when the clipboard carries HTML, parse it into the model and
    // splice it at the selection. No usable HTML → if autolink is on and the
    // plain text carries a URL, linkify it; otherwise don't preventDefault, so the
    // native beforeinput path inserts text/plain (unchanged behavior).
    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const onPaste = (e: ClipboardEvent) => {
        // Shift+⌘/Ctrl+V's flag holds for this paste only, whatever path takes it.
        const literal = plainPasteRef.current;
        plainPasteRef.current = false;
        if (latest.current.readOnly) return;
        // An all-void doc may hold no DOM selection (DS-114): park the caret first so every
        // path below (upload, chooser URL, HTML, plain text) has a model point.
        parkVoidCaret(root, latest.current.value);
        // File paste (images/files from the clipboard) → upload. Takes priority
        // over HTML/URL paste. Gated on `upload` being configured.
        if (latest.current.upload && !latest.current.readOnly) {
          const files = Array.from(e.clipboardData?.files ?? []);
          if (files.length > 0) {
            e.preventDefault();
            uploaderRef.current.uploadFiles(files);
            return;
          }
        }
        // Where the paste lands: the selection, or — in an empty container's
        // virtual paragraph — its first child, created in the same edit.
        const target = (): { doc: RichDoc; range: RichRange } | null => {
          const range = readSelection(root);
          if (range) return { doc: latest.current.value, range };
          const box = emptyContainerAtSelection(root);
          return box ? withEmptyChild(latest.current.value, box) : null;
        };
        const html = e.clipboardData?.getData('text/html');
        // Into table cells (tables on): a table-only HTML fragment or TSV text
        // fills cells from the caret's cell — or the rectangle's top-left — in one
        // edit, growing the grid (see fillCells). A single cell is a normal paste,
        // except over a rectangle (its top-left takes it).
        if (latest.current.enabled.table) {
          const doc = latest.current.value;
          const cs = cellSelRef.current;
          const corner = cs && rectTopLeft(doc, cs);
          const sel = root.ownerDocument.getSelection();
          const at = corner ? null : tableCaretAt(root);
          const oneCell =
            !!at &&
            cellElementAt(root, sel?.focusNode ?? null)?.getAttribute('data-cell') === at.cell;
          const start = corner ? { tableId: cs!.tableId, cell: corner } : oneCell ? at : null;
          if (start) {
            const plain = e.clipboardData?.getData('text/plain') ?? '';
            const rows = parseTsv(plain);
            // HTML decides when present (IDE code and Word tab stops are not
            // tables): a table, else TSV only if the raw HTML holds a <table> fromHtml
            // dropped. TSV alone only without HTML.
            const hasHtml = !!html?.trim();
            const matrix =
              (hasHtml && tableMatrix(degradePasted(fromHtml(html!), latest.current.enabled))) ||
              (rows && (!hasHtml || /<table[\s>]/i.test(html!)) ? textMatrix(rows) : null) ||
              (corner && plain ? textMatrix([[plain]]) : null);
            if (matrix && (corner || matrix.length > 1 || matrix[0].length > 1)) {
              e.preventDefault();
              commit(fillCells(doc, start.tableId, start.cell, matrix), 'other');
              return;
            }
          }
        }
        // A lone http(s) URL into an empty paragraph or beside a void (any container or
        // cell): a link paragraph (its own undo step), then the Link / Card / Embed
        // choice. HTML takes this path too when it is just that URL: one paragraph whose
        // text is the URL, or one link to it (Edge's "friendly link": its page-title text
        // is kept). Only with cards or embeds on: without them a paste behaves as before.
        const { linkCard: cardsOn, embed: embedsOn } = latest.current.enabled;
        const url = e.clipboardData?.getData('text/plain')?.trim() ?? '';
        const urlRuns =
          (cardsOn || embedsOn) && latest.current.autolink !== false && isHttpUrl(url)
            ? linkifyRuns(url)
            : [];
        const link =
          urlRuns.length === 1 && urlRuns[0].text === url
            ? urlRuns[0].marks.find((m) => m.type === 'link')
            : undefined;
        let linkText: string | null = link ? url : null;
        if (link && html && html.trim()) {
          const raw = fromHtml(html);
          const frag = degradePasted(raw, latest.current.enabled).blocks;
          // A pasted card takes the HTML path below, which re-resolves it (no chooser).
          const card = cardsOn && raw.blocks.some((b) => b.type === 'linkCard');
          const only = !card && frag.length === 1 && frag[0].type === 'paragraph' ? frag[0] : null;
          const text = only?.inlines.map((r) => r.text).join('');
          linkText = only && (text === url || linkOnlyHref(only) === url) ? text! : null;
        }
        const at = link?.type === 'link' && linkText ? target() : null;
        const into =
          at && isCollapsed(at.range)
            ? at.doc.blocks.find((b) => b.id === at.range.anchor.blockId)
            : undefined;
        // The caret on a void block (a card, embed, image or divider) counts too: the
        // paste lands in a new paragraph beside it.
        if (
          link?.type === 'link' &&
          linkText &&
          at &&
          into &&
          (isVoidBlock(into) || (into.type === 'paragraph' && blockLength(into) === 0))
        ) {
          e.preventDefault();
          const fragment: RichDoc = {
            blocks: [
              { id: nextId(), type: 'paragraph', inlines: [{ text: linkText, marks: [link] }] },
            ],
          };
          // Always after the void, even from a caret before it: Chromium leaves the caret
          // there after a card / embed conversion (landBeforeVoid is HTML / Markdown paste only).
          commit(insertFragment(at.doc, at.range, fragment));
          // The pasted paragraph (renamed under `createBlockId`): the recorded caret's block.
          const id = historyRef.current.present.selection?.anchor.blockId;
          const b = id && latest.current.value.blocks.find((x) => x.id === id);
          if (b && linkOnlyHref(b) === link.href) onUrlPastedRef.current(b, link.href);
          return;
        }
        if (html && html.trim()) {
          const at = target();
          if (!at) return;
          // A container type the editor can't create degrades to its text.
          const raw = fromHtml(html);
          const fragment = degradePasted(raw, latest.current.enabled);
          if (isEmptyDoc(fragment)) return;
          e.preventDefault();
          const inserted = landBeforeVoid(
            caretBeforeVoid(root, at.doc, at.range),
            at.doc,
            at.range,
            adoptFirstType(at, fragment, insertFragment(at.doc, at.range, fragment)),
          );
          commit(inserted);
          // Each pasted card landed as a link paragraph (same id in `fragment`): rebuild it
          // via `resolve` (a no-op without linkPreview), as "Show as card" would. Followed by
          // id, through insertFragment and the `createBlockId` rename; one merged into text
          // is no longer link-only, so `request` skips it.
          for (const b of raw.blocks) {
            const landed = b.type === 'linkCard' && b.href ? inserted.ids.get(b.id) : undefined;
            if (landed)
              requestPreviewRef.current(renamedRef.current?.get(landed) ?? landed, b.href!);
          }
          return;
        }
        const plainText = e.clipboardData?.getData('text/plain');
        // Markdown paste (`pasteMarkdown`): the literal text first, then the conversion as
        // its own 'other' step ('other' never coalesces), so one ⌘Z gives back the source. Never for Shift+⌘V, a lone
        // URL (the autolink / chooser paths) or into a code block.
        const md = latest.current.pasteMarkdown;
        if (
          md &&
          !literal &&
          plainText?.trim() &&
          !isHttpUrl(plainText.trim()) &&
          (md === true || looksLikeMarkdown(plainText))
        ) {
          const at = target();
          const inCode =
            at &&
            [at.range.anchor.blockId, at.range.focus.blockId].some(
              (id) => at.doc.blocks.find((b) => b.id === id)?.type === 'code_block',
            );
          const autolink = latest.current.autolink !== false;
          // The fragment to land, or null when the parse holds only plain paragraphs (links
          // at most): the paths below paste that in one step, autolinked.
          const parse = (m: MarkdownModule) => {
            const raw = m.markdownFragment(plainText, { autolink });
            // Judged before degrading: a table pasted with tables off still lands as its text.
            const plain = raw.blocks.every(
              (b) =>
                b.type === 'paragraph' &&
                b.inlines.every((r) => r.marks.every((k) => k.type === 'link')),
            );
            const f = degradePasted(raw, latest.current.enabled);
            return plain || isEmptyDoc(f) ? null : f;
          };
          // Preloaded on mount, so usually parsed now (undefined = still loading).
          const mod = markdownModule;
          const now = mod ? parse(mod) : null;
          // The literal step is what a plain paste lands: autolinked URLs included.
          const runs = autolink ? linkifyRuns(plainText) : [];
          const linked = runs.some((r) => r.marks.some((m) => m.type === 'link'));
          const typed =
            at && !inCode && (!mod || now)
              ? linked
                ? insertFragment(at.doc, at.range, {
                    blocks: [{ id: nextId(), type: 'paragraph', inlines: runs }],
                  })
                : applyInput(at.doc, at.range, 'insertFromPaste', plainText)
              : null;
          if (at && typed) {
            const before = latest.current.value;
            const beforeVoid = caretBeforeVoid(root, at.doc, at.range);
            e.preventDefault();
            commit(landBeforeVoid(beforeVoid, at.doc, at.range, typed), 'other');
            // A parent that refused the literal text gets no conversion either.
            if (latest.current.value === before) return;
            const land = (fragment: RichDoc) =>
              commit(
                landBeforeVoid(
                  beforeVoid,
                  at.doc,
                  at.range,
                  adoptFirstType(at, fragment, insertFragment(at.doc, at.range, fragment)),
                ),
                'other',
              );
            if (now) {
              land(now);
              return;
            }
            // Chunk still loading: convert once it arrives, unless the editor unmounted or
            // the doc or caret moved on (typing, undo, a click, a remote edit) meanwhile.
            const literalDoc = latest.current.value;
            const literalSel = historyRef.current.present.selection;
            void loadMarkdown().then((m) => {
              if (!m || !live || latest.current.value !== literalDoc) return;
              const sel = readSelection(root);
              if (!sel || !literalSel || !sameRange(sel, literalSel)) return;
              const fragment = parse(m);
              if (fragment) land(fragment);
            });
            return;
          }
        }
        // Plain text into an empty container: the native path has no model point
        // there, so insert it here.
        if (plainText && !readSelection(root)) {
          const at = target();
          const typed = at && applyInput(at.doc, at.range, 'insertFromPaste', plainText);
          if (typed) {
            e.preventDefault();
            commit(typed);
            return;
          }
        }
        // Plain text beside a void (a caret parked in an all-void doc, or inside a doc-final
        // figure): there is no editable position, so the native path inserts nothing.
        // One paragraph per line after the void (one trailing line break dropped), URLs
        // linkified as below; one commit. In a doc of only voids the DOM side picks where
        // the paragraphs open, as for typing.
        const onVoid = readSelection(root);
        const voidBlock =
          onVoid && isCollapsed(onVoid)
            ? latest.current.value.blocks.find((b) => b.id === onVoid.anchor.blockId)
            : undefined;
        if (plainText && voidBlock && isVoidBlock(voidBlock)) {
          const link = latest.current.autolink !== false;
          const fragment: RichDoc = {
            blocks: plainText
              .replace(/(\r\n?|\n)$/, '')
              .split(/\r\n?|\n/)
              .map((line) => ({
                ...createBlock('paragraph', line),
                ...(link && line ? { inlines: linkifyRuns(line) } : {}),
              })),
          };
          e.preventDefault();
          const doc = latest.current.value;
          const before = allVoid(doc) && voidCaretSide(root, voidBlock.id)?.side === 'before';
          commit(
            before
              ? paragraphsBeforeVoid(
                  doc,
                  voidBlock.id,
                  fragment.blocks.map((b) => b.inlines),
                )
              : insertFragment(doc, onVoid!, fragment),
          );
          return;
        }
        // No usable HTML — autolink plain-text URLs.
        if (latest.current.autolink === false) return;
        const plain = e.clipboardData?.getData('text/plain');
        if (!plain || !plain.trim()) return;
        const runs = linkifyRuns(plain);
        const hasLink = runs.some((r) => r.marks.some((m) => m.type === 'link'));
        if (!hasLink) return; // no URL → let the native path insert the text
        const range = readSelection(root);
        if (!range) return;
        const trimmed = plain.trim();
        const whole = findUrl(trimmed);
        // A single bare URL pasted over a selection → link the selection in place.
        if (!isCollapsed(range) && whole && whole.start === 0 && whole.end === trimmed.length) {
          e.preventDefault();
          commit(setLink(latest.current.value, range, trimmed));
          return;
        }
        // Otherwise splice a one-paragraph fragment of linkified runs.
        const fragment: RichDoc = {
          blocks: [{ id: nextId(), type: 'paragraph', inlines: runs }],
        };
        e.preventDefault();
        commit(insertFragment(latest.current.value, range, fragment));
      };
      let live = true;
      // Shift+⌘/Ctrl+V ("paste as plain text") stays literal: the keydown before the paste
      // flags it; any other key clears it.
      const onKeyDown = (e: KeyboardEvent) => {
        plainPasteRef.current = (e.metaKey || e.ctrlKey) && e.shiftKey && isLetterKey(e, 'v');
      };
      root.addEventListener('keydown', onKeyDown);
      root.addEventListener('paste', onPaste);
      return () => {
        live = false;
        root.removeEventListener('keydown', onKeyDown);
        root.removeEventListener('paste', onPaste);
      };
    }, [commit]);

    // Copy / cut: the clipboard gets the selected slice of the MODEL (toHtml + plain
    // text), not the editable DOM (chevrons, icons, hidden labels), so containers
    // round-trip and a collapsed toggle's hidden body comes along. Cut then deletes
    // the selection as one 'other' step (its own undo entry). A collapsed selection is left native.
    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const onCopy = (e: ClipboardEvent) => {
        // A cell rectangle: TSV + a table of exactly it; cut then clears its cells.
        const cs = cellSelRef.current;
        const rect = cs && e.clipboardData ? rectFragment(latest.current.value, cs) : null;
        if (rect) {
          e.preventDefault();
          e.clipboardData!.setData('text/html', toHtml(rect.doc));
          e.clipboardData!.setData('text/plain', rect.text);
          if (e.type === 'cut' && !latest.current.readOnly)
            commit(clearRect(latest.current.value, cs!), 'other');
          return;
        }
        const range = readSelection(root);
        if (!range || isCollapsed(range) || !e.clipboardData) return;
        const doc = latest.current.value;
        const slice = selectionSlice(doc, range, (id) => !toggleOpenNow(id));
        if (!slice.doc.blocks.length) return;
        e.preventDefault();
        e.clipboardData.setData('text/html', toHtml(slice.doc));
        e.clipboardData.setData('text/plain', slice.text);
        if (e.type === 'cut' && !latest.current.readOnly)
          commit(cutSlice(doc, range, slice.whole), 'other');
      };
      root.addEventListener('copy', onCopy);
      root.addEventListener('cut', onCopy);
      return () => {
        root.removeEventListener('copy', onCopy);
        root.removeEventListener('cut', onCopy);
      };
    }, [commit, toggleOpenNow]);

    useEffect(() => {
      if (autoFocus) rootRef.current?.focus();
    }, [autoFocus]);

    // A cell rectangle reports as a text range: anchor cell start → focus cell end.
    const rectSelection = useCallback(() => {
      const cs = cellSelRef.current;
      return cs ? rectRange(latest.current.value, cs) : null;
    }, []);
    // The selection moving off the rectangle's parked caret (a click, arrow,
    // select-all…) drops the rectangle; not mid-drag, where it is the browser's.
    useEffect(() => {
      const root = rootRef.current;
      if (!cellSel || !root) return;
      const check = () => {
        const s = root.ownerDocument.getSelection();
        const at = cellCaretRef.current;
        if (cellDragRef.current || !s || !at) return;
        if (s.anchorNode !== at.node || s.anchorOffset !== at.offset || !s.isCollapsed)
          setCellSel(null);
      };
      document.addEventListener('selectionchange', check);
      return () => document.removeEventListener('selectionchange', check);
    }, [cellSel, setCellSel]);

    // Shared editing: the sync layer's handle, and selection reports.
    useImperativeHandle(
      controller,
      () => ({
        getSelection: () =>
          pendingSelectionRef.current?.range ??
          rectSelection() ??
          (rootRef.current ? readSelection(rootRef.current) : null),
        setSelection: (range) => {
          // A pending after-void caret only still applies to a range on that same void.
          const was = pendingSelectionRef.current?.afterVoid ?? null;
          const afterVoid = range && was === range.anchor.blockId ? was : null;
          pendingSelectionRef.current = range && { range, afterVoid, held: true };
        },
        isComposing: () => isComposingRef.current,
      }),
      [rectSelection],
    );
    // A held selection lands when the editable itself gets focus back (a click then moves the
    // caret on as usual).
    useEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      const land = (e: FocusEvent) => {
        const p = pendingSelectionRef.current;
        if (e.target !== root || !p?.held || unconfirmedRef.current) return;
        pendingSelectionRef.current = null;
        placeCaret(root, p);
      };
      root.addEventListener('focusin', land);
      return () => root.removeEventListener('focusin', land);
    }, []);
    const reportsSelection = !!onSelectionChange;
    useEffect(() => {
      const root = rootRef.current;
      if (!reportsSelection || !root) return;
      const report = (sel: RichRange | null) => sync.current.onSelectionChange?.(sel);
      const f = () =>
        report(
          root.ownerDocument.activeElement === root
            ? (rectSelection() ?? readSelection(root))
            : null,
        );
      const out = () => report(null);
      document.addEventListener('selectionchange', f);
      root.addEventListener('focusout', out);
      return () => {
        document.removeEventListener('selectionchange', f);
        root.removeEventListener('focusout', out);
      };
    }, [reportsSelection, rectSelection]);

    // ONE selectionchange subscription shared by the toolbar, block-controls caret
    // tracking, the mention menu and the code-language picker. A caret move (incl.
    // every keystroke, which moves the caret) reads the model selection ONCE here
    // and fans it out, instead of independent listeners each re-walking the DOM via
    // their own readSelection. The picker is always on, so every editable editor
    // subscribes; read-only ones don't.
    useEffect(() => {
      const toolbarOn = toolbar && !readOnly;
      // Every editable editor subscribes: the code-language picker needs the caret.
      if (readOnly) return;
      const onSelChange = () => {
        const root = rootRef.current;
        const sel = root ? readSelection(root) : null;
        if (sel) {
          setPasteChooser((c) =>
            c && (sel.anchor.blockId !== c.blockId || sel.focus.blockId !== c.blockId) ? null : c,
          );
          const b = latest.current.value.blocks.find((x) => x.id === sel.focus.blockId);
          const inCode = b?.type === 'code_block' && sel.anchor.blockId === sel.focus.blockId;
          if (inCode) codeSelRef.current = sel;
          setCodeBlockId(inCode ? b.id : null);
          const at = root ? tableCaretAt(root) : null;
          if (at) tableSelRef.current = sel;
          setTableCaret((prev) => (sameTableCaret(prev, at) ? prev : at));
          // A table cell captures Tab too (cell navigation), like a list item.
          setCaretInList((!!b && isListItem(b)) || !!at);
        } else if (root) {
          // No model point: an empty cell's virtual paragraph, else focus is
          // elsewhere (the table toolbar) — keep the toolbar's cell.
          const at = tableCaretAt(root);
          if (at) {
            setTableCaret((prev) => (sameTableCaret(prev, at) ? prev : at));
            setCaretInList(true);
          }
        }
        if (toolbarOn) {
          setSelection(sel);
          if (sel != null) lastSelectionRef.current = sel;
          // Abandon pending marks if the caret left its staged point (the user
          // moved the caret or made a selection instead of typing there).
          const pend = pendingMarksRef.current;
          const stagedAt = pendingAtRef.current;
          const sameSpot =
            sel != null &&
            isCollapsed(sel) &&
            stagedAt != null &&
            sel.anchor.blockId === stagedAt.blockId &&
            sel.anchor.offset === stagedAt.offset;
          if (pend && !sameSpot) {
            clearPendingMarks();
          }
        }
        if (controlsOn) {
          // Caret → active block (keyboard users get a gutter target too). Reads the
          // NATIVE selection's anchorNode directly (not the model `sel` above): a
          // root-level caret beside a void block resolves to no data-block-id here,
          // leaving the active block unchanged — the original behavior, preserved.
          const domSel = root?.ownerDocument.getSelection();
          if (domSel && root && domSel.anchorNode && root.contains(domSel.anchorNode)) {
            const id = blockIdFromNode(domSel.anchorNode);
            if (id) setCaretBlockId(id);
          }
        }
        if (mentionsEnabled) recomputeMention(sel);
        if (slashOn) recomputeSlash(sel);
      };
      document.addEventListener('selectionchange', onSelChange);
      return () => document.removeEventListener('selectionchange', onSelChange);
    }, [
      toolbar,
      readOnly,
      controlsOn,
      mentionsEnabled,
      slashOn,
      blockIdFromNode,
      recomputeMention,
      recomputeSlash,
      clearPendingMarks,
    ]);

    // Initial mention computation: on mount, when mentions toggle on, or when the
    // trigger changes. The selectionchange listener above covers caret moves AND
    // typing (a typed char commits → writeSelection re-sets the DOM selection →
    // selectionchange fires), so this deliberately omits `value` from its deps —
    // depending on it would recompute a second time per keystroke, the very
    // redundancy this consolidation removes.
    useEffect(() => {
      if (!mentionsEnabled) return;
      const root = rootRef.current;
      recomputeMention(root ? readSelection(root) : null);
    }, [mentionsEnabled, mentions?.trigger, recomputeMention]);
    useEffect(() => {
      if (!slashOn) return;
      const root = rootRef.current;
      recomputeSlash(root ? readSelection(root) : null);
    }, [slashOn, recomputeSlash]);

    // Hover tracking (mouse). Listens on the SHELL (which wraps both the editable and
    // the gutter) so reaching from a block onto its controls keeps them alive:
    // `mouseover` over the gutter finds no `data-block-id` on the walk up (the gutter
    // isn't inside the editable), so blockIdFromNode returns null and hoverBlockId is
    // left unchanged — keeping the controls alive as you reach for them. `mouseleave`
    // on the shell fires only when the pointer truly leaves the editor → clear hover.
    useEffect(() => {
      if (!controlsOn) return;
      const shell = shellRef.current;
      if (!shell) return;
      const onOver = (e: MouseEvent) => {
        // Don't let hover steal the active block while the menu is open (its actions
        // are bound to the active block) or while a drag is in progress.
        if (blockMenuOpenRef.current || draggingRef.current) return;
        // A container's own chrome (a callout's padding, a toggle's chevron or
        // body gap) targets the container itself.
        const target = e.target as Node;
        const box =
          target instanceof Element && rootRef.current?.contains(target)
            ? target.closest('[data-container-id]')?.getAttribute('data-container-id')
            : null;
        const id = blockIdFromNode(target) ?? box;
        if (id) setHoverBlockId(id);
      };
      // The gutter (＋ / ⠿) and the reserved left column are NOT inside the editable,
      // so `mouseover` there resolves to no block id and would leave the controls
      // stranded on whichever row was last hovered. Track the pointer's height while
      // it's over that controls column and activate the row at that height — so
      // hovering the controls area reveals/follows the adjacent row's controls.
      // Scoped to the no-block case so block-targeted hovers stay on the cheap
      // `mouseover` path; `mousemove` (not `mouseover`) is needed because sliding
      // within the column fires no new `mouseover`.
      // blockAtPointerY is an O(blocks) getBoundingClientRect scan, so resolve the
      // gutter-column hover at most once per animation frame: capture the latest move
      // on every event, but coalesce the actual resolution into a single rAF.
      let moveRaf = 0;
      let lastMove: { clientY: number; target: EventTarget | null } | null = null;
      const onMove = (e: MouseEvent) => {
        if (blockMenuOpenRef.current || draggingRef.current) return;
        // capture the latest move; resolve at most once per frame
        lastMove = { clientY: e.clientY, target: e.target };
        if (moveRaf) return;
        moveRaf = requestAnimationFrame(() => {
          moveRaf = 0;
          const m = lastMove;
          if (!m) return;
          const root = rootRef.current;
          if (!root) return;
          // Only the editable's OWN area (its reserved left column / padding). The gutter
          // overlay is a sibling of the editable, not a descendant, so this skips it —
          // its buttons stay alive via onOver's leave-unchanged path, and we never fight
          // the controls the pointer is aiming for.
          if (!root.contains(m.target as Node)) return;
          if (blockIdFromNode(m.target as Node)) return; // a real block hover — onOver has it
          const id = blockAtPointerY(root, m.clientY);
          if (id) setHoverBlockId(id);
        });
      };
      const onLeave = () => {
        // Keep the active block while the menu is open or a drag is mid-flight.
        if (blockMenuOpenRef.current || draggingRef.current) return;
        setHoverBlockId(null);
      };
      shell.addEventListener('mouseover', onOver);
      shell.addEventListener('mousemove', onMove);
      shell.addEventListener('mouseleave', onLeave);
      return () => {
        shell.removeEventListener('mouseover', onOver);
        shell.removeEventListener('mousemove', onMove);
        shell.removeEventListener('mouseleave', onLeave);
        if (moveRaf) cancelAnimationFrame(moveRaf);
      };
    }, [controlsOn, blockIdFromNode, blockAtPointerY]);

    // Image-hover tracking (mouse) → drives the resize handle. Independent of the
    // blockControls hover/caret tracking above so the handle shows for ANY
    // previewable image, even in a toolbar-only composer (no blockControls/upload).
    // Gated on `usesShell` because the handle anchors into the shell — without a
    // shell there's nowhere to position it. Listens on the SHELL so reaching from
    // the image onto the handle (a shell child, outside the editable) keeps it alive.
    useEffect(() => {
      if (readOnly || !usesShell) return;
      const shell = shellRef.current;
      if (!shell) return;
      const onOver = (e: MouseEvent) => {
        if (draggingRef.current) return; // don't retarget mid-drag (block OR resize)
        const t = e.target as HTMLElement;
        const id = imageFigureIdAt(t);
        if (id) {
          setHoveredImageId(id);
          return;
        }
        // Over the handle itself → keep it alive (it sits at the image's corner,
        // just outside the figure, so it wouldn't match imageFigureIdAt).
        if (t.closest?.('[data-rte-resize-handle]')) return;
        setHoveredImageId(null); // over text/other content → clear
      };
      const onLeave = () => {
        if (!draggingRef.current) setHoveredImageId(null);
      };
      shell.addEventListener('mouseover', onOver);
      shell.addEventListener('mouseleave', onLeave);
      return () => {
        shell.removeEventListener('mouseover', onOver);
        shell.removeEventListener('mouseleave', onLeave);
      };
    }, [readOnly, usesShell, imageFigureIdAt]);

    // Column resize (DS-97): `[data-col-resize]` separators on the first row's
    // inner column borders. Keys and drags move the border between that column
    // and the next (`resizeColumn`), each a single 'other' commit of `colWidths`
    // that keeps the DOM selection (focus stays on the handle).
    const resizeTarget = useCallback((handle: Element) => {
      const box = handle.closest('[data-table]');
      const tableId = box?.getAttribute('data-container-id');
      const col = handle.getAttribute('data-col-resize');
      const tbl = latest.current.value.blocks.find((b) => b.id === tableId && b.type === 'table');
      if (!box || !tbl || col == null) return null;
      const { cols } = gridIds(tbl);
      const k = cols.indexOf(col);
      return k === -1 ? null : { box, tbl, cols, k, rtl: isRtl(box) };
    }, []);
    const commitWidths = useCallback(
      (tableId: string, cols: string[], widths: number[]) => {
        const root = rootRef.current;
        const selection =
          (root ? readSelection(root) : null) ?? tableSelRef.current ?? collapsedRange(tableId);
        // Rounded to 0.01% so stored fractions stay readable.
        const w = Object.fromEntries(cols.map((c, i) => [c, Math.round(widths[i] * 1e4) / 1e4]));
        commit(setColumnWidths(latest.current.value, tableId, w, selection), 'other', {
          keepSelection: true,
        });
      },
      [commit],
    );
    // ArrowLeft / ArrowRight: 5% per press, the border moving with the arrow
    // (so in RTL, where the inline-end border is on the left, they flip).
    const onResizeKey = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        const r = resizeTarget(e.target as Element);
        if (!r) return;
        e.preventDefault();
        const step = (e.key === 'ArrowRight' ? 0.05 : -0.05) * (r.rtl ? -1 : 1);
        const cur = columnFractions(r.tbl);
        const next = resizeColumn(cur, r.k, step);
        // At the floor nothing moves: no empty undo step.
        if (!widthsMoved(cur, next)) return;
        commitWidths(r.tbl.id, r.cols, next);
      },
      [resizeTarget, commitWidths],
    );
    // Pointer drag: a live preview (rendered, never committed) while moving; one
    // commit on release, none on cancel.
    const onResizePointerDown = useCallback(
      (e: React.PointerEvent) => {
        const handle = (e.target as Element).closest?.('[data-col-resize]');
        if (!handle || e.button !== 0) return;
        // No caret move / focus change under the handle.
        e.preventDefault();
        const r = resizeTarget(handle);
        const width = r?.box.querySelector('table')?.getBoundingClientRect().width;
        if (!r || !width) return;
        const start = columnFractions(r.tbl);
        const x0 = e.clientX;
        let widths = start;
        // One preview render per frame, however fast the pointer moves.
        let raf = 0;
        const doc = handle.ownerDocument;
        const keyed = (ws: number[]) => Object.fromEntries(r.cols.map((c, i) => [c, ws[i]]));
        const move = (ev: PointerEvent) => {
          widths = resizeColumn(start, r.k, ((ev.clientX - x0) * (r.rtl ? -1 : 1)) / width);
          if (!raf)
            raf = requestAnimationFrame(() => {
              raf = 0;
              setTablePreview({ tableId: r.tbl.id, widths: keyed(widths) });
            });
        };
        const end = (ev: PointerEvent) => {
          doc.removeEventListener('pointermove', move);
          doc.removeEventListener('pointerup', end);
          doc.removeEventListener('pointercancel', end);
          cancelAnimationFrame(raf);
          setTablePreview(null);
          // A click, or back where it started: nothing to commit.
          if (ev.type === 'pointerup' && widthsMoved(start, widths))
            commitWidths(r.tbl.id, r.cols, widths);
        };
        doc.addEventListener('pointermove', move);
        doc.addEventListener('pointerup', end);
        doc.addEventListener('pointercancel', end);
      },
      [resizeTarget, commitWidths],
    );

    // Cell rectangles by pointer: Shift+click into another cell of the caret's
    // (or the rectangle's) table selects from that cell; a drag from one cell over
    // another selects the cells between (back into the start cell: a text
    // selection again). Any other press drops the rectangle. readOnly too (copy).
    const onCellPointerDown = useCallback(
      (e: React.PointerEvent) => {
        const root = rootRef.current;
        const el = e.target as Element;
        if (!root || e.button !== 0 || el.closest?.('[data-col-resize]')) return;
        const cell = cellElementAt(root, el);
        const box = cell?.closest('[data-table]');
        const tableId = box?.getAttribute('data-container-id');
        const key = cell?.getAttribute('data-cell');
        if (e.shiftKey && tableId && key) {
          const cs = cellSelRef.current;
          const at = tableCaretAt(root);
          const anchor =
            cs?.tableId === tableId ? cs.anchor : at?.tableId === tableId ? at.cell : null;
          if (anchor && anchor !== key) {
            e.preventDefault();
            selectCells({ tableId, anchor, focus: key });
            return;
          }
        }
        if (cellSelRef.current) setCellSel(null);
        if (!box || !tableId || !key) return;
        const doc = root.ownerDocument;
        const move = (ev: PointerEvent) => {
          // Touch / pen are captured to the pointerdown target: read what is under the pointer.
          const under = doc.elementFromPoint?.(ev.clientX, ev.clientY) ?? (ev.target as Element);
          const over = under?.closest?.('[data-cell]');
          const k = over?.closest('[data-table]') === box ? over!.getAttribute('data-cell') : null;
          if (k == null || k === cellSelRef.current?.focus) return;
          cellDragRef.current = k !== key;
          setCellSel(k === key ? null : { tableId, anchor: key, focus: k });
        };
        const end = () => {
          doc.removeEventListener('pointermove', move);
          doc.removeEventListener('pointerup', end);
          doc.removeEventListener('pointercancel', end);
          if (!cellDragRef.current) return;
          cellDragRef.current = false;
          // The browser's drag selection spans the cells: park the caret instead.
          selectCells(cellSelRef.current);
        };
        doc.addEventListener('pointermove', move);
        doc.addEventListener('pointerup', end);
        doc.addEventListener('pointercancel', end);
      },
      [selectCells, setCellSel],
    );

    // Table toolbar actions: on the caret's row / column / table, one 'other'
    // commit each; focus goes back to the editor (the caret in the result).
    const tableCaretRef = useRef(tableCaret);
    tableCaretRef.current = tableCaret;
    const onTableAction = useCallback(
      (action: TableAction) => {
        const root = rootRef.current;
        const at = (root && tableCaretAt(root)) || tableCaretRef.current;
        if (!root || !at) return;
        const v = latest.current.value;
        const tbl = v.blocks.find((b) => b.id === at.tableId && b.type === 'table');
        const pos = tbl && cellPos(tbl, at.cell);
        if (!tbl || !pos) return;
        const { rows, cols } = gridIds(tbl);
        const row = rows[pos[0]];
        const col = cols[pos[1]];
        if (row === undefined || col === undefined) return;
        const selection = readSelection(root) ?? tableSelRef.current ?? collapsedRange(tbl.id);
        const id = tbl.id;
        const edit =
          action === 'rowAbove' || action === 'rowBelow'
            ? addRow(v, id, row, action === 'rowAbove' ? 'above' : 'below')
            : action === 'colBefore' || action === 'colAfter'
              ? addColumn(v, id, col, action === 'colBefore' ? 'left' : 'right')
              : action === 'deleteRow'
                ? deleteRow(v, id, row)
                : action === 'deleteColumn'
                  ? deleteColumn(v, id, col)
                  : action === 'toggleHeader'
                    ? toggleHeaderRow(v, id, selection)
                    : deleteTable(v, id);
        commit(edit, 'other');
        // After a menu's own close, which refocuses its trigger synchronously.
        if (!root.contains(root.ownerDocument.activeElement)) queueMicrotask(() => root.focus());
      },
      [commit],
    );
    // Escape in the table toolbar: back to the editor, at the caret it left.
    const onTableEscape = useCallback(() => {
      const root = rootRef.current;
      if (!root) return;
      root.focus();
      const at = tableSelRef.current;
      if (at) writeSelection(root, at);
    }, []);
    // Hide the table toolbar once focus leaves both the editable and the toolbar.
    const onTableFocusLeave = useCallback((to: Element | null) => {
      const root = rootRef.current;
      const kept = to && (root?.contains(to) || to.closest('[data-rte-table-toolbar]'));
      if (!kept) setTableCaret(null);
    }, []);
    const getTableRect = useCallback(() => {
      const id = tableCaretRef.current?.tableId;
      const el = id
        ? rootRef.current?.querySelector<HTMLElement>(`[data-container-id="${CSS.escape(id)}"]`)
        : null;
      const r = el?.getBoundingClientRect();
      return r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
    }, []);

    // Table cell navigation (DS-97), read from the DOM — it IS the visual order:
    // cells row-major, a cell's blocks top to bottom, over-cap content after the
    // table outside every [data-cell] (so ordinary blocks, never cells). Tab /
    // Shift+Tab: next / previous cell (Tab in the last cell adds a row); arrows at
    // a cell's edge: the neighbouring cell, or out of the table. True = key taken.
    const tableKey = useCallback(
      (e: React.KeyboardEvent<HTMLDivElement>, range: RichRange | null): boolean => {
        const root = rootRef.current;
        const sel = root?.ownerDocument.getSelection();
        const node = sel?.anchorNode;
        // Never mid-composition: the keys belong to the IME's candidate list (Safari
        // sends them with isComposing), and an edit now would diverge from its DOM.
        if (e.nativeEvent.isComposing || isComposingRef.current) return false;
        if (!root || !sel || !node || e.metaKey || e.ctrlKey || e.altKey) return false;
        const cell = cellElementAt(root, node);
        const box = cell?.closest<HTMLElement>('[data-table]');
        const tableId = box?.getAttribute('data-container-id');
        if (!cell || !box || !tableId) return false;
        const cells = Array.from(box.querySelectorAll<HTMLElement>('[data-cell]'));
        const at = cells.indexOf(cell);
        const lengthOf = (el: Element) => {
          const b = value.blocks.find((x) => x.id === el.getAttribute('data-block-id'));
          return b && el.tagName !== 'FIGURE' ? blockLength(b) : 0;
        };
        // Caret at the start / end of block element `el`.
        const toBlock = (el: Element, end: boolean) =>
          writeSelection(
            root,
            collapsedRange(el.getAttribute('data-block-id')!, end ? lengthOf(el) : 0),
          );
        // Caret at the start / end of a cell; an empty one: its virtual paragraph.
        const toCell = (target: Element, end: boolean) => caretToCell(root, value, target, end);
        if (e.key === 'Tab') {
          e.preventDefault();
          const next = cells[at + (e.shiftKey ? -1 : 1)];
          if (next) toCell(next, false);
          else if (!e.shiftKey) {
            const t = value.blocks.find((b) => b.id === tableId);
            const rows = t ? gridIds(t).rows : [];
            if (rows.length)
              commit(addRow(value, tableId, rows[rows.length - 1], 'below'), 'other');
          }
          return true;
        }
        // "Back" = towards the logical start: in an RTL cell that is ArrowRight.
        const rtl =
          getComputedStyle(cell).direction === 'rtl' ||
          cell.closest('[dir]')?.getAttribute('dir') === 'rtl';
        const back = e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
        const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
        if (!vertical && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return false;
        // Shift+Arrow extends from the selection's focus, which must still be in
        // this cell: crossing the edge selects a cell rectangle (DS-97).
        if (e.shiftKey ? cellElementAt(root, sel.focusNode) !== cell : range && !isCollapsed(range))
          return false;
        const pt = e.shiftKey ? range?.focus : range?.anchor;
        const ptNode = e.shiftKey ? sel.focusNode! : node;
        const ptOffset = e.shiftKey ? sel.focusOffset : sel.anchorOffset;
        // Only at the cell's edge in the arrow's direction (a virtual paragraph is both).
        const blockEl = pt
          ? root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(pt.blockId)}"]`)
          : null;
        if (blockEl) {
          if (blockEl !== blockWithin(cell, back ? 'first' : 'last')) return false;
          const edge = vertical
            ? blockEl.tagName === 'FIGURE' ||
              caretOnEdgeLine(blockEl, ptNode, ptOffset, back ? 'up' : 'down')
            : pt!.offset === (back ? 0 : lengthOf(blockEl));
          if (!edge) return false;
        } else if (!virtualParagraphOf(cell)) return false;
        // Shift: the neighbouring cell in the grid, clamped (never wrapping a row).
        if (e.shiftKey) {
          const tbl = value.blocks.find((b) => b.id === tableId && b.type === 'table');
          const from = cell.getAttribute('data-cell')!;
          const step = back ? -1 : 1;
          const to = tbl && moveCell(tbl, from, vertical ? step : 0, vertical ? 0 : step);
          if (!to || to === from) return false;
          e.preventDefault();
          selectCells({ tableId, anchor: from, focus: to });
          return true;
        }
        let target: Element | undefined;
        if (!vertical) target = cells[at + (back ? -1 : 1)];
        else {
          const tr = cell.parentElement!;
          const trs = Array.from(
            box.querySelectorAll(':scope > [data-table-scroll] > table > * > tr'),
          );
          target =
            trs[trs.indexOf(tr) + (back ? -1 : 1)]?.children[Array.from(tr.children).indexOf(cell)];
        }
        if (target) {
          e.preventDefault();
          toCell(target, back);
          return true;
        }
        // Past the first / last cell sideways: the browser's caret move.
        if (!vertical) return false;
        // Out of the table: the nearest visible block before / after it.
        const side = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
        const outside = Array.from(root.querySelectorAll<HTMLElement>('[data-block-id]')).filter(
          (el) =>
            !box.contains(el) &&
            !el.contains(box) &&
            !el.closest('[hidden]') &&
            (box.compareDocumentPosition(el) & side) !== 0,
        );
        const to = back ? outside[outside.length - 1] : outside[0];
        if (to) toBlock(to, back);
        else if (back) return false;
        // Nothing below the table: an empty paragraph after it, the caret in it.
        else commit(insertEmptyBlockBelow(value, tableId), 'other');
        e.preventDefault();
        return true;
      },
      [value, commit, selectCells],
    );

    // Keys while a cell rectangle is up. Shift+Arrow moves its focus cell, Escape
    // drops it; Delete / Backspace clears its cells and a character replaces them
    // (the anchor cell holds it) — one commit, not in readOnly. An IME starting
    // drops it with the caret in the anchor cell (composition is never broken);
    // shortcuts (copy / cut / paste / undo) keep it; any other key drops it and
    // acts on the caret. True = key taken.
    const rectKey = useCallback(
      (e: React.KeyboardEvent<HTMLDivElement>): boolean => {
        const cs = cellSelRef.current;
        const root = rootRef.current;
        const doc = latest.current.value;
        if (!cs || !root || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return false;
        const tbl = doc.blocks.find((b) => b.id === cs.tableId && b.type === 'table');
        if (!tbl || rectCells(doc, cs).length === 0) {
          setCellSel(null);
          return false;
        }
        if (e.nativeEvent.isComposing || e.key === 'Process' || e.keyCode === 229) {
          const el = cellElement(root, cs.tableId, cs.anchor);
          setCellSel(null);
          if (el) caretToCell(root, doc, el, true);
          return false;
        }
        const mod = (e.metaKey || e.ctrlKey) && !(e.ctrlKey && e.altKey); // Ctrl+Alt = AltGr
        if (mod) return false;
        if (e.key === 'Escape') {
          e.preventDefault();
          setCellSel(null);
          return true;
        }
        const arrow = {
          ArrowUp: [-1, 0],
          ArrowDown: [1, 0],
          ArrowLeft: [0, -1],
          ArrowRight: [0, 1],
        }[e.key];
        if (arrow && e.shiftKey && !e.altKey) {
          e.preventDefault();
          const el = cellElement(root, cs.tableId, cs.focus);
          const flip = arrow[1] !== 0 && el && isRtl(el) ? -1 : 1;
          selectCells({ ...cs, focus: moveCell(tbl, cs.focus, arrow[0], arrow[1] * flip) });
          return true;
        }
        if (!latest.current.readOnly && (e.key === 'Backspace' || e.key === 'Delete')) {
          e.preventDefault();
          commit(clearRect(doc, cs), 'delete', { ownStep: true });
          return true;
        }
        if (!latest.current.readOnly && [...e.key].length === 1 && !e.metaKey) {
          e.preventDefault();
          commit(clearRect(doc, cs, e.key), 'type', { ownStep: true });
          return true;
        }
        setCellSel(null);
        return false;
      },
      [commit, selectCells, setCellSel],
    );

    const onKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLDivElement>) => {
        // An open paste chooser takes the first Escape (it is a floating surface, so a
        // host Modal yields it); the caret stays.
        if (e.key === 'Escape' && pasteBarRef.current) {
          e.preventDefault();
          e.stopPropagation();
          // Closing unregisters the surface before a host's listener runs: mark the press.
          overlayStack.consumeEscape(e.nativeEvent);
          setPasteChooser(null);
          return;
        }
        if (rectKey(e) || readOnly) return;
        const root = rootRef.current;
        if (!root) return;
        // Undo/redo don't need a live selection — check them BEFORE the
        // readSelection guard so ⌘Z still works if the caret was lost. stopPropagation
        // keeps the shortcut from triggering a host app's undo. preventDefault
        // suppresses the browser's native contentEditable undo. We stamp the time so
        // the paired historyUndo/historyRedo beforeinput (emitted by this same
        // keydown) is skipped there rather than double-applied.
        const mod = e.metaKey || e.ctrlKey;
        if (mod && isLetterKey(e, 'z') && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          historyKeyAtRef.current = Date.now();
          onUndo();
          return;
        }
        if (mod && (isLetterKey(e, 'y') || (isLetterKey(e, 'z') && e.shiftKey))) {
          e.preventDefault();
          e.stopPropagation();
          historyKeyAtRef.current = Date.now();
          onRedo();
          return;
        }
        // A focused checklist checkbox owns its keys (Space toggles it natively),
        // as does a toggle's chevron button (Enter/Space); never run editor key
        // handling against the text caret behind them.
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
        // A focused column-resize handle owns its keys too.
        if (e.target instanceof Element && e.target.hasAttribute('data-col-resize')) {
          // Forward Tab: the next separator, then out (DS-112, onKeyDownCapture). Shift+Tab stays native.
          if (e.key === 'Tab' && !e.shiftKey) return;
          onResizeKey(e);
          return;
        }
        // Alt+F10: into the paste chooser while it is open, else (caret in a table)
        // into the table toolbar (first item).
        if (e.altKey && e.key === 'F10' && pasteBarRef.current) {
          e.preventDefault();
          pasteBarRef.current.querySelector('button')?.focus();
          return;
        }
        if (e.altKey && e.key === 'F10' && tableBarRef.current) {
          e.preventDefault();
          tableBarRef.current.querySelector('button')?.focus();
          return;
        }
        if (e.target === root) parkVoidCaret(root, value);
        const range = readSelection(root);
        if (!range) {
          // An empty table cell's virtual paragraph: only cell navigation applies.
          if (emptyContainerAtSelection(root)?.cell === undefined) return;
          const escaped = escapeTabRef.current;
          if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key))
            setEscapeArmed(e.key === 'Escape');
          // An Escape-armed Tab leaves natively (onKeyDownCapture).
          if (!(e.key === 'Tab' && escaped)) tableKey(e, null);
          return;
        }
        if (controlsOn) {
          const caretBlock = range.anchor.blockId;
          if (mod && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            e.stopPropagation();
            commit(moveBlockUnit(value, caretBlock, e.key === 'ArrowUp' ? -1 : 1), 'other');
            return;
          }
          if (mod && !e.shiftKey && isLetterKey(e, 'd')) {
            e.preventDefault();
            e.stopPropagation();
            commit(duplicateBlockUnit(value, caretBlock), 'other');
            return;
          }
          if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
            e.preventDefault();
            // Clear hover so the menu binds to the caret block, not a stale hovered one.
            setHoverBlockId(null);
            setCaretBlockId(caretBlock);
            setBlockMenuOpen(true);
            return;
          }
        }
        // Caret INSIDE a void block's contentEditable=false figure (e.g. after a
        // doc-final image): browsers fire NO beforeinput there, only keydown, so
        // route the editing keys ourselves. Only for keys aimed at the editable —
        // an attachment's own Retry/Remove buttons keep theirs.
        const vcaret =
          e.target === root && isCollapsed(range) && !e.nativeEvent.isComposing
            ? voidCaretSide(root, range.anchor.blockId)
            : null;
        // A root-level caret beside a figure fires no beforeinput either when the doc
        // is only voids (DS-114): no text position anywhere, so Chromium edits nothing.
        if (vcaret && (vcaret.inside || allVoid(value))) {
          // A single character, not a shortcut. Ctrl+Alt is AltGr on Windows
          // (e.g. "@" on a German layout), so that still counts as typing.
          const printable = [...e.key].length === 1 && !e.metaKey && (!e.ctrlKey || e.altKey);
          // In a doc of only voids the DOM side picks where the paragraph opens; elsewhere
          // it opens after the void (insertText's one-position-per-void rule, documented).
          const before = vcaret.side === 'before' && allVoid(value);
          if (printable) {
            e.preventDefault();
            const pend = takePendingAt(range.anchor);
            commit(
              before
                ? paragraphBeforeVoid(value, range.anchor.blockId, e.key, pend ?? [])
                : pend
                  ? insertWithMarks(value, range.anchor, e.key, pend)
                  : insertText(value, range.anchor, e.key),
              'type',
            );
            return;
          }
          if (!mod && e.key === 'Enter') {
            e.preventDefault();
            commit(
              before
                ? paragraphBeforeVoid(value, range.anchor.blockId, '')
                : applyInput(value, range, 'insertParagraph', null)!,
              'other',
            );
            return;
          }
          if (!mod && (e.key === 'Backspace' || e.key === 'Delete')) {
            e.preventDefault();
            const dir = e.key === 'Backspace' ? 'backward' : 'forward';
            applyVoidDelete(voidDelete(value, range.anchor.blockId, vcaret.side, dir));
            return;
          }
        }
        // Slash menu navigation (only with real items; with "No matches" Enter types
        // and the arrows move the caret, like the mention menu).
        if (slash.open) {
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && slash.items.length > 0) {
            e.preventDefault();
            slash.move(e.key === 'ArrowDown' ? 1 : -1);
            return;
          }
          // Plain Enter/Tab only: a modified Enter (Mod+Enter toggles a checklist item)
          // must never pick an item.
          const pick = (e.key === 'Enter' || e.key === 'Tab') && !mod && !e.shiftKey;
          if (pick && slash.items.length > 0) {
            e.preventDefault();
            slash.commitActive();
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            slash.dismiss();
            return;
          }
        }
        // Mention menu navigation takes priority over editor keys when open.
        if (mention.open && mention.items.length > 0) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            mention.move(1);
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            mention.move(-1);
            return;
          }
          if ((e.key === 'Enter' || e.key === 'Tab') && !mod && !e.shiftKey) {
            e.preventDefault();
            mention.commitActive();
            return;
          }
        }
        if (mention.open && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          mention.close();
          return;
        }
        // Escape, then Tab, leaves the editor (APG guidance for editors that
        // capture Tab): the flag survives only modifier presses.
        const escaped = escapeTabRef.current;
        if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
          setEscapeArmed(e.key === 'Escape');
        }
        // The browser moves focus; onKeyDownCapture took the inner stops out of its order.
        if (e.key === 'Tab' && escaped) return;
        // ⌘/Ctrl+K opens the link editor (create or edit a link). Stop
        // propagation so the shortcut doesn't ALSO trigger a host app's global
        // ⌘K (command palette / search) while the editor is focused.
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && isLetterKey(e, 'k')) {
          e.preventDefault();
          e.stopPropagation();
          openLinkEditor();
          return;
        }

        const current = deriveCurrentBlock(value, range);
        const inList = !!current && isListItem(current);

        // Mod+Enter toggles the checklist item(s) in the selection — the keyboard
        // route (Tab indents, so the checkbox is never reached by Tab). Every item
        // gets the same new state: the inverse of the first item's. Never while a
        // menu is open (the menu owns Enter there).
        if (mod && !e.shiftKey && !e.altKey && e.key === 'Enter' && !slash.open && !mention.open) {
          // In a toggle summary it opens / closes the toggle (view state, no edit).
          const summary =
            range.anchor.blockId === range.focus.blockId
              ? value.blocks.find((b) => b.id === range.anchor.blockId)
              : undefined;
          if (summary?.type === 'toggle') {
            e.preventDefault();
            e.stopPropagation();
            const open = !toggleOpenNow(summary.id);
            setToggleOpenState((m) => new Map(m).set(summary.id, open));
            return;
          }
          const a = value.blocks.findIndex((b) => b.id === range.anchor.blockId);
          const f = value.blocks.findIndex((b) => b.id === range.focus.blockId);
          const items = value.blocks
            .slice(Math.min(a, f), Math.max(a, f) + 1)
            .filter((b) => b.type === 'checklist_item');
          if (a !== -1 && f !== -1 && items.length > 0) {
            // The editor owns Mod+Enter here: a host "Ctrl+Enter to send" must not
            // also fire. Elsewhere Mod+Enter passes through untouched.
            e.preventDefault();
            e.stopPropagation();
            const target = items[0].checked !== true;
            const doc = items.reduce(
              (d, b) => ((b.checked === true) === target ? d : runToggleCheck(d, b.id)),
              value,
            );
            commit({ doc, selection: range }, 'other');
            return;
          }
        }

        // Tab in a code block: two spaces at a caret, else indent the selected
        // lines; Shift+Tab outdents. Escape → Tab (above) is the way out.
        if (e.key === 'Tab' && current?.type === 'code_block') {
          e.preventDefault();
          // 'other': an indent is its own undo step, never merged with typing.
          if (!e.shiftKey && isCollapsed(range))
            commit(insertText(value, range.anchor, '  '), 'other');
          else commit(runCodeIndent(value, range, e.shiftKey ? 'out' : 'in'));
          return;
        }

        // In a table cell: Tab / Shift+Tab and arrows at a cell edge move between cells.
        if (tableKey(e, range)) return;

        // Tab / Shift+Tab indent/outdent — only inside a list, so Tab still
        // moves focus out of the editor everywhere else (keyboard a11y).
        if (e.key === 'Tab' && inList) {
          e.preventDefault();
          commit(runIndent(value, range, e.shiftKey ? 'out' : 'in'));
          return;
        }

        // Enter in an EMPTY list item exits the list (→ paragraph).
        if (e.key === 'Enter' && inList && isCollapsed(range)) {
          const idx = value.blocks.findIndex((b) => b.id === range.anchor.blockId);
          if (idx !== -1 && blockLength(value.blocks[idx]) === 0) {
            e.preventDefault();
            commit(runSetBlock(value, range, { type: 'paragraph' }));
            return;
          }
        }

        // Mark shortcut: with a collapsed caret, stage a pending mark for the
        // next typed text instead of a no-op toggle; with a selection, toggle it.
        const mark = shortcutMark(e);
        if (mark) {
          e.preventDefault();
          stageOrToggleMark(range, mark);
          return;
        }
      },
      [
        value,
        readOnly,
        commit,
        stageOrToggleMark,
        openLinkEditor,
        onUndo,
        onRedo,
        mention,
        slash,
        controlsOn,
        takePendingAt,
        applyVoidDelete,
        setEscapeArmed,
        toggleOpenNow,
        tableKey,
        onResizeKey,
        rectKey,
      ],
    );

    // Snapshot at compositionstart — the last moment the DOM and the model agree:
    // the selection, and the anchor block's own DOM text (in model offsets).
    // In an empty container's virtual paragraph there is no model point: `box`
    // names the container instead, and the composed text becomes its first child.
    const compositionRef = useRef<
      { range: RichRange; before: string; box?: undefined } | { box: EmptyBox } | null
    >(null);
    const onCompositionStart = useCallback(() => {
      isComposingRef.current = true;
      const root = rootRef.current;
      // A cell rectangle (no keydown came first): drop it, composing into its anchor cell.
      const cs = cellSelRef.current;
      if (cs && root) {
        setCellSel(null);
        const el = cellElement(root, cs.tableId, cs.anchor);
        if (el) caretToCell(root, latest.current.value, el, true);
      }
      const range = root ? readSelection(root) : null;
      const before = range && root ? blockOwnText(root, range.anchor.blockId) : null;
      const box = !range && root ? emptyContainerAtSelection(root) : null;
      compositionRef.current = range && before != null ? { range, before } : box ? { box } : null;
    }, [setCellSel]);

    const onCompositionEnd = useCallback(
      (e: React.CompositionEvent<HTMLDivElement>) => {
        isComposingRef.current = false;
        // After this handler's commit (a microtask runs once the event's handlers are done).
        if (sync.current.onCompositionEnd) queueMicrotask(() => sync.current.onCompositionEnd?.());
        const snap = compositionRef.current;
        compositionRef.current = null;
        const root = rootRef.current;
        if (readOnly || !root || !snap) return;
        if (snap.box !== undefined) {
          // The browser composed into the virtual paragraph. Commit its text; the
          // re-render replaces the virtual paragraph (stray text and all) with the
          // real child.
          const box = `[data-container-id="${CSS.escape(snap.box.id)}"]`;
          const el = root.querySelector(
            snap.box.cell === undefined ? box : `${box} [data-cell="${CSS.escape(snap.box.cell)}"]`,
          );
          const text = (el && virtualParagraphOf(el)?.textContent) || '';
          const typed = text ? typeIntoEmptyContainer(value, snap.box, text) : null;
          if (typed) commit(typed, 'type');
          return;
        }
        const { range, before } = snap;
        // A selection across blocks: the browser merged them in the DOM, so a text
        // diff of one block can't see it — replace the captured range instead.
        if (range.anchor.blockId !== range.focus.blockId) {
          const result = applyInput(value, range, 'insertText', e.data);
          if (result) commit(result, 'type');
          return;
        }
        // The browser composed into the DOM ahead of the model. Diff the block's
        // own text before vs after (common prefix + suffix) to find exactly what
        // changed — no caret math, so an IME that recomposes an existing word
        // (Android Gboard), leaves the caret mid-word, or commits unchanged is
        // handled. The re-render then snaps the DOM back to the model.
        const blockId = range.anchor.blockId;
        const after = blockOwnText(root, blockId);
        if (after == null || after === before) return;
        // Cap the prefix at the composition start: in a repeated run ("ab" + "b")
        // the change can't begin after the caret it started from.
        const startCap = Math.min(range.anchor.offset, range.focus.offset);
        let pre = 0;
        while (pre < startCap && pre < after.length && before[pre] === after[pre]) pre += 1;
        // ...and the suffix at the end of the snapshot selection (it was replaced).
        const endCap = before.length - Math.max(range.anchor.offset, range.focus.offset);
        let suf = 0;
        while (
          suf < Math.min(endCap, before.length - pre) &&
          suf < after.length - pre &&
          before[before.length - 1 - suf] === after[after.length - 1 - suf]
        )
          suf += 1;
        const replaced: RichRange = {
          anchor: { blockId, offset: pre },
          focus: { blockId, offset: before.length - suf },
        };
        const inserted = after.slice(pre, after.length - suf);
        const result = inserted
          ? applyInput(value, replaced, 'insertText', inserted)
          : applyInput(value, replaced, 'deleteContentBackward', null);
        if (result) commit(result, 'type');
      },
      [value, readOnly, commit],
    );

    // Active marks + current block derived from the live selection for the toolbar.
    const toolbarMarks = useMemo<MarkType[]>(
      () => (selection ? deriveActiveMarks(value, selection, pendingMarks) : []),
      [value, selection, pendingMarks],
    );
    const toolbarColors = useMemo(
      () => (selection ? deriveActiveColors(value, selection, pendingMarks) : {}),
      [value, selection, pendingMarks],
    );
    const toolbarBlock = useMemo<BlockChoice | null>(
      () => (selection ? deriveCurrentBlock(value, selection) : null),
      [value, selection],
    );
    const toolbarLinkActive = useMemo<boolean>(
      () => (selection ? linkAt(value, selection.focus) != null : false),
      [value, selection],
    );

    // Toolbar dispatch — read the live selection (falling back to tracked state)
    // and route through the same commit path the keyboard uses. A mark at a
    // collapsed caret stages a pending mark, mirroring the keyboard shortcut.
    const onInsertEmoji = useCallback(
      (emoji: string) => {
        const root = rootRef.current;
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (!range) return;
        const result = applyInput(latest.current.value, range, 'insertText', emoji);
        if (result) {
          commit(result);
          root?.focus(); // keep the editor focused so typing continues after the pick
        }
      },
      [commit],
    );

    const onToolbarMark = useCallback(
      (type: MarkType) => {
        // Value-carrying marks aren't plain toggles: link needs an href, mention an
        // id+label, textColor/bgColor a palette key — this toolbar path fires none.
        if (type === 'link' || type === 'mention' || type === 'textColor' || type === 'bgColor')
          return;
        const root = rootRef.current;
        // lastSelectionRef = last non-null selection; survives a toolbar popover taking focus
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (range) stageOrToggleMark(range, { type });
      },
      [stageOrToggleMark],
    );
    const onToolbarSetBlock = useCallback(
      (choice: BlockChoice) => {
        const root = rootRef.current;
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (!range) return;
        const v = latest.current.value;
        // Paragraph on a toggle summary unwraps it: retyping would orphan its body.
        const box = v.blocks.find((b) => b.id === range.anchor.blockId);
        if (box?.type === 'toggle' && range.focus.blockId === box.id) {
          if (choice.type === 'paragraph') commit(runUnwrap(v, box.id), 'other');
          return;
        }
        commit(runSetBlock(v, range, choice));
      },
      [commit],
    );
    const onToolbarWrap = useCallback(
      (type: 'callout' | 'toggle') => {
        const root = rootRef.current;
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (range) commit(runWrap(latest.current.value, range, type), 'other');
      },
      [commit],
    );
    const onToolbarInsertTable = useCallback(() => {
      const root = rootRef.current;
      const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
      if (range) commit(createTable(latest.current.value, range.focus), 'other');
    }, [commit]);
    const onToolbarInsertDivider = useCallback(() => {
      const root = rootRef.current;
      const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
      if (range) commit(runInsertDivider(latest.current.value, range), 'other');
    }, [commit]);
    const onToolbarToggleList = useCallback(
      (listType: 'bullet_item' | 'ordered_item' | 'checklist_item') => {
        const root = rootRef.current;
        const range = (root ? readSelection(root) : null) ?? lastSelectionRef.current;
        if (range) commit(runToggleList(latest.current.value, range, listType));
      },
      [commit],
    );

    const onPickFiles = useCallback(() => openPicker(), [openPicker]);

    const onBlockInsertBelow = useCallback(
      (id: string) => commit(insertEmptyBlockBelow(latest.current.value, id), 'other'),
      [commit],
    );
    // "Insert divider below": an empty paragraph after the block's unit (a list
    // item keeps its nested children), then a divider at its start → [divider, p].
    const onBlockInsertDivider = useCallback(
      (id: string) => {
        const below = insertEmptyBlockBelow(latest.current.value, id);
        commit(runInsertDivider(below.doc, below.selection), 'other');
        setBlockMenuOpen(false);
      },
      [commit],
    );
    // "Insert table below": after the block's unit (an empty text block is
    // replaced; in a table cell, after the table — see createTable).
    const onBlockInsertTable = useCallback(
      (id: string) => {
        const v = latest.current.value;
        const b = v.blocks.find((x) => x.id === id);
        commit(createTable(v, { blockId: id, offset: b ? blockLength(b) : 0 }), 'other');
        setBlockMenuOpen(false);
      },
      [commit],
    );
    // Link cards (DS-98): resolved locally, ONE 'other' commit per result. The caret goes
    // after the new card only when it sat in that paragraph; anywhere else it is kept.
    const commitPreview = useCallback(
      (doc: RichDoc, blockId: string) => {
        const root = rootRef.current;
        const cur =
          root && root.contains(root.ownerDocument.activeElement) ? readSelection(root) : null;
        const here = !cur || cur.anchor.blockId === blockId || cur.focus.blockId === blockId;
        // A paragraph that became a card: the caret goes after it (a refreshed card keeps it).
        const wasLink =
          latest.current.value.blocks.find((b) => b.id === blockId)?.type !== 'linkCard';
        commit(
          here && wasLink
            ? caretAfterConversion(doc, blockId)
            : { doc, selection: here ? collapsedRange(blockId) : cur },
          'other',
          here && cur ? undefined : { keepSelection: true },
        );
      },
      [commit],
    );
    const {
      request: requestPreview,
      cancel: cancelPreview,
      pending: previewPending,
      status: previewStatus,
      clearFailed: clearPreviewFailed,
    } = useLinkPreview({
      resolve: linkPreview?.resolve,
      doc: value,
      getDoc: getValue,
      commit: commitPreview,
    });
    requestPreviewRef.current = requestPreview;
    const onBlockAction = useCallback(
      (id: string, action: BlockAction) => {
        const v = latest.current.value;
        const block = v.blocks.find((b) => b.id === id);
        switch (action) {
          case 'showAsCard': {
            const href = block && linkOnlyHref(block);
            if (href) requestPreview(id, href);
            break;
          }
          case 'refreshPreview':
            if (block?.type === 'linkCard' && block.href) requestPreview(id, block.href);
            break;
          case 'embed': {
            const href = block && linkOnlyHref(block);
            const provider = href && findProvider(href, latest.current.embeds?.providers ?? []);
            const next = provider ? toEmbed(v, id, provider) : v;
            if (next !== v) commit(caretAfterConversion(next, id), 'other');
            break;
          }
          case 'showAsLink':
            cancelPreview(id);
            commit({ doc: toLink(v, id), selection: collapsedRange(id) }, 'other');
            break;
          case 'duplicate':
            commit(duplicateBlockUnit(v, id), 'other');
            break;
          case 'moveUp':
            commit(moveBlockUnit(v, id, -1), 'other');
            break;
          case 'moveDown':
            commit(moveBlockUnit(v, id, 1), 'other');
            break;
          case 'delete':
            commit(removeBlockUnit(v, id), 'other');
            break;
          default: {
            // Exhaustiveness: a new BlockAction must be handled above.
            const _never: never = action;
            return _never;
          }
        }
        setBlockMenuOpen(false);
      },
      [commit, requestPreview, cancelPreview],
    );
    // After a lone URL paste: `pasteDefault` converts now (its own undo step; embed wins
    // when both convert and a provider matches), else offer what applies. Link alone → no chooser.
    onUrlPastedRef.current = (block, href) => {
      const blockId = block.id;
      const provider = embeds ? findProvider(href, embeds.providers) : null;
      if (provider && embeds?.pasteDefault === 'embed') return onBlockAction(blockId, 'embed');
      if (linkPreview?.pasteDefault === 'card') return onBlockAction(blockId, 'showAsCard');
      const card = !!linkPreview && linkPreview.pasteDefault !== 'link';
      const embed = !!provider && embeds?.pasteDefault !== 'link';
      const root = rootRef.current;
      if ((card || embed) && root) {
        clearPreviewFailed(); // its hint replaces the failure; closing must not re-announce it
        setPasteChooser({ blockId, shape: pasteShape(block), card, embed, rtl: isRtl(root) });
      }
    };
    // Any edit to the chooser's paragraph (local or remote) closes it; edits elsewhere don't.
    const pasteBlock = pasteChooser && value.blocks.find((b) => b.id === pasteChooser.blockId);
    const pasteIntact = !!pasteBlock && pasteShape(pasteBlock) === pasteChooser!.shape;
    // readOnly closes it for good: turning readOnly off again must not bring it back.
    useEffect(() => {
      if (pasteChooser && (!pasteIntact || readOnly)) setPasteChooser(null);
    }, [pasteChooser, pasteIntact, readOnly]);
    // Focus back on the pasted paragraph, caret after the link.
    const focusPasted = useCallback((blockId: string) => {
      const root = rootRef.current;
      if (!root) return;
      root.focus();
      const b = latest.current.value.blocks.find((x) => x.id === blockId);
      if (b) writeSelection(root, collapsedRange(blockId, blockLength(b)));
    }, []);
    const onPasteChoose = (choice: PasteChoice) => {
      if (!pasteChooser) return;
      const { blockId } = pasteChooser;
      setPasteChooser(null);
      if (pasteBarRef.current?.contains(document.activeElement)) focusPasted(blockId);
      if (choice === 'card') onBlockAction(blockId, 'showAsCard');
      else if (choice === 'embed') onBlockAction(blockId, 'embed');
    };
    const onPasteFocusLeave = useCallback((to: Element | null) => {
      const kept = to && (rootRef.current?.contains(to) || to.closest('[data-rte-paste-chooser]'));
      if (!kept) setPasteChooser(null);
    }, []);
    const pasteChooserIdRef = useRef<string | null>(null);
    pasteChooserIdRef.current = pasteChooser?.blockId ?? null;
    // The chooser unmounted (a remote edit, a value replace, readOnly) with focus inside:
    // after this commit, focus the editor root (focusable while readOnly via tabIndex -1)
    // with the caret at the paragraph, or at the doc end when the paragraph is gone, so
    // focus never drops to <body>.
    const refocusPastedRef = useRef<string | null>(null);
    const onPasteRemovedWithFocus = useCallback(() => {
      refocusPastedRef.current = pasteChooserIdRef.current;
    }, []);
    useLayoutEffect(() => {
      const id = refocusPastedRef.current;
      const root = rootRef.current;
      refocusPastedRef.current = null;
      if (id === null || !root) return;
      const blocks = latest.current.value.blocks;
      if (blocks.some((b) => b.id === id)) return focusPasted(id);
      root.focus();
      const end = blocks.at(-1);
      if (end) writeSelection(root, collapsedRange(end.id, blockLength(end)));
    });
    const getPasteRect = useCallback(() => {
      const id = pasteChooserIdRef.current;
      const el = id
        ? rootRef.current?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`)
        : null;
      const r = el?.getBoundingClientRect();
      return r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
    }, []);
    const pasteChooserEl =
      pasteChooser && pasteIntact && !readOnly ? (
        <RichTextPasteChooser
          card={pasteChooser.card}
          embed={pasteChooser.embed}
          rtl={pasteChooser.rtl}
          barRef={pasteBarRef}
          getAnchorRect={getPasteRect}
          layoutKey={value}
          onChoose={onPasteChoose}
          onEscape={() => {
            setPasteChooser(null);
            focusPasted(pasteChooser.blockId);
          }}
          onFocusLeave={onPasteFocusLeave}
          onRemovedWithFocus={onPasteRemovedWithFocus}
        />
      ) : null;
    const onBlockTurnInto = useCallback(
      (id: string, choice: BlockChoice) => {
        const v = latest.current.value;
        const range = { anchor: { blockId: id, offset: 0 }, focus: { blockId: id, offset: 0 } };
        // "Turn into X" is an idempotent SET (not a toggle) on the single anchor
        // block — choosing the block's current type is a no-op, never a revert.
        // A container is created by wrapping the block (never by retyping it).
        if (choice.type === 'callout' || choice.type === 'toggle') {
          commit(runWrap(v, range, choice.type), 'other');
          setBlockMenuOpen(false);
          return;
        }
        // List types carry depth 0; runSetBlock routes both through setBlockType.
        const patch =
          choice.type === 'bullet_item' ||
          choice.type === 'ordered_item' ||
          choice.type === 'checklist_item'
            ? { type: choice.type, depth: 0 }
            : choice;
        commit(runSetBlock(v, range, patch), 'other');
        setBlockMenuOpen(false);
      },
      [commit],
    );
    // Container actions on the block menu's nearest container (see `menuBox`).
    const onBlockUnwrap = useCallback(
      (id: string) => {
        commit(runUnwrap(latest.current.value, id), 'other');
        setBlockMenuOpen(false);
      },
      [commit],
    );
    const onCalloutTone = useCallback(
      (id: string, tone: CalloutTone) => {
        const v = latest.current.value;
        commit(
          {
            doc: runSetCalloutTone(v, id, tone),
            selection: caretFor(v, id, lastSelectionRef.current),
          },
          'other',
        );
      },
      [commit],
    );
    // The callout whose icon picker is open (opened from the block menu's "Icon…").
    const [iconCalloutId, setIconCalloutId] = useState<string | null>(null);
    const onCalloutIcon = useCallback(
      (icon: string | undefined) => {
        const id = iconCalloutId;
        setIconCalloutId(null);
        rootRef.current?.focus();
        if (!id) return;
        const v = latest.current.value;
        commit(
          {
            doc: runSetCalloutIcon(v, id, icon),
            selection: caretFor(v, id, lastSelectionRef.current),
          },
          'other',
        );
      },
      [commit, iconCalloutId],
    );
    // The block menu's container actions act on the nearest container: the
    // active block itself (a toggle summary) or the one it sits in. Memoized so
    // the memoized block controls skip re-rendering on unrelated keystrokes.
    const menuBoxId = activeBlockId
      ? isContainer(value.blocks.find((b) => b.id === activeBlockId) ?? { type: 'paragraph' })
        ? activeBlockId
        : parentChain(value, activeBlockId)[0]
      : undefined;
    const menuBox = menuBoxId ? value.blocks.find((b) => b.id === menuBoxId) : undefined;
    const menuBoxType = menuBox?.type;
    const menuTone = menuBox?.type === 'callout' ? calloutTone(menuBox.tone) : undefined;
    const containerFlags = useMemo(
      () => ({ callout: enabled.callout, toggle: enabled.toggle, table: enabled.table }),
      [enabled.callout, enabled.toggle, enabled.table],
    );
    // Link ↔ card ↔ embed conversions for the active block, as a string key so the
    // memoized controls only re-render when the offered set changes.
    const menuBlock = activeBlockId ? value.blocks.find((b) => b.id === activeBlockId) : undefined;
    const menuHref = menuBlock ? linkOnlyHref(menuBlock) : null;
    const mediaKey = [
      menuHref && linkPreview && 'showAsCard',
      menuHref && embeds && findProvider(menuHref, embeds.providers) && 'embed',
      (menuBlock?.type === 'linkCard' || menuBlock?.type === 'embed') && 'showAsLink',
      menuBlock?.type === 'linkCard' && linkPreview && 'refreshPreview',
    ]
      .filter(Boolean)
      .join(' ');
    const mediaActions = useMemo(
      () => (mediaKey ? (mediaKey.split(' ') as MediaAction[]) : undefined),
      [mediaKey],
    );
    const containerMenu = useMemo(() => {
      const callout = menuBoxType === 'callout' ? menuBoxId : undefined;
      return {
        mediaActions,
        containers: containerFlags,
        onUnwrap: menuBoxId ? () => onBlockUnwrap(menuBoxId) : undefined,
        calloutTone: menuTone,
        onCalloutTone: callout ? (tone: CalloutTone) => onCalloutTone(callout, tone) : undefined,
        onCalloutIcon: callout
          ? () => {
              setBlockMenuOpen(false);
              setIconCalloutId(callout);
            }
          : undefined,
      };
    }, [
      containerFlags,
      menuBoxId,
      menuBoxType,
      menuTone,
      onBlockUnwrap,
      onCalloutTone,
      mediaActions,
    ]);
    const onBlockReorder = useCallback(
      (id: string, targetIndex: number, parentId: string | undefined, cell: string | undefined) =>
        commit(
          moveBlockUnitToIndex(latest.current.value, id, targetIndex, parentId, cell),
          'other',
        ),
      [commit],
    );
    const getDoc = useCallback(() => latest.current.value, []);
    // Whole-block color from the ⠿ menu's Color submenu. Colors the block's full
    // range via the shared setColorMark path, but commits with `keepSelection` so it
    // does NOT writeSelection: the block menu owns focus and stays open, and the block
    // isn't left visibly fully-selected after the pick.
    const onBlockColor = useCallback(
      (id: string, type: 'textColor' | 'bgColor', key: string | null) => {
        const r = wholeBlockRange(latest.current.value, id);
        if (r)
          commit({ doc: setColorMark(latest.current.value, r, type, key), selection: r }, 'other', {
            keepSelection: true,
          });
      },
      [commit],
    );

    // Attachment config popover: open-state + alt/align/width/reset/replace
    // handlers (see useAttachmentConfig). The live-resize history coupling stays
    // in this file via `commitResizeLive`; the popover JSX (which derives the
    // configured block + anchor from render scope) is rendered below.
    const {
      configBlockId,
      onConfigOpen,
      onConfigClose,
      onConfigAlt,
      onConfigAlign,
      onConfigWidth,
      onConfigWidthReset,
      onConfigReplace,
    } = useAttachmentConfig({
      rootRef,
      commit,
      commitResizeLive,
      getValue,
      getLiveDoc,
      uploaderRef,
    });
    // Stable resize handler for the image resizer — keeps the memoized resizer from
    // re-rendering every keystroke on a fresh inline lambda. Targets the hovered
    // image; guards hoveredImageId so a late move after the hover clears is a no-op.
    const onImageResize = useCallback(
      (w: number) => {
        if (hoveredImageId) onConfigWidth(hoveredImageId, w);
      },
      [onConfigWidth, hoveredImageId],
    );

    // Delegate clicks on the error-state attachment Retry/Remove buttons (they
    // carry data-attachment-action + data-block-id). On the editable so it works
    // in every return branch, including the toolbar-less bare-fragment path.
    const onEditableClick = useCallback((e: React.MouseEvent) => {
      if (latest.current.readOnly) return; // never mutate a read-only doc
      const el = (e.target as HTMLElement).closest?.('[data-attachment-action]');
      if (!el) return;
      const id = el.getAttribute('data-block-id');
      const action = el.getAttribute('data-attachment-action');
      if (!id) return;
      if (action === 'retry') uploaderRef.current.retry(id);
      else if (action === 'remove') uploaderRef.current.remove(id);
    }, []);

    // Checklist checkbox → flip `checked` as one undoable edit, keeping the caret
    // where it was (else at the item's start).
    const onToggleCheck = useCallback(
      (id: string) => {
        const root = rootRef.current;
        const selection = (root ? readSelection(root) : null) ??
          lastSelectionRef.current ?? {
            anchor: { blockId: id, offset: 0 },
            focus: { blockId: id, offset: 0 },
          };
        commit({ doc: runToggleCheck(latest.current.value, id), selection }, 'other');
      },
      [commit],
    );
    // Lazy highlight tokens replaced a code block's text node without a commit: the
    // DOM caret fell to the block start. Put back the last model caret seen in it.
    const onCodeHighlight = useCallback((id: string) => {
      const root = rootRef.current;
      const at = codeSelRef.current;
      if (!root || at?.focus.blockId !== id || pendingSelectionRef.current) return;
      if (!root.contains(root.ownerDocument.activeElement)) return;
      const node = root.ownerDocument.getSelection()?.anchorNode;
      const pre = root.querySelector(`[data-block-id="${CSS.escape(id)}"]`);
      if (node && pre?.contains(node)) writeSelection(root, at);
    }, []);
    // Code-language picker: one 'other' edit, caret back where it was in the block.
    const onCodeLanguage = useCallback(
      (language: string | undefined) => {
        if (!codeBlockId) return;
        const at = codeSelRef.current;
        const selection =
          at && at.anchor.blockId === codeBlockId ? at : collapsedRange(codeBlockId);
        commit(
          { doc: runSetCodeLanguage(latest.current.value, codeBlockId, language), selection },
          'other',
        );
        // After the menu's own close, which refocuses its trigger synchronously.
        queueMicrotask(() => rootRef.current?.focus());
      },
      [commit, codeBlockId],
    );
    const getCodeBlockRect = useCallback(() => {
      const el = codeBlockId
        ? rootRef.current?.querySelector<HTMLElement>(
            `[data-block-id="${CSS.escape(codeBlockId)}"]`,
          )
        : null;
      const r = el?.getBoundingClientRect();
      return r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
    }, [codeBlockId]);
    // Hide the picker once focus leaves both the editable and the picker.
    const onCodeFocusLeave = useCallback((to: Element | null) => {
      const root = rootRef.current;
      const kept = to && (root?.contains(to) || to.closest('[data-rte-code-language]'));
      if (!kept) setCodeBlockId(null);
    }, []);

    // Chevron click. Collapsing with the caret in the body moves it to the end of
    // the summary (it would otherwise sit in hidden content).
    const onToggleOpen = useCallback((id: string, open: boolean) => {
      const root = rootRef.current;
      const doc = latest.current.value;
      const sel = root ? readSelection(root) : null;
      flushSync(() => setToggleOpenState((m) => new Map(m).set(id, open)));
      const inBody = (p: Point) => parentChain(doc, p.blockId).includes(id);
      const toggle = doc.blocks.find((b) => b.id === id);
      if (!open && root && sel && toggle && (inBody(sel.anchor) || inBody(sel.focus)))
        writeSelection(root, collapsedRange(id, blockLength(toggle)));
    }, []);

    // The rendered doc tree is a pure fn of (value, renderLink, renderMention,
    // onToggleCheck, toggle open state) — it does NOT depend on selection/hover/focus. Memoize so the
    // whole element tree is not rebuilt on selection/hover/focus re-renders that leave the doc unchanged.
    const idPrefix = useId();
    const content = useMemo(() => {
      const defaults = toggleDefaultsRef.current;
      const toggles = new Set<string>();
      for (const b of value.blocks) {
        if (b.type !== 'toggle') continue;
        toggles.add(b.id);
        if (!defaults.has(b.id)) defaults.set(b.id, b.defaultOpen === true);
      }
      // Forget toggles that left the doc: a later one with the same id starts fresh.
      for (const id of defaults.keys()) if (!toggles.has(id)) defaults.delete(id);
      // A column-resize drag shows its widths without committing them.
      const shown = tablePreview
        ? setColumnWidths(
            value,
            tablePreview.tableId,
            tablePreview.widths,
            collapsedRange(tablePreview.tableId),
          ).doc
        : value;
      return renderDoc(shown, {
        editable: true,
        idPrefix,
        renderLink,
        renderMention,
        // readOnly: no handler → the checkbox renders disabled (state visible, not operable).
        onToggleCheck: readOnly ? undefined : onToggleCheck,
        onCodeHighlight,
        // Open/close is view state, so it works in readOnly too.
        toggleOpen: isToggleOpen,
        onToggleOpen,
        // readOnly has no caret (no Mod+Enter): chevrons must stay Tab stops.
        caretToggles: !readOnly,
        resizableTables: !readOnly,
        // Only the caret's table has its resize separators in the Tab order.
        activeTable: tableCaret?.tableId,
        embeds,
      });
    }, [
      embeds,
      tableCaret?.tableId,
      tablePreview,
      value,
      renderLink,
      renderMention,
      onToggleCheck,
      readOnly,
      idPrefix,
      onCodeHighlight,
      isToggleOpen,
      onToggleOpen,
    ]);
    // Signature of block order. `value.blocks` is a new array on every edit, so this
    // recomputes per keystroke (a cheap join) — but the STRING is unchanged while
    // typing within a block, so the gutter (blockOrderKey) and the image resizer's
    // layoutKey keep their memoized shells stable.
    const blockOrderKey = useMemo(() => value.blocks.map((b) => b.id).join('|'), [value.blocks]);

    // The cell rectangle's cells: `data-selected` (the highlight), set on the
    // rendered cells (the memoized doc tree never re-renders for it).
    const selectedCells = useMemo(
      () => (cellSel ? rectCells(value, cellSel) : []),
      [cellSel, value],
    );
    const hasTable = useMemo(() => value.blocks.some((b) => b.type === 'table'), [value.blocks]);
    useLayoutEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      for (const el of root.querySelectorAll('[data-cell][data-selected]'))
        el.removeAttribute('data-selected');
      if (cellSel)
        for (const k of selectedCells)
          cellElement(root, cellSel.tableId, k)?.setAttribute('data-selected', '');
    }, [cellSel, selectedCells, content]);

    // A card resolving (local state, never in the doc) marks its paragraph for the
    // loading overlay; set on the rendered element like `data-selected` above.
    useLayoutEffect(() => {
      const root = rootRef.current;
      if (!root) return;
      for (const el of root.querySelectorAll('[data-link-preview-loading]'))
        el.removeAttribute('data-link-preview-loading');
      for (const id of previewPending)
        root
          .querySelector(`[data-block-id="${CSS.escape(id)}"]`)
          ?.setAttribute('data-link-preview-loading', '');
    }, [previewPending, content]);

    const editable = (
      <div
        // {...rest} FIRST so the component's own role/aria/contentEditable/handlers
        // below win — the textbox contract must be preserved (Rule 7, Pattern B).
        // A consumer aria-label still flows in via the spread AND is read above to
        // decide whether to fall back to the i18n default.
        {...rest}
        ref={setRefs}
        style={imageMaxHeightStyle(imageMaxHeight, style)}
        className={clsx(
          styles.root,
          readOnly && styles.readOnly,
          controlsOn && styles.withGutter,
          className,
        )}
        contentEditable={!readOnly}
        // readOnly drops contentEditable, so -1 keeps the root programmatically focusable
        // (focus returns here when an overlay closes) without adding a Tab stop.
        tabIndex={rest.tabIndex ?? (readOnly ? -1 : undefined)}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        // While the paste chooser is open, Alt+F10 moves focus into it.
        aria-keyshortcuts={pasteChooserEl ? 'Alt+F10' : undefined}
        aria-readonly={readOnly || undefined}
        aria-invalid={invalid || undefined}
        aria-required={required || undefined}
        // Mentions makes the textbox an editable combobox. role stays "textbox"
        // (ARIA combobox is single-line only; this editor is multiline), with
        // aria-autocomplete + aria-controls + aria-activedescendant describing the
        // popup. Gated so a readOnly or mention-less editor advertises no popup.
        aria-haspopup={mentionsEnabled || slashOn ? 'listbox' : undefined}
        aria-autocomplete={mentionsEnabled || slashOn ? 'list' : undefined}
        aria-expanded={mentionsEnabled || slashOn ? triggerAria != null : undefined}
        aria-controls={triggerAria?.controls}
        aria-activedescendant={triggerAria?.active}
        aria-label={
          rest['aria-label'] ||
          (rest['aria-labelledby'] ? undefined : t('richTextEditor.editorLabel'))
        }
        data-empty={isEmptyDoc(value) ? '' : undefined}
        data-cell-selection={selectedCells.length ? '' : undefined}
        data-placeholder={placeholder}
        spellCheck
        // Editor first, then the consumer's own handler (it can read `e.defaultPrevented`);
        // skipped only when the editor stopped propagation.
        onKeyDown={(e) => {
          onKeyDown(e);
          if (!e.isPropagationStopped()) rest.onKeyDown?.(e);
        }}
        // DS-112: in the capture phase, so the inner stops are out of the Tab order
        // before any ancestor focus trap's keydown listener reads it.
        onKeyDownCapture={(e) => {
          const sep = e.target instanceof Element && e.target.hasAttribute('data-col-resize');
          if (e.key === 'Tab' && !readOnly && (escapeTabRef.current || (sep && !e.shiftKey)))
            skipInnerStops(e.currentTarget);
          rest.onKeyDownCapture?.(e);
        }}
        onClick={(e) => {
          onEditableClick(e);
          if (!e.isPropagationStopped()) rest.onClick?.(e);
        }}
        onCompositionStart={(e) => {
          onCompositionStart();
          if (!e.isPropagationStopped()) rest.onCompositionStart?.(e);
        }}
        onCompositionEnd={onCompositionEnd}
        // `focused` is only tracked for `toolbar="auto"` (gates the bar's visibility).
        // `editableFocused` gates the code-block Escape surface; blur also hides the
        // picker and, like a mousedown, drops a stale Escape arm.
        onFocus={(e) => {
          if (autoToolbar) setFocused(true);
          setEditableFocused(true);
          if (!readOnly && e.target === e.currentTarget) parkVoidCaret(e.currentTarget, value);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          if (autoToolbar) setFocused(false);
          setEditableFocused(false);
          setEscapeArmed(false);
          onCodeFocusLeave(e.relatedTarget as Element | null);
          onTableFocusLeave(e.relatedTarget as Element | null);
          onPasteFocusLeave(e.relatedTarget as Element | null);
          rest.onBlur?.(e);
        }}
        onMouseDown={(e) => {
          setEscapeArmed(false);
          // A card's / plain embed's link (tabIndex=-1) or a file chip's would take click focus,
          // leaving typed keys nowhere (DS-114): keep focus on the editable and put the
          // caret after that figure instead, as placeCaret does after a void commit.
          const fig =
            !readOnly && e.button === 0 && e.target instanceof Element
              ? e.target.closest('figure[data-block-id] a')?.closest('figure[data-block-id]')
              : null;
          if (fig && e.currentTarget.contains(fig)) {
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            const id = fig.getAttribute('data-block-id')!;
            placeCaret(e.currentTarget, { range: collapsedRange(id), afterVoid: id });
          }
          rest.onMouseDown?.(e);
        }}
        onPointerDown={(e) => {
          onResizePointerDown(e);
          onCellPointerDown(e);
          rest.onPointerDown?.(e);
        }}
      >
        {content}
      </div>
    );

    const linkBubble =
      linkEditor && !readOnly ? (
        <RichTextLinkEditor
          key={linkEditor.key}
          href={linkEditor.href}
          editing={linkEditor.editing}
          anchorRect={linkEditor.anchorRect}
          // Re-derive the anchor from the captured model range on each reposition so
          // the bubble tracks the line on scroll (the editor's live selection is
          // gone once the URL input takes focus, so re-measure the range, not it).
          getAnchorRect={() =>
            rootRef.current ? rangeRect(rootRef.current, linkEditor.range) : null
          }
          onApply={onLinkApply}
          onRemove={onLinkRemove}
          onCancel={onLinkCancel}
        />
      ) : null;

    const codeBlock =
      !readOnly && codeBlockId
        ? value.blocks.find((b) => b.id === codeBlockId && b.type === 'code_block')
        : undefined;
    const codePicker = codeBlock ? (
      <RichTextCodeLanguagePicker
        language={codeBlock.language}
        getBlockRect={getCodeBlockRect}
        layoutKey={value}
        onChange={onCodeLanguage}
        onFocusLeave={onCodeFocusLeave}
      />
    ) : null;

    const caretTable =
      !readOnly && tableCaret
        ? value.blocks.find((b) => b.id === tableCaret.tableId && b.type === 'table')
        : undefined;
    const tableToolbarEl = caretTable ? (
      <RichTextTableToolbar
        headerRow={caretTable.headerRow === true}
        barRef={tableBarRef}
        rtl={tableCaret!.rtl}
        getTableRect={getTableRect}
        layoutKey={value}
        onAction={onTableAction}
        onEscape={onTableEscape}
        onFocusLeave={onTableFocusLeave}
      />
    ) : null;

    const mentionMenu =
      mention.open && !readOnly && mention.anchorRect ? (
        <RichTextMentionMenu
          items={mention.items}
          activeIndex={mention.activeIndex}
          anchorRect={mention.anchorRect}
          getAnchorRect={mention.getAnchorRect}
          listboxId={mention.listboxId}
          getOptionId={mention.getOptionId}
          label={t('richTextEditor.mentionsLabel')}
          emptyLabel={t('richTextEditor.mentionsEmpty')}
          onSelect={mention.selectIndex}
          onHover={mention.setActiveIndex}
        />
      ) : null;

    const slashMenuEl =
      slash.open && slashOn && slash.anchorRect ? (
        <RichTextSlashMenu
          items={slash.items}
          activeIndex={slash.activeIndex}
          anchorRect={slash.anchorRect}
          getAnchorRect={slash.getAnchorRect}
          listboxId={slash.listboxId}
          getOptionId={slash.getOptionId}
          emptyOptionId={slashEmptyId}
          onSelect={slash.selectIndex}
          onHover={slash.setActiveIndex}
        />
      ) : null;

    const activeBlock = activeBlockId
      ? value.blocks.find((b) => b.id === activeBlockId)
      : undefined;
    const activeBlockType = activeBlock?.type;
    // An embed is configurable (align / width) only while it renders its box — not when it
    // falls back to a plain link (provider not allowed, no match, same origin).
    // The same check RichTextEmbed renders with (never a DOM read during render).
    const embedBoxed = (b: Block) =>
      !!resolveEmbed(
        b,
        embeds?.providers,
        typeof window !== 'undefined' ? window.location.origin : undefined,
      );
    const canConfigure =
      (uploadOn && activeBlock?.type === 'attachment' && isAttachmentSettled(activeBlock)) ||
      (activeBlock?.type === 'embed' && !readOnly && embedBoxed(activeBlock));
    const configBlock = configBlockId
      ? value.blocks.find((b) => b.id === configBlockId)
      : undefined;
    const blockControlsEl = controlsOn ? (
      <RichTextBlockControls
        rootRef={shellRef}
        getDoc={getDoc}
        activeBlockId={activeBlockId}
        blockOrderKey={blockOrderKey}
        activeBlockType={activeBlockType}
        menuOpen={blockMenuOpen}
        onMenuOpenChange={setBlockMenuOpen}
        onInsertBelow={onBlockInsertBelow}
        onAction={onBlockAction}
        onTurnInto={onBlockTurnInto}
        onInsertDivider={onBlockInsertDivider}
        onInsertTable={enabled.table ? onBlockInsertTable : undefined}
        onReorder={onBlockReorder}
        onConfigure={canConfigure ? onConfigOpen : undefined}
        onColor={onBlockColor}
        containerMenu={containerMenu}
        onDraggingChange={onBlockDraggingChange}
      />
    ) : null;

    // A bottom-right resize handle on the HOVERED previewable image — shown for any
    // previewable image (a safe, fetchable src that renders as <img>) on hover, as
    // long as the editor is editable and has a shell to anchor the handle in
    // (`usesShell`). Independent of blockControls/upload/active-block: a pasted image
    // in a toolbar-only composer gets a handle too. The keyboard-accessible Width
    // slider remains the a11y path where blockControls+upload are configured (the
    // Configure popover). The layoutKey carries the image's width so the handle
    // re-measures as it resizes; `hidden` hides it during a block reorder (it can't
    // track the in-place reflow), reappearing at the drop.
    const resizableImage = hoveredImageId
      ? value.blocks.find(
          (b) =>
            b.id === hoveredImageId &&
            // An embed resizes like an image (DS-105) — the hover only resolves to one
            // that renders its box (imageFigureIdAt).
            (b.type === 'embed' ||
              (b.type === 'attachment' &&
                // Settled = ready OR no status (a persisted/imported block drops its
                // transient status); mirrors the renderer's "ready-or-absent" displayable
                // rule so the handle can't drift from what's shown. See #263.
                isAttachmentSettled(b) &&
                attachmentIsImage(b) &&
                !!safeHref(b.src ?? ''))),
        )
      : undefined;
    // Widest an image may be resized to: the content width, further limited so
    // its height stays within the display cap (#644) — the handle/slider stop
    // where the rendered image stops growing.
    const imageWidthMax = (id: string) => {
      const contentWidth = rootRef.current?.getBoundingClientRect().width ?? 600;
      const img = rootRef.current?.querySelector<HTMLImageElement>(
        `[data-block-id="${CSS.escape(id)}"] img`,
      );
      return img
        ? capWidthToHeight(
            contentWidth,
            img.naturalWidth,
            img.naturalHeight,
            parseFloat(getComputedStyle(img).maxHeight),
          )
        : contentWidth;
    };
    const imageResizerEl =
      !readOnly && usesShell && resizableImage ? (
        <RichTextImageResizer
          rootRef={shellRef}
          blockId={hoveredImageId!}
          layoutKey={`${blockOrderKey}:${resizableImage.width ?? ''}`}
          maxWidth={imageWidthMax(hoveredImageId!)}
          onResize={onImageResize}
          onDraggingChange={setDragging}
          hidden={blockDragging}
        />
      ) : null;

    const iconCallout = iconCalloutId
      ? value.blocks.find((b) => b.id === iconCalloutId && b.type === 'callout')
      : undefined;
    const iconPickerEl =
      iconCallout && !readOnly ? (
        <RichTextCalloutIconPicker
          hasIcon={iconCallout.icon !== undefined}
          getAnchorRect={() => {
            const el = rootRef.current?.querySelector<HTMLElement>(
              `[data-container-id="${CSS.escape(iconCallout.id)}"]`,
            );
            const b = el?.getBoundingClientRect();
            return b ? { top: b.top, left: b.left, width: b.width, height: b.height } : null;
          }}
          onSelect={onCalloutIcon}
          onClose={() => {
            setIconCalloutId(null);
            rootRef.current?.focus();
          }}
        />
      ) : null;

    const configEl =
      configBlock &&
      ((configBlock.type === 'attachment' && isAttachmentSettled(configBlock) && uploadOn) ||
        (configBlock.type === 'embed' && embedBoxed(configBlock)))
        ? (() => {
            const figEl = rootRef.current?.querySelector<HTMLElement>(
              `[data-block-id="${CSS.escape(configBlock.id)}"]`,
            );
            const r = figEl?.getBoundingClientRect();
            if (!r) return null;
            return (
              <RichTextAttachmentConfig
                key={configBlock.id}
                block={configBlock}
                anchorRect={{ top: r.top, left: r.left, width: r.width, height: r.height }}
                getAnchorRect={() => {
                  // Re-query the figure live so the popover tracks it on scroll.
                  const el = rootRef.current?.querySelector<HTMLElement>(
                    `[data-block-id="${CSS.escape(configBlock.id)}"]`,
                  );
                  if (!el) return null;
                  const b = el.getBoundingClientRect();
                  return { top: b.top, left: b.left, width: b.width, height: b.height };
                }}
                maxWidth={imageWidthMax(configBlock.id)}
                accept={latest.current.upload?.accept}
                onAltChange={(alt) => onConfigAlt(configBlock.id, alt)}
                onAlignChange={(align) => onConfigAlign(configBlock.id, align)}
                onWidthChange={(w) => onConfigWidth(configBlock.id, w)}
                onWidthReset={() => onConfigWidthReset(configBlock.id)}
                onReplace={(file) => onConfigReplace(configBlock.id, file)}
                onClose={onConfigClose}
              />
            );
          })()
        : null;

    // Toolbar visibility. `true` → always; `'auto'` → focused, non-empty, or while
    // one of the editor's own overlays is open (so opening the link editor on a
    // focused-but-empty composer keeps the bar up rather than collapsing it). The
    // overlay term is what survives the blur caused by the overlay stealing focus.
    const overlayOpen = linkEditor != null || mention.open || slash.open || toolbarOverlayOpen;
    const showToolbar =
      toolbar === true ||
      (autoToolbar && ((focused && !readOnly) || !isEmptyDoc(value) || overlayOpen));
    // `usesShell` (the stable `.shell` gate) is declared near the top so the
    // image-hover effect can depend on it; it's reused here for the shell render.

    // One name per id (the first: an app may relay duplicates); peers without a usable name are
    // drawn but not counted or listed. Untrusted: tolerate junk entries.
    const othersEditing = (presence ?? [])
      .filter((p, i, all) => p && all.findIndex((q) => q?.id === p.id) === i)
      .map((p) => (typeof p.name === 'string' ? p.name : ''))
      .filter(Boolean);
    // Always rendered (null without the prop) so setting uploadOwner never remounts the editable.
    const withUploadOwner = (node: React.ReactNode) => (
      <UploadOwnerContext.Provider value={uploadOwner ?? null}>{node}</UploadOwnerContext.Provider>
    );
    const statusArea = sharedChrome ? (
      <SyncStatusArea status={syncStatus} others={othersEditing} />
    ) : null;
    const toolbarBar = showToolbar ? (
      <RichTextToolbar
        activeMarks={toolbarMarks}
        colors={toolbarColors}
        onSetColor={onSetColor}
        block={toolbarBlock}
        disabled={readOnly}
        onToggleMark={onToolbarMark}
        onSetBlock={onToolbarSetBlock}
        containers={containerFlags}
        onWrap={onToolbarWrap}
        onInsertTable={onToolbarInsertTable}
        onInsertDivider={onToolbarInsertDivider}
        onToggleList={onToolbarToggleList}
        linkActive={toolbarLinkActive}
        onOpenLink={openLinkEditor}
        canUndo={external ? canUndoProp : canUndo}
        canRedo={external ? canRedoProp : canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onPickFiles={uploadOn ? onPickFiles : undefined}
        onOverlayOpenChange={autoToolbar ? setToolbarOverlayOpen : undefined}
        onInsertEmoji={onInsertEmoji}
        trailing={toolbar === true ? statusArea : undefined}
      />
    ) : null;
    // Sync status: in the toolbar row when the bar is always shown, else below.
    const footer = toolbar === true ? null : statusArea;

    // The upload picker's input lives HERE, in the always-rendered shell, not in
    // the toolbar: a native file dialog blurs the editable, and under
    // `toolbar="auto"` on an empty doc that unmounts the bar — detaching the input
    // mid-pick, so its `change` never reaches React and the file is silently lost.
    const uploadInput = uploadOn ? (
      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept={upload?.accept}
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) uploaderRef.current.uploadFiles(files);
          e.target.value = ''; // allow re-picking the same file
        }}
      />
    ) : null;

    // Always mounted while uploads are on, so only its text changes. Outside the
    // editable: inside the textbox it would join the document's content.
    const uploadStatus = uploadOn ? (
      <LiveRegion>
        {uploadFailure
          ? [`${t('richTextEditor.uploadFailed')}: ${uploadFailure.name}`, uploadFailure.reason]
              .filter(Boolean)
              .join('. ')
          : ''}
      </LiveRegion>
    ) : null;

    // Mounted whenever a cell selection is possible (tables on, or a table in the
    // doc) — before any can exist — so only its text changes: the selected-cell
    // count and corners (Hard rule 10; `data-selected` is not ARIA, this is what
    // assistive tech gets). Table-free editors get no extra status region.
    const corners = cellSel && selectedCells.length ? rectCorners(value, cellSel) : null;
    const cellStatus =
      enabled.table || hasTable ? (
        <LiveRegion data-table-selection-status="">
          {corners ? t('richTextEditor.tableCellsSelected', corners) : ''}
        </LiveRegion>
      ) : null;

    // Always mounted while cards or embeds are on (the paste chooser can open), so only
    // its text changes (Hard rule 10).
    const previewStatusEl =
      linkPreview || embeds ? (
        <LiveRegion data-link-preview-status="">
          {pasteChooserEl
            ? t('richTextEditor.pasteOptionsHint')
            : previewStatus === 'loading'
              ? t('richTextEditor.previewLoading')
              : previewStatus === 'failed'
                ? t('richTextEditor.previewFailed')
                : ''}
        </LiveRegion>
      ) : null;

    if (!usesShell) {
      return withUploadOwner(
        <>
          {uploadStatus}
          {previewStatusEl}
          {editable}
          {cellStatus}
          {codePicker}
          {tableToolbarEl}
          {pasteChooserEl}
          {uploadInput}
          {linkBubble}
          {mentionMenu}
          {slashMenuEl}
        </>,
      );
    }
    return withUploadOwner(
      <div
        className={clsx(
          styles.shell,
          // A shell only shared editing asked for has nothing above the editable to tuck under.
          toolbar !== true && !autoToolbar && !controlsOn && styles.bare,
        )}
        ref={shellRef}
      >
        {toolbarBar}
        {uploadInput}
        {uploadStatus}
        {previewStatusEl}
        {cellStatus}
        {editable}
        {codePicker}
        {tableToolbarEl}
        {pasteChooserEl}
        {presence && <RichTextPresenceOverlay presence={presence} doc={value} />}
        {footer}
        {linkBubble}
        {mentionMenu}
        {slashMenuEl}
        {blockControlsEl}
        {imageResizerEl}
        {configEl}
        {iconPickerEl}
      </div>,
    );
  },
);
