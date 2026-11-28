// toMarkdown.ts — serialize a RichDoc to Markdown (CommonMark + GFM strikethrough,
// restricted to the model). The inverse of fromMarkdown. Lossy: underline has no
// Markdown syntax and is dropped — use toHtml for full fidelity.
import type { RichDoc, Block, Inline, MarkType } from './model';
import { runsText } from './inlines';
import { safeHref } from './safeHref';
import { isListItem, effectiveDepths } from './listDepths';
import { attachmentIsImage } from './attachment';
import { calloutTone, isContainer, resolveTree } from './containers';
import { inlines as inlinesHtml } from './toHtml';

// Callout tone → GitHub alert type.
const ALERT: Record<string, string> = {
  info: 'NOTE',
  success: 'TIP',
  neutral: 'IMPORTANT',
  warning: 'WARNING',
  danger: 'CAUTION',
};

/** Backslash-escape inline specials so literal chars don't become formatting. */
function escapeMd(s: string): string {
  return s.replace(/[\\*_`[\]]/g, (c) => `\\${c}`);
}

/** Escape a leading block marker (or a `<` that could open an HTML block) at the very start. */
function escapeLineStart(s: string): string {
  return s.replace(/^(\s*)([#>+-]|<(?=[A-Za-z/!?])|\d+\.)/, '$1\\$2');
}

// Inline marks innermost → outermost (link applied last, outermost).
const MARKERS: { type: MarkType; open: string; close: string }[] = [
  { type: 'code', open: '`', close: '`' },
  { type: 'strike', open: '~~', close: '~~' },
  { type: 'italic', open: '*', close: '*' },
  { type: 'bold', open: '**', close: '**' },
];

function inlineRun(run: Inline): string {
  const isCode = run.marks.some((m) => m.type === 'code');
  // Code content is verbatim; other text is MD-escaped. textColor/bgColor marks
  // have no Markdown representation and are dropped (like underline) — the run's
  // text passes through unchanged with no color markup.
  let text = isCode ? run.text : escapeMd(run.text);
  for (const m of MARKERS) {
    if (run.marks.some((mk) => mk.type === m.type)) text = `${m.open}${text}${m.close}`;
  }
  const linkMark = run.marks.find((m) => m.type === 'link');
  if (linkMark && linkMark.type === 'link') text = `[${text}](${safeHref(linkMark.href) ?? ''})`;
  return text;
}

function blockMd(block: Block, depth: number): string {
  if (block.type === 'divider') return '---';
  if (block.type === 'code_block') {
    // Info string clamped to [\w+#.-]: a stored backtick/newline can't break the fence.
    const info = (block.language ?? '').replace(/[^\w+#.-]/g, '');
    return '```' + info + '\n' + runsText(block.inlines) + '\n```';
  }
  if (block.type === 'attachment') {
    // Only finalized attachments serialize; in-flight/failed uploads emit nothing.
    if (block.status && block.status !== 'ready') return '';
    // An unsafe src drops the whole block (consistent with toHtml) rather than
    // emitting an empty-URL link.
    const url = safeHref(block.src ?? '');
    if (url === undefined) return '';
    return attachmentIsImage(block)
      ? `![${block.alt ?? block.name ?? ''}](${url})`
      : `[${block.name ?? url}](${url})`;
  }
  const inline = escapeLineStart(block.inlines.map(inlineRun).join(''));
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.level ?? 1)} ${inline}`;
    case 'blockquote':
      return `> ${inline}`;
    case 'bullet_item':
      return `${'  '.repeat(depth)}- ${inline}`;
    case 'ordered_item':
      return `${'  '.repeat(depth)}1. ${inline}`;
    case 'checklist_item':
      return `${'  '.repeat(depth)}- [${block.checked ? 'x' : ' '}] ${inline}`;
    case 'paragraph':
    default:
      return inline;
  }
}

/**
 * Serialize a `RichDoc` to Markdown (CommonMark + GFM strikethrough), the inverse
 * of `fromMarkdown`. Lossy: **underline and text/background color are dropped** (no
 * Markdown syntax — use `toHtml` for full fidelity) and **mentions degrade to plain
 * `@label` text** (the id is not representable in Markdown — `toHtml`/`fromHtml`
 * preserve mentions); a callout becomes a GitHub alert (`> [!NOTE]` …, its icon is
 * dropped) and a toggle a raw `<details>` block; tables aren't modeled; MD-special escaping
 * is best-effort.
 *
 * @example
 * const md = toMarkdown(doc); // '# Title\n\n- one\n- two'
 */
export function toMarkdown(doc: RichDoc): string {
  return seqMd(
    doc.blocks,
    0,
    doc.blocks.length,
    effectiveDepths(doc.blocks),
    resolveTree(doc.blocks).depth,
  );
}

/** Serialize the sibling sequence `[start, end)`; a container recurses into its subtree. */
function seqMd(
  blocks: Block[],
  start: number,
  end: number,
  eff: number[],
  depth: number[],
): string {
  let out = '';
  let prev: Block | undefined;
  let i = start;
  while (i < end) {
    const b = blocks[i];
    if (prev) {
      // Consecutive list items stay in one list (single newline) — a blank line
      // ends the whole list, flattening any deeper item that follows. Only a
      // bullet↔ordered switch INTO a top-level item gets a blank line (cosmetic: a marker-kind
      // change starts a new list anyway; checklist items are `-` bullets).
      const ordered = (x: Block) => x.type === 'ordered_item';
      const sameList =
        isListItem(prev) && isListItem(b) && !(eff[i] === 0 && ordered(prev) !== ordered(b));
      out += sameList ? '\n' : '\n\n';
    }
    prev = b;
    if (!isContainer(b)) {
      out += blockMd(b, isListItem(b) ? eff[i] : 0);
      i += 1;
      continue;
    }
    let stop = i + 1;
    while (stop < end && depth[stop] > depth[i]) stop += 1;
    const body = seqMd(blocks, i + 1, stop, eff, depth);
    if (b.type === 'callout') {
      // GitHub alert; the icon has no Markdown form and is not exported.
      const lines = [`[!${ALERT[calloutTone(b.tone)]}]`, ...(body ? body.split('\n') : [])];
      out += lines.map((l) => (l ? `> ${l}` : '>')).join('\n');
    } else {
      // Raw HTML block (GFM); the summary is HTML since Markdown isn't parsed there.
      out += `<details${b.defaultOpen ? ' open' : ''}>\n<summary>${inlinesHtml(b)}</summary>\n\n${body}\n\n</details>`;
    }
    i = stop;
  }
  return out;
}
