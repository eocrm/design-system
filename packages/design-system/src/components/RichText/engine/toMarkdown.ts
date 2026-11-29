// toMarkdown.ts — serialize a RichDoc to Markdown (CommonMark + GFM strikethrough,
// restricted to the model). The inverse of fromMarkdown. Lossy: underline has no
// Markdown syntax and is dropped — use toHtml for full fidelity.
import type { RichDoc, Block, Inline, MarkType } from './model';
import { runsText } from './inlines';
import { safeHref } from './safeHref';
import { isListItem, effectiveDepths } from './listDepths';
import { attachmentIsImage } from './attachment';
import { isHttpUrl, linkParagraph } from './linkCard';
import type { Tree } from './containers';
import {
  calloutTone,
  cellUnits,
  gridIds,
  isContainer,
  resolveTree,
  overflowUnits,
} from './containers';
import { inlines as inlinesHtml, toHtml } from './toHtml';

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
  if (block.type === 'linkCard' || block.type === 'embed') {
    // Both degrade to a link paragraph, exactly as an inline link whose text is the title (or href).
    if (!block.href || !isHttpUrl(block.href)) return '';
    block = linkParagraph(block.href, block.title);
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
 * dropped) and a toggle a raw `<details>` block; a table a GFM pipe table when its
 * header row is on and every cell is one plain paragraph (`|` escaped), else a
 * raw HTML `<table>`; a link card or embed a `[title](href)` link paragraph; MD-special escaping is best-effort.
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
    resolveTree(doc.blocks),
  );
}

/**
 * Table `index` as a GFM pipe table when the header row is on and every
 * live cell is empty or one paragraph with no `\` before a `|` (alignment row
 * `---`; `|` escaped, line breaks become spaces); otherwise as its raw `toHtml`
 * markup.
 */
function tableMd(blocks: Block[], index: number, tree: Tree): string {
  const t = blocks[index];
  const { rows, cols } = gridIds(t);
  if (rows.length === 0 || cols.length === 0) return '';
  const units = cellUnits(tree, index);
  const plain = (key: string): string | undefined => {
    const us = units.get(key);
    if (!us) return '';
    const [s, e] = us[0];
    if (us.length !== 1 || e !== s + 1 || blocks[s].type !== 'paragraph') return undefined;
    const md = blocks[s].inlines.map(inlineRun).join('').replace(/\n/g, ' ');
    // A `\` before a `|` (code keeps it verbatim) would turn the escaped pipe
    // back into a cell split. Plain text's escaped backslash before a pipe
    // (`\\|`) trips this too: conservative (a raw table) but still correct.
    if (md.includes('\\|')) return undefined;
    return md.replace(/\|/g, '\\|');
  };
  const grid = rows.map((r) => cols.map((c) => plain(`${r}:${c}`)));
  if (t.headerRow !== true || grid.some((row) => row.includes(undefined))) {
    // The table alone (its live cells' units); over-cap content is Markdown after it.
    const live = [...units.values()].flat().sort((a, b) => a[0] - b[0]);
    // A line opening with ``` / ~~~ (a cell code block's raw newlines) would read
    // as a fence to mdToHtml, which skips fenced lines when matching </table>:
    // entity-encode that leading run (fromHtml decodes it to the same text).
    return toHtml({ blocks: [t, ...live.flatMap(([s, e]) => blocks.slice(s, e))] }).replace(
      /^([ \t]*)(`{3,}|~{3,})/gm,
      (_, sp: string, run: string) =>
        sp + run.replace(/./g, (c) => (c === '`' ? '&#96;' : '&#126;')),
    );
  }
  return [grid[0], cols.map(() => '---'), ...grid.slice(1)]
    .map((row) => `| ${row.join(' | ')} |`)
    .join('\n');
}

/** Serialize the sibling sequence `[start, end)`; a container recurses into its subtree. */
function seqMd(blocks: Block[], start: number, end: number, eff: number[], tree: Tree): string {
  const { depth } = tree;
  let out = '';
  let prev: Block | undefined;
  let i = start;
  while (i < end) {
    const b = blocks[i];
    const mark = out.length;
    const before = prev;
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
    if (b.type === 'table') {
      // Over-cap content follows as Markdown, row-major (export never drops it); stale content is hidden.
      const parts = [tableMd(blocks, i, tree)];
      for (const [s, e] of overflowUnits(blocks, tree, i))
        parts.push(seqMd(blocks, s, e, eff, tree));
      const md = parts.filter(Boolean).join('\n\n');
      if (md) out += md;
      else {
        // Nothing to write (an empty grid): no separator either.
        out = out.slice(0, mark);
        prev = before;
      }
      i = stop;
      continue;
    }
    const body = seqMd(blocks, i + 1, stop, eff, tree);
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
