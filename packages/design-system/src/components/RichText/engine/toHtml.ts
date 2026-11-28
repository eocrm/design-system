// toHtml.ts — serialize a RichDoc to a compact HTML string. The inverse of
// fromHtml; mirrors renderDoc's structure (block elements, mark nesting order,
// list-depth grouping) but emits a string. Text/attributes are escaped and hrefs
// run through safeHref, so output is injection-safe. Lossless for the model
// (underline → <u>), so fromHtml(toHtml(doc)) reproduces the document.
import type { RichDoc, Block, Inline, Mark, MarkType } from './model';
import { runsText } from './inlines';
import { escapeHtml, escapeAttr } from './escape';
import { safeHref } from './safeHref';
import { textColorVar, bgColorVar } from './colorMarks';
import { isListItem, effectiveDepths } from './listDepths';
import { attachmentIsImage } from './attachment';
import { MARK_ORDER } from './marks';
import { calloutIcon, calloutTone, isContainer, resolveTree } from './containers';

/** Wrap an already-escaped HTML string in one mark's tag. */
function wrapMark(type: MarkType, mark: Mark, inner: string): string {
  switch (type) {
    case 'bold':
      return `<strong>${inner}</strong>`;
    case 'italic':
      return `<em>${inner}</em>`;
    case 'underline':
      return `<u>${inner}</u>`;
    case 'strike':
      return `<s>${inner}</s>`;
    case 'code':
      return `<code>${inner}</code>`;
    case 'textColor': {
      // Resolve the palette key to a token-backed var; an unknown key drops the
      // wrapper (never emit an empty/bogus style). The value is from a fixed
      // allowlist, so it needs no attribute escaping.
      const value = mark.type === 'textColor' ? textColorVar(mark.color) : undefined;
      return value ? `<span style="color:${value}">${inner}</span>` : inner;
    }
    case 'bgColor': {
      const value = mark.type === 'bgColor' ? bgColorVar(mark.color) : undefined;
      return value ? `<span style="background-color:${value}">${inner}</span>` : inner;
    }
    case 'link': {
      const safe = mark.type === 'link' ? safeHref(mark.href) : undefined;
      if (safe === undefined) return inner; // unsafe href → drop the anchor, keep text
      return `<a href="${escapeAttr(safe)}" rel="noopener noreferrer">${inner}</a>`;
    }
    case 'mention': {
      if (mark.type !== 'mention') return inner;
      return `<span data-mention-id="${escapeAttr(mark.id)}" data-mention-label="${escapeAttr(mark.label)}">${inner}</span>`;
    }
    default:
      return inner;
  }
}

/** Serialize one inline run: escaped text wrapped innermost-first. */
function inlineRun(run: Inline): string {
  const present = MARK_ORDER.filter((t) => run.marks.some((m) => m.type === t));
  let html = escapeHtml(run.text);
  for (let i = present.length - 1; i >= 0; i -= 1) {
    const type = present[i];
    const mark = run.marks.find((m) => m.type === type)!;
    html = wrapMark(type, mark, html);
  }
  return html;
}

/** INTERNAL. A block's inline content as HTML (also used for toMarkdown's `<summary>`). */
export const inlines = (block: Block): string => block.inlines.map(inlineRun).join('');

/** Serialize a contiguous run of list items starting at `start` (its base depth). */
function listHtml(blocks: Block[], start: number, end: number, eff: number[]): [string, number] {
  const base = eff[start];
  const checklist = blocks[start].type === 'checklist_item';
  const tag = blocks[start].type === 'ordered_item' ? 'ol' : 'ul';
  const items: string[] = [];
  let i = start;
  while (i < end && isListItem(blocks[i])) {
    const d = eff[i];
    if (d < base) break;
    if (d > base) {
      const [child, next] = listHtml(blocks, i, end, eff);
      if (items.length > 0) {
        items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, `${child}</li>`);
      }
      i = next;
      continue;
    }
    // A bullet/ordered ↔ checklist switch at the same depth closes this list.
    if ((blocks[i].type === 'checklist_item') !== checklist) break;
    items.push(
      checklist
        ? `<li data-checked="${blocks[i].checked === true}"><input type="checkbox"${blocks[i].checked === true ? ' checked' : ''} disabled>${inlines(blocks[i])}</li>`
        : `<li>${inlines(blocks[i])}</li>`,
    );
    i += 1;
  }
  const open = checklist ? '<ul data-type="checklist">' : `<${tag}>`;
  return [`${open}${items.join('')}</${tag}>`, i];
}

function blockHtml(block: Block): string {
  switch (block.type) {
    case 'heading': {
      // Clamp to the model's h1–h3 range so a hand-built doc with an out-of-range
      // level never emits a malformed <undefined>/<h0> tag.
      const tag = `h${Math.min(3, Math.max(1, block.level ?? 1))}`;
      return `<${tag}>${inlines(block)}</${tag}>`;
    }
    case 'blockquote':
      return `<blockquote>${inlines(block)}</blockquote>`;
    case 'code_block':
      return `<pre><code${block.language ? ` class="language-${escapeAttr(block.language)}"` : ''}>${escapeHtml(runsText(block.inlines))}</code></pre>`;
    case 'divider':
      return '<hr>';
    case 'attachment': {
      // Only finalized (ready/absent-status) attachments serialize; in-flight or
      // failed uploads emit nothing.
      if (block.status && block.status !== 'ready') return '';
      const safe = safeHref(block.src ?? '');
      if (safe === undefined) return '';
      if (attachmentIsImage(block)) {
        const alt = escapeAttr(block.alt ?? block.name ?? '');
        const widthAttr = typeof block.width === 'number' ? ` width="${block.width}"` : '';
        const heightAttr = typeof block.height === 'number' ? ` height="${block.height}"` : '';
        const figStyle =
          block.align === 'center' || block.align === 'right'
            ? ` style="text-align:${block.align}"`
            : '';
        return `<figure${figStyle}><img src="${escapeAttr(safe)}" alt="${alt}"${widthAttr}${heightAttr}></figure>`;
      }
      return `<a href="${escapeAttr(safe)}" download>${escapeHtml(block.name ?? safe)}</a>`;
    }
    case 'paragraph':
    default:
      return `<p>${inlines(block)}</p>`;
  }
}

/**
 * Serialize a `RichDoc` to a compact HTML string (the inverse of `fromHtml`).
 * Text and attributes are escaped and hrefs run through `safeHref`, so the output
 * is injection-safe. Lossless for the model — `fromHtml(toHtml(doc))` reproduces
 * the document structurally.
 *
 * @remarks An unsafe href (rejected by `safeHref`) drops the `<a>` wrapper and
 * emits the bare text — unlike `renderDoc`, which keeps a hrefless `<a>`. Both are
 * safe and `fromHtml(toHtml(doc))` stays consistent (neither yields a link mark).
 *
 * @example
 * const html = toHtml(doc); // '<h2>Title</h2><p>Hello <strong>world</strong></p>'
 */
export function toHtml(doc: RichDoc): string {
  return seqHtml(
    doc.blocks,
    0,
    doc.blocks.length,
    effectiveDepths(doc.blocks),
    resolveTree(doc.blocks).depth,
  );
}

/** Serialize the sibling sequence `[start, end)`; a container recurses into its subtree. */
function seqHtml(
  blocks: Block[],
  start: number,
  end: number,
  eff: number[],
  depth: number[],
): string {
  let out = '';
  let i = start;
  while (i < end) {
    const b = blocks[i];
    if (isListItem(b)) {
      const [html, next] = listHtml(blocks, i, end, eff);
      out += html;
      i = next;
    } else if (isContainer(b)) {
      let stop = i + 1;
      while (stop < end && depth[stop] > depth[i]) stop += 1;
      const body = seqHtml(blocks, i + 1, stop, eff, depth);
      if (b.type === 'callout') {
        const icon = calloutIcon(b.icon);
        out += `<aside data-callout data-tone="${calloutTone(b.tone)}"${icon ? ` data-icon="${escapeAttr(icon)}"` : ''}>${body}</aside>`;
      } else {
        out += `<details data-toggle${b.defaultOpen ? ' open' : ''}><summary>${inlines(b)}</summary>${body}</details>`;
      }
      i = stop;
    } else {
      out += blockHtml(b);
      i += 1;
    }
  }
  return out;
}
