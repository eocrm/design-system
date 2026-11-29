// renderDoc.tsx — pure model → React. Read-only; used by <RichText>. The model
// is flat; this reconstructs list nesting from `depth` at render time.
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { RichDoc, Block, Inline, Mark, MarkType } from './model';
import { runsLength } from './inlines';
import { safeHref } from './safeHref';
import { textColorVar, bgColorVar } from './colorMarks';
import { isListItem, effectiveDepths } from './listDepths';
import {
  isContainer,
  resolveTree,
  calloutTone,
  calloutIcon,
  cellUnits,
  overflowUnits,
  type Tree,
} from './containers';
import { MARK_ORDER, marksSignature } from './marks';
import type { RenderLink } from './renderLink';
import type { RenderMention } from './renderMention';
import { RichTextAttachment, type RichTextImageActivateHandler } from '../RichTextAttachment';
import { RichTextLinkCard } from '../RichTextLinkCard';
import { RichTextEmbed } from '../RichTextEmbed';
import type { EmbedsConfig } from './embed';
import { RichTextCodeBlock } from '../RichTextCodeBlock';
import { RichTextCallout } from '../RichTextCallout';
import { RichTextTable, type RichTextTableCell } from '../RichTextTable';
import { VisuallyHidden } from '../../VisuallyHidden';
import { useTranslation } from '../../../i18n';

export interface RenderDocOptions {
  /** Editable surface: add `data-block-id` anchors + render empty blocks with a `<br>`. */
  editable?: boolean;
  /**
   * Replace how a link renders (e.g. a task/member chip). In the read-only viewer
   * the returned node substitutes the `<a>` directly; on an editable surface a
   * substituted node is wrapped in an atomic, non-editable `[data-rich-link]`
   * widget so the caret steps over it as a single unit. Return the supplied
   * default node to keep the standard `<a>`.
   */
  renderLink?: RenderLink;
  /**
   * Replace how a `mention` mark renders (e.g. an interactive member chip /
   * popover trigger). In the read-only viewer the returned node substitutes the
   * default mention span directly; on an editable surface a substituted node is
   * wrapped in an atomic, non-editable `[data-rich-mention]` widget so the caret
   * steps over it as a single unit. Return the supplied default node to keep the
   * standard non-interactive mention span. Composes with `renderLink`.
   */
  renderMention?: RenderMention;
  /**
   * Make each ready image attachment a native `<button>` that calls this on
   * activation (read-only viewer). Unset: the plain `<img>`, unchanged.
   */
  onImageActivate?: RichTextImageActivateHandler;
  /** Providers that let `embed` blocks render as iframes (and privacy mode). Without it, embeds render as plain links. */
  embeds?: EmbedsConfig;
  /**
   * Make checklist checkboxes operable: called with the item's block id and its
   * NEW checked state. The consumer updates the doc (render stays
   * controlled-by-value). Unset: checkboxes are `disabled` (read-only or editable).
   */
  onToggleCheck?: (blockId: string, checked: boolean) => void;
  /**
   * Prefix for the DOM ids this render generates (checklist label ids become
   * `${idPrefix}-${blockId}-label`). Block ids repeat across documents, so a page
   * rendering several docs passes a per-surface value (e.g. from `useId()`).
   * Unset: `${blockId}-label`.
   */
  idPrefix?: string;
  /**
   * Editable only: called (in a layout effect) when a code block's lazy highlight
   * tokens first replace its plain text — a DOM swap without a commit, so the
   * editor re-applies its caret.
   */
  onCodeHighlight?: (blockId: string) => void;
  /**
   * Editable only: whether a toggle's body is shown (view state, never in the
   * doc). Unset: every toggle open. A closed body renders `hidden`.
   */
  toggleOpen?: (blockId: string) => boolean;
  /**
   * Editable only: renders each toggle's chevron button (`aria-expanded`,
   * `aria-controls` → the body) and is called with the requested open state.
   * Unset: no chevron.
   */
  onToggleOpen?: (blockId: string, open: boolean) => void;
  /**
   * Editable only: the surface has a caret, so ⌘/Ctrl+Enter in a summary is the
   * keyboard route and chevrons leave the Tab order (`aria-keyshortcuts` says so).
   * Unset (e.g. a read-only editor): chevrons stay Tab stops.
   */
  caretToggles?: boolean;
  /**
   * Editable only: tables get column-resize separators (the editor handles
   * their keys and pointer drags). Unset (e.g. a read-only editor): none.
   */
  resizableTables?: boolean;
  /** Editable only: the table (id) holding the caret — its resize separators are Tab stops. */
  activeTable?: string;
}

// Resolved options threaded through the render call chain (never module state).
interface ResolvedOptions {
  editable: boolean;
  renderLink?: RenderLink;
  renderMention?: RenderMention;
  onImageActivate?: RichTextImageActivateHandler;
  embeds?: EmbedsConfig;
  onToggleCheck?: (blockId: string, checked: boolean) => void;
  idPrefix?: string;
  onCodeHighlight?: (blockId: string) => void;
  toggleOpen?: (blockId: string) => boolean;
  onToggleOpen?: (blockId: string, open: boolean) => void;
  caretToggles?: boolean;
  resizableTables?: boolean;
  activeTable?: string;
  // Read-only toggle summary: links render as styled text, not `<a>` (a
  // `<summary>` must hold no interactive content).
  plainLinks?: boolean;
}

const labelId = (block: Block, opts: ResolvedOptions) =>
  opts.idPrefix ? `${opts.idPrefix}-${block.id}-label` : `${block.id}-label`;

/** INTERNAL. DOM id of an editable toggle's body (for the chevron's `aria-controls`). */
export const toggleBodyId = (blockId: string, idPrefix?: string) =>
  idPrefix ? `${idPrefix}-${blockId}-body` : `${blockId}-body`;

// Per-block element cache for CONTEXT-INDEPENDENT blocks only (paragraph, heading,
// blockquote, code_block, attachment). The model is immutable: a block keeps its
// reference across edits unless it changed, so an element built purely from
// (block + options) can be cached by block reference — reusing the same element
// lets React bail out of reconciling unchanged blocks (referential equality).
//
// Keyed in a WeakMap on the immutable Block object, so entries are GC'd with their
// block — no leak, no manual invalidation. The render options are part of the
// stored entry: a change to `editable`/`renderLink`/`renderMention`/`onImageActivate` correctly
// misses the cache and rebuilds.
//
// LIST items (bullet/ordered/checklist) are NEVER cached here: their nested
// <ul>/<ol>/<li> shape depends on NEIGHBORS (grouping + relative depth), so a
// sibling change can alter a list item's output while its own reference is
// unchanged. They render fresh every time via collectList/renderListTree.
type BlockCacheEntry = {
  editable: boolean;
  renderLink?: RenderLink;
  renderMention?: RenderMention;
  onImageActivate?: RichTextImageActivateHandler;
  embeds?: EmbedsConfig;
  onCodeHighlight?: (blockId: string) => void;
  el: ReactElement;
};
const blockCache = new WeakMap<Block, BlockCacheEntry>();

function cachedBlockEl(
  block: Block,
  opts: ResolvedOptions,
  build: () => ReactElement,
): ReactElement {
  const hit = blockCache.get(block);
  if (
    hit &&
    hit.editable === opts.editable &&
    hit.renderLink === opts.renderLink &&
    hit.renderMention === opts.renderMention &&
    hit.onImageActivate === opts.onImageActivate &&
    hit.embeds === opts.embeds &&
    hit.onCodeHighlight === opts.onCodeHighlight
  ) {
    return hit.el;
  }
  const el = build();
  blockCache.set(block, { ...opts, el });
  return el;
}

function wrapMark(type: MarkType, mark: Mark, child: ReactNode, plainLinks: boolean): ReactNode {
  switch (type) {
    case 'bold':
      return <strong>{child}</strong>;
    case 'italic':
      return <em>{child}</em>;
    case 'underline':
      return <u>{child}</u>;
    case 'strike':
      return <s>{child}</s>;
    case 'code':
      return <code>{child}</code>;
    case 'textColor': {
      // Resolve the palette key to a token-backed var. An unknown key yields no
      // wrapper (never emit an empty `style`).
      const value = mark.type === 'textColor' ? textColorVar(mark.color) : undefined;
      return value ? <span style={{ color: value }}>{child}</span> : child;
    }
    case 'bgColor': {
      const value = mark.type === 'bgColor' ? bgColorVar(mark.color) : undefined;
      return value ? <span style={{ backgroundColor: value }}>{child}</span> : child;
    }
    case 'link': {
      // The `renderLink` substitution is handled in `renderInlines` (which coalesces
      // contiguous same-href runs into one logical link); here we only emit the
      // default <a> for the unsubstituted path.
      if (plainLinks) return <span data-link="">{child}</span>;
      const href = mark.type === 'link' ? safeHref(mark.href) : undefined;
      return (
        <a href={href} rel="noopener noreferrer">
          {child}
        </a>
      );
    }
    case 'mention':
      return (
        <span
          data-mention
          data-mention-id={mark.type === 'mention' ? mark.id : undefined}
          data-mention-label={mark.type === 'mention' ? mark.label : undefined}
        >
          {child}
        </span>
      );
    default:
      return child;
  }
}

function renderRun(run: Inline, key: string, plainLinks = false): ReactNode {
  const present = MARK_ORDER.filter((t) => run.marks.some((m) => m.type === t));
  let node: ReactNode = run.text;
  // Wrap innermost-first so present[0] (link) ends up outermost.
  for (let i = present.length - 1; i >= 0; i -= 1) {
    const type = present[i];
    const mark = run.marks.find((m) => m.type === type)!;
    node = wrapMark(type, mark, node, plainLinks);
  }
  return <Fragment key={key}>{node}</Fragment>;
}

function renderInlines(inlines: Inline[], opts: ResolvedOptions): ReactNode {
  const out: ReactNode[] = [];
  let i = 0;
  while (i < inlines.length) {
    const run = inlines[i];
    const mm = run.marks.find((m) => m.type === 'mention');
    const mention = mm && mm.type === 'mention' ? { id: mm.id, label: mm.label } : null;
    if (opts.renderMention && mention) {
      // Coalesce contiguous runs that share this exact mention (same id AND label)
      // into ONE logical mention, so a mention split across runs (e.g. internal
      // formatting, HTML import) resolves to a single chip — not one per run.
      let j = i;
      let text = '';
      while (j < inlines.length) {
        const m = inlines[j].marks.find((mk) => mk.type === 'mention');
        if (!m || m.type !== 'mention' || m.id !== mention.id || m.label !== mention.label) break;
        text += inlines[j].text;
        j += 1;
      }
      const fallback = (
        <span data-mention data-mention-id={mention.id} data-mention-label={mention.label}>
          {text}
        </span>
      );
      const custom = opts.renderMention(mention, fallback);
      if (custom !== fallback) {
        // Substituted: one node for the whole span. In the editor it's an atomic,
        // non-editable widget tagged with the span's MODEL length (`data-len`).
        const mkey = `m${i}:${mention.id}:${mention.label}`;
        out.push(
          opts.editable ? (
            <span key={mkey} data-rich-mention data-len={text.length} contentEditable={false}>
              {custom}
            </span>
          ) : (
            <Fragment key={mkey}>{custom}</Fragment>
          ),
        );
        i = j;
        continue;
      }
      // Consumer declined → fall through to the link/default handling below.
    }
    const lm = run.marks.find((m) => m.type === 'link');
    const linkHref = lm && lm.type === 'link' ? lm.href : null;
    const safe = opts.renderLink && linkHref != null ? safeHref(linkHref) : undefined;
    if (safe) {
      // Coalesce contiguous runs that share this exact link href into ONE logical
      // link, so a link split across runs (e.g. internal formatting, HTML import)
      // resolves to a single chip — not one chip per run.
      let j = i;
      let text = '';
      while (j < inlines.length) {
        const m = inlines[j].marks.find((mm) => mm.type === 'link');
        if (!m || m.type !== 'link' || m.href !== linkHref) break;
        text += inlines[j].text;
        j += 1;
      }
      const fallback = (
        <a href={safe} rel="noopener noreferrer">
          {text}
        </a>
      );
      const custom = opts.renderLink!({ href: safe, text }, fallback);
      if (custom !== fallback) {
        // Substituted: one node for the whole span. In the editor it's an atomic,
        // non-editable widget tagged with the span's MODEL length (`data-len`).
        const lkey = `l${i}:${linkHref}`;
        out.push(
          opts.editable ? (
            <span key={lkey} data-rich-link data-len={text.length} contentEditable={false}>
              {custom}
            </span>
          ) : (
            <Fragment key={lkey}>{custom}</Fragment>
          ),
        );
        i = j;
        continue;
      }
      // Consumer declined → fall through to normal per-run rendering (default <a>).
    }
    // Key folds in the run's mark signature (not just its index): when a run's
    // formatting changes, React replaces its subtree cleanly instead of re-wrapping
    // a live contentEditable text node in place (which orphaned text / reset colors).
    out.push(renderRun(run, `${i}:${marksSignature(run.marks)}`, opts.plainLinks));
    i += 1;
  }
  return out;
}

function blockContent(block: Block, opts: ResolvedOptions): ReactNode {
  if (opts.editable && runsLength(block.inlines) === 0) return <br />;
  return renderInlines(block.inlines, opts);
}

// Build the element for a single NON-LIST block. Pure in (block, opts): no
// position/index/depth/neighbor input (the effective depths computed in renderDoc
// are consumed only by the list path). Every branch returns a single top-level
// element carrying `key={block.id}` — so caching + reusing the reference preserves
// the key and lets React skip reconciling the block.
function buildBlock(block: Block, opts: ResolvedOptions): ReactElement {
  const anchor = opts.editable ? { 'data-block-id': block.id } : undefined;
  switch (block.type) {
    case 'heading': {
      const Tag = `h${block.level ?? 1}` as 'h1' | 'h2' | 'h3';
      return (
        <Tag key={block.id} {...anchor}>
          {blockContent(block, opts)}
        </Tag>
      );
    }
    case 'blockquote':
      return (
        <blockquote key={block.id} {...anchor}>
          {blockContent(block, opts)}
        </blockquote>
      );
    case 'code_block':
      return (
        <RichTextCodeBlock
          key={block.id}
          block={block}
          editable={opts.editable}
          onHighlight={opts.onCodeHighlight}
        />
      );
    case 'divider':
      return opts.editable ? (
        <figure key={block.id} {...anchor} contentEditable={false}>
          <hr />
        </figure>
      ) : (
        <hr key={block.id} />
      );
    case 'attachment':
      return (
        <figure
          key={block.id}
          {...anchor}
          contentEditable={false}
          data-attachment=""
          data-align={block.align || undefined}
        >
          <RichTextAttachment
            block={block}
            editable={opts.editable}
            onImageActivate={opts.onImageActivate}
          />
        </figure>
      );
    case 'linkCard':
      return (
        <figure key={block.id} {...anchor} contentEditable={false} data-link-card-block="">
          <RichTextLinkCard block={block} editable={opts.editable} renderLink={opts.renderLink} />
        </figure>
      );
    case 'embed':
      return (
        <figure
          key={block.id}
          {...anchor}
          contentEditable={false}
          data-embed=""
          data-align={block.align || undefined}
        >
          {/* Keyed on provider + href: privacy consent never carries over to a new src. */}
          <RichTextEmbed
            key={`${block.provider}\0${block.href}`}
            block={block}
            embeds={opts.embeds}
            editable={opts.editable}
          />
        </figure>
      );
    case 'paragraph':
    default:
      return (
        <p key={block.id} {...anchor}>
          {blockContent(block, opts)}
        </p>
      );
  }
}

// Cache wrapper for a non-list block: returns the cached element when the block
// reference AND the relevant options are unchanged, otherwise builds + stores it.
function renderBlock(block: Block, opts: ResolvedOptions): ReactElement {
  return cachedBlockEl(block, opts, () => buildBlock(block, opts));
}

type ListTag = 'ul' | 'ol' | 'checklist';

interface ListItemNode {
  key: string;
  block: Block;
  content: ReactNode;
  // Usually one nested list; two or more when the nested run switches type
  // to/from checklist at the same depth.
  children: ReactNode[];
}

const isChecklist = (block: Block) => block.type === 'checklist_item';

// The checklist checkbox: named by the item's text span (fallback: i18n label when
// empty). Without `onToggleCheck` (read-only or editable) it is disabled — visible, not operable.
function ChecklistBox({
  block,
  labelled,
  opts,
}: {
  block: Block;
  labelled: boolean;
  opts: ResolvedOptions;
}) {
  const t = useTranslation();
  const checked = block.checked === true;
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={!opts.onToggleCheck}
      onChange={() => opts.onToggleCheck?.(block.id, !checked)}
      {...(labelled
        ? { 'aria-labelledby': labelId(block, opts) }
        : { 'aria-label': t('richText.checklistItem') })}
    />
  );
}

// Collect a list starting at `start`, at its base (effective) depth; items one
// level deeper recurse into a child list attached to the preceding item. Because
// `eff` is gap-free, a deeper run is always exactly base+1, so every item lands
// in exactly one list — no item is overwritten. Returns the items + next index.
function collectList(
  blocks: Block[],
  start: number,
  end: number,
  eff: number[],
  opts: ResolvedOptions,
): { tag: ListTag; items: ListItemNode[]; next: number } {
  const baseDepth = eff[start];
  const checklist = isChecklist(blocks[start]);
  const tag = checklist ? 'checklist' : blocks[start].type === 'ordered_item' ? 'ol' : 'ul';
  const items: ListItemNode[] = [];
  let i = start;
  while (i < end && isListItem(blocks[i])) {
    const d = eff[i];
    if (d < baseDepth) break;
    if (d > baseDepth) {
      const sub = collectList(blocks, i, end, eff, opts);
      if (items.length > 0)
        items[items.length - 1].children.push(
          <Fragment key={blocks[i].id}>{renderListTree(sub.tag, sub.items, opts)}</Fragment>,
        );
      i = sub.next;
      continue;
    }
    // A switch to/from checklist at the base depth closes this list (GFM: an
    // interrupted ordered run restarts at 1). Bullet/ordered mixing is unchanged.
    if (isChecklist(blocks[i]) !== checklist) break;
    items.push({
      key: blocks[i].id,
      block: blocks[i],
      content: blockContent(blocks[i], opts),
      children: [],
    });
    i += 1;
  }
  return { tag, items, next: i };
}

function renderListTree(tag: ListTag, items: ListItemNode[], opts: ResolvedOptions): ReactNode {
  const anchor = (it: ListItemNode) => (opts.editable ? { 'data-block-id': it.block.id } : {});
  if (tag !== 'checklist') {
    const Tag = tag;
    return (
      <Tag>
        {items.map((it) => (
          <li key={it.key} {...anchor(it)}>
            {it.content}
            {it.children}
          </li>
        ))}
      </Tag>
    );
  }
  // Label ids are unique per document; `idPrefix` keeps them unique across surfaces.
  // role="list": Safari/VoiceOver drop list semantics from a `list-style: none` <ul>.
  return (
    <ul data-type="checklist" role="list">
      {items.map((it) => {
        const box = (
          <ChecklistBox block={it.block} labelled={runsLength(it.block.inlines) > 0} opts={opts} />
        );
        return (
          <li key={it.key} {...anchor(it)}>
            {/* Editable: a non-editable widget outside the text span, so caret offsets skip it. */}
            {/* pointerdown preventDefault: a click toggles without moving the editor's caret/focus. */}
            {opts.editable ? (
              <span contentEditable={false} onPointerDown={(e) => e.preventDefault()}>
                {box}
              </span>
            ) : (
              box
            )}
            <span id={labelId(it.block, opts)}>{it.content}</span>
            {it.children}
          </li>
        );
      })}
    </ul>
  );
}

interface RenderCtx {
  blocks: Block[];
  eff: number[];
  // resolveTree: `depth` per index (a container's body is the following run of
  // deeper blocks) and, inside a table, each child's `cell`.
  tree: Tree;
  opts: ResolvedOptions;
}

// Render the sibling run `[start, end)`: lists grouped (bounded by `end`, so a
// list never merges across a container edge), containers recurse into their body.
function renderRange(ctx: RenderCtx, start: number, end: number): ReactNode[] {
  const { blocks, eff, opts } = ctx;
  const { depth } = ctx.tree;
  const out: ReactNode[] = [];
  let i = start;
  while (i < end) {
    const block = blocks[i];
    if (isListItem(block)) {
      const { tag, items, next } = collectList(blocks, i, end, eff, opts);
      out.push(<Fragment key={`list-${block.id}`}>{renderListTree(tag, items, opts)}</Fragment>);
      i = next;
    } else if (isContainer(block)) {
      let bodyEnd = i + 1;
      while (bodyEnd < end && depth[bodyEnd] > depth[i]) bodyEnd += 1;
      out.push(
        block.type === 'table'
          ? renderTable(ctx, i)
          : renderContainer(block, renderRange(ctx, i + 1, bodyEnd), opts),
      );
      // Over-cap table content (past MAX_TABLE_*) shows as blocks after the table.
      if (block.type === 'table')
        for (const [s, e] of overflowUnits(blocks, ctx.tree, i))
          out.push(...renderRange(ctx, s, e));
      i = bodyEnd;
    } else {
      out.push(renderBlock(block, opts));
      i += 1;
    }
  }
  return out;
}

// A table: each cell's units (cellUnits; stale cells already dropped) gathered
// into one sub-list in document order, so a list split by another cell's blocks
// still groups. An empty cell: a virtual empty paragraph in the editor only.
function renderTable(ctx: RenderCtx, index: number): ReactElement {
  const units = cellUnits(ctx.tree, index);
  const cell = (key: string): RichTextTableCell => {
    const idx = (units.get(key) ?? []).flatMap(([s, e]) =>
      Array.from({ length: e - s }, (_, k) => s + k),
    );
    const pick = <T,>(v: T[]) => idx.map((k) => v[k]);
    const blocks = pick(ctx.blocks);
    // No text: only text blocks, all empty (an image, callout label or toggle name is content).
    const empty = blocks.every(
      (b) =>
        b.type !== 'attachment' &&
        b.type !== 'linkCard' &&
        b.type !== 'embed' &&
        !isContainer(b) &&
        runsLength(b.inlines) === 0,
    );
    if (idx.length === 0)
      return {
        body: ctx.opts.editable ? (
          <p>
            <br />
          </p>
        ) : null,
        empty,
      };
    const { tree } = ctx;
    const sub: Tree = {
      parent: pick(tree.parent),
      depth: pick(tree.depth),
      cell: pick(tree.cell),
      hidden: pick(tree.hidden),
      overflow: pick(tree.overflow),
      body: pick(tree.body),
      bodyCell: pick(tree.bodyCell),
    };
    return {
      body: renderRange({ blocks, eff: pick(ctx.eff), tree: sub, opts: ctx.opts }, 0, idx.length),
      empty,
    };
  };
  const table = ctx.blocks[index];
  return (
    <RichTextTable
      key={table.id}
      table={table}
      cell={cell}
      editable={ctx.opts.editable}
      resizable={ctx.opts.resizableTables === true}
      focusable={ctx.opts.activeTable === table.id}
    />
  );
}

// Not cached: the output depends on the children. An empty body (malformed peer
// doc) renders a virtual empty paragraph in the editor only — never written back.
function renderContainer(block: Block, body: ReactNode[], opts: ResolvedOptions): ReactElement {
  if (opts.editable && body.length === 0) {
    body = [
      <p key="virtual">
        <br />
      </p>,
    ];
  }
  if (block.type === 'callout') {
    const tone = calloutTone(block.tone);
    return (
      <RichTextCallout
        key={block.id}
        tone={tone}
        icon={calloutIcon(block.icon)}
        containerId={opts.editable ? block.id : undefined}
      >
        {body}
      </RichTextCallout>
    );
  }
  // toggle
  if (opts.editable) {
    const bodyId = toggleBodyId(block.id, opts.idPrefix);
    const open = opts.toggleOpen?.(block.id) ?? true;
    return (
      <div key={block.id} data-container-id={block.id}>
        {opts.onToggleOpen && (
          <ToggleChevron
            id={block.id}
            bodyId={bodyId}
            summaryId={labelId(block, opts)}
            open={open}
            onToggle={opts.onToggleOpen}
            caretRoute={opts.caretToggles === true}
          />
        )}
        <p data-block-id={block.id} id={labelId(block, opts)}>
          {blockContent(block, opts)}
        </p>
        <div id={bodyId} hidden={!open || undefined}>
          {body}
        </div>
      </div>
    );
  }
  return (
    <details key={block.id} open={block.defaultOpen === true}>
      <ToggleSummary block={block} opts={opts} />
      <div data-toggle-body="">{body}</div>
    </details>
  );
}

// Editable toggle chevron: a non-editable island beside the summary (so caret
// offsets skip it), described by the summary so each "Expand" says which toggle.
// pointerdown preventDefault: a click opens/closes without moving the editor's
// caret or focus.
function ToggleChevron({
  id,
  bodyId,
  summaryId,
  open,
  onToggle,
  caretRoute,
}: {
  id: string;
  bodyId: string;
  summaryId: string;
  open: boolean;
  onToggle: (blockId: string, open: boolean) => void;
  caretRoute: boolean;
}) {
  const t = useTranslation();
  return (
    <span contentEditable={false} data-toggle-control="">
      <button
        type="button"
        // With a caret, not a Tab stop (Tab out of the editor must not walk every
        // chevron): ⌘/Ctrl+Enter in the summary is the keyboard route. Without one
        // (read-only), the chevron is the only keyboard route, so it stays tabbable.
        tabIndex={caretRoute ? -1 : undefined}
        aria-keyshortcuts={caretRoute ? 'Control+Enter Meta+Enter' : undefined}
        aria-expanded={open}
        aria-controls={bodyId}
        aria-describedby={summaryId}
        aria-label={t(open ? 'richTextEditor.toggleCollapse' : 'richTextEditor.toggleExpand')}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => onToggle(id, !open)}
      >
        <ChevronRight size={16} aria-hidden="true" data-toggle-chevron="" />
      </button>
    </span>
  );
}

// Read-only summary. A `<summary>` is itself the control, so its content stays
// non-interactive: no `renderLink`/`renderMention` substitution, links as
// styled text. An empty summary gets a hidden fallback name.
function ToggleSummary({ block, opts }: { block: Block; opts: ResolvedOptions }) {
  const t = useTranslation();
  return (
    <summary>
      <ChevronRight size={16} aria-hidden="true" data-toggle-chevron="" />
      {runsLength(block.inlines) === 0 ? (
        <VisuallyHidden data-rich-text-chrome="">{t('richText.toggleUntitled')}</VisuallyHidden>
      ) : (
        renderInlines(block.inlines, {
          ...opts,
          renderLink: undefined,
          renderMention: undefined,
          plainLinks: true,
        })
      )}
    </summary>
  );
}

/**
 * Render a `RichDoc` to React nodes.
 *
 * Blocks map to semantic elements (`<p>`, `<h1|h2|h3>`, `<blockquote>`,
 * `<pre><code>`, `<hr>`). Consecutive list-item blocks are grouped back into `<ul>`/`<ol>`
 * trees, with nesting reconstructed from each item's `depth` (the flat model is
 * lossy-free: depths are normalized gap-free first, so malformed depth jumps
 * never drop items). Inline runs render as nested mark tags in a deterministic
 * order (`link` outermost … `code` innermost). Block `id` is the React key. An
 * empty document renders nothing. Containers render their body inside: a
 * `callout` as an `<aside>` (tone icon or emoji + hidden tone label), a `toggle`
 * as `<details>`/`<summary>` (`open` from `defaultOpen`), a `table` as a
 * `<table>` (rows × columns; header row in `<thead>` with `<th scope="col">`)
 * inside a labelled, focusable horizontal-scroll region; a malformed `parent`
 * reads as top level and a block in a missing row/column is not rendered.
 * `code_block` content renders as plain text, then syntax-highlighted once the lazy highlighter loads when its `language`
 * is a known one (unknown or absent = plain).
 *
 * Pass `{ editable: true }` to add `data-block-id` anchors on every block element
 * and render empty blocks with a `<br>` (required for contentEditable caret placement).
 * Read-only output (default) is byte-identical to the pre-options behaviour.
 */
export function renderDoc(doc: RichDoc, options: RenderDocOptions = {}): ReactNode {
  const opts: ResolvedOptions = {
    editable: options.editable ?? false,
    renderLink: options.renderLink,
    renderMention: options.renderMention,
    onImageActivate: options.onImageActivate,
    embeds: options.embeds,
    onToggleCheck: options.onToggleCheck,
    idPrefix: options.idPrefix,
    onCodeHighlight: options.onCodeHighlight,
    toggleOpen: options.toggleOpen,
    onToggleOpen: options.onToggleOpen,
    caretToggles: options.caretToggles,
    resizableTables: options.resizableTables,
    activeTable: options.activeTable,
  };
  return renderRange(
    { blocks: doc.blocks, eff: effectiveDepths(doc.blocks), tree: resolveTree(doc.blocks), opts },
    0,
    doc.blocks.length,
  );
}
