// fromHtml.ts — parse an HTML string into the RichText model. Uses the browser's
// built-in DOMParser (inert: scripts never run) and walks the DOM with a strict
// allowlist — the walk IS the sanitizer, since it only extracts text + known
// marks + safeHref-checked links and emits a plain model. Requires a DOM
// environment (browser; jsdom in tests).
import { isVoidBlock } from './attachment';
import type { RichDoc, Block, Inline, Mark, BlockType, CalloutTone } from './model';
import { nextId, emptyDoc } from './model';
import { normalizeInlines } from './inlines';
import { safeHref } from './safeHref';
import { withMark } from './marks';
import { createLinkCard, isHttpUrl, safeImageSrc } from './linkCard';
import { clampAspectRatio, createEmbed } from './embed';
import type { EmbedProvider } from './embed';
import { normalizeCodeLanguage } from './codeLanguage';
import { textColorKeyFrom, bgColorKeyFrom } from './colorMarks';
import {
  MAX_TABLE_CELLS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  calloutIcon,
  capContainerDepth,
  calloutTone,
  isContainer,
  withParent,
} from './containers';

// GitHub's rendered alert markup (`.markdown-alert-<kind>`) → callout tone.
const GITHUB_ALERT: Record<string, CalloutTone> = {
  note: 'info',
  tip: 'success',
  important: 'neutral',
  warning: 'warning',
  caution: 'danger',
};

const HEADING_LEVEL: Record<string, 1 | 2 | 3> = { H1: 1, H2: 2, H3: 3, H4: 3, H5: 3, H6: 3 };

// Block-level tags that flush the loose-inline buffer and emit their own block(s).
const BLOCK_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'PRE',
  'BLOCKQUOTE',
  'UL',
  'OL',
  'LI',
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
  'HEADER',
  'FOOTER',
  'ASIDE',
  'NAV',
  'ADDRESS',
  'DL',
  'DT',
  'DD',
  'FIGCAPTION',
  'DETAILS',
  'SUMMARY',
  'TABLE',
]);

// Tags whose entire subtree is dropped (no text extracted).
const DROP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'HEAD',
  'TITLE',
  'NOSCRIPT',
  'TEMPLATE',
  'IMG',
  'PICTURE',
  'SVG',
  'VIDEO',
  'AUDIO',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'CANVAS',
  'COLGROUP',
  'COL',
  'HR',
  'FORM',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'BUTTON',
  'LABEL',
  'FIGURE',
]);

const HTML_NS = 'http://www.w3.org/1999/xhtml';
// Only HTML-namespace elements are walked; SVG/MathML foreign content (which has
// lowercase tagNames the uppercase allowlists would miss) is dropped entirely.
const isElement = (n: Node): n is HTMLElement =>
  n.nodeType === 1 && (n as Element).namespaceURI === HTML_NS;
const isText = (n: Node): n is Text => n.nodeType === 3;
// Presentation-only markup: hidden from assistive tech, or our own chrome (a
// callout's tone label, a toggle's fallback name). Copied from a rendered page,
// it is not content — skipped with its subtree.
const isChrome = (el: Element): boolean =>
  el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('data-rich-text-chrome');

// Recursion cap over DOM nesting (parse5/jsdom don't bound depth; a browser's
// DOMParser does at 512, but fromHtml may run in Node). Past it, a subtree is
// flattened to its plain text in the current level (no marks, no structure).
const MAX_HTML_DEPTH = 64;

/** Plain text of a subtree, iteratively (no recursion), honouring the same drop rules. */
function flatText(root: Node): string {
  let out = '';
  const stack: Node[] = [root];
  while (stack.length) {
    const n = stack.pop()!;
    if (isText(n)) out += n.nodeValue ?? '';
    else if (n === root || (isElement(n) && !DROP_TAGS.has(n.tagName) && !isChrome(n))) {
      for (let c = n.lastChild; c; c = c.previousSibling) stack.push(c);
    }
  }
  return collapseWs(out);
}

const collapseWs = (s: string): string => s.replace(/\s+/g, ' ');

/** Marks active for the descendants of `el`: parent ∪ tag mark ∪ link ∪ inline CSS. */
function marksFor(el: HTMLElement, parent: Mark[]): Mark[] {
  let marks = parent;
  switch (el.tagName) {
    case 'STRONG':
    case 'B':
      marks = withMark(marks, { type: 'bold' });
      break;
    case 'EM':
    case 'I':
      marks = withMark(marks, { type: 'italic' });
      break;
    case 'U':
      marks = withMark(marks, { type: 'underline' });
      break;
    case 'S':
    case 'DEL':
    case 'STRIKE':
      marks = withMark(marks, { type: 'strike' });
      break;
    case 'CODE':
      marks = withMark(marks, { type: 'code' });
      break;
    case 'A': {
      const href = safeHref(el.getAttribute('href') ?? '');
      if (href !== undefined) marks = withMark(marks, { type: 'link', href });
      break;
    }
    case 'SPAN': {
      const id = el.getAttribute('data-mention-id');
      if (id) {
        const label = el.getAttribute('data-mention-label') ?? el.textContent ?? '';
        marks = withMark(marks, { type: 'mention', id, label });
      }
      break;
    }
  }
  return applyCssMarks(el, marks);
}

/** Recover bold/italic/underline/strike from a small set of inline CSS props. */
function applyCssMarks(el: HTMLElement, marks: Mark[]): Mark[] {
  const style = el.getAttribute('style');
  if (!style) return marks;
  const s = style.toLowerCase();
  const weight = /font-weight\s*:\s*(\d+|bold|bolder)/.exec(s);
  if (weight && (weight[1] === 'bold' || weight[1] === 'bolder' || Number(weight[1]) >= 600)) {
    marks = withMark(marks, { type: 'bold' });
  }
  if (/font-style\s*:\s*(italic|oblique)/.test(s)) marks = withMark(marks, { type: 'italic' });
  const deco = /text-decoration(?:-line)?\s*:\s*([^;]+)/.exec(s);
  if (deco) {
    if (deco[1].includes('underline')) marks = withMark(marks, { type: 'underline' });
    if (deco[1].includes('line-through')) marks = withMark(marks, { type: 'strike' });
  }
  // Recover text/background color marks. The `color` lookahead `(?:^|;|\s)` keeps it
  // from matching the `-color` inside `background-color`. Only values that resolve to
  // a palette key (our `var(--color-palette-…)` output) become a mark.
  const color = /(?:^|;|\s)color\s*:\s*([^;]+)/.exec(s);
  if (color) {
    const key = textColorKeyFrom(color[1]);
    if (key) marks = withMark(marks, { type: 'textColor', color: key });
  }
  const bg = /background-color\s*:\s*([^;]+)/.exec(s);
  if (bg) {
    const key = bgColorKeyFrom(bg[1]);
    if (key) marks = withMark(marks, { type: 'bgColor', color: key });
  }
  return marks;
}

/** Walk inline content, appending runs to `segments` (last entry = current soft-line). */
function walkInline(node: Node, marks: Mark[], segments: Inline[][], d = 0): void {
  if (isText(node)) {
    const t = collapseWs(node.nodeValue ?? '');
    if (t) segments[segments.length - 1].push({ text: t, marks });
    return;
  }
  if (!isElement(node)) return;
  if (DROP_TAGS.has(node.tagName) || isChrome(node)) return;
  if (node.tagName === 'BR') {
    segments.push([]);
    return;
  }
  if (node.tagName === 'TABLE') {
    // A table in inline content (a list item, a summary): one line per row,
    // its cells' text space-joined (as a table nested in a cell).
    for (const tr of tableRows(node)) {
      segments.push([]);
      const t = rowText(tr);
      if (t) segments[segments.length - 1].push({ text: t, marks });
    }
    segments.push([]);
    return;
  }
  if (d >= MAX_HTML_DEPTH) {
    const t = flatText(node);
    if (t) segments[segments.length - 1].push({ text: t, marks });
    return;
  }
  const next = marksFor(node, marks);
  for (const child of Array.from(node.childNodes)) walkInline(child, next, segments, d + 1);
}

/** Trim leading whitespace of the first run and trailing whitespace of the last. */
function trimSegment(seg: Inline[]): Inline[] {
  if (seg.length === 0) return seg;
  const out = seg.map((r) => ({ ...r }));
  out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, '') };
  const last = out.length - 1;
  out[last] = { ...out[last], text: out[last].text.replace(/\s+$/, '') };
  return out;
}

function blockFrom(
  type: BlockType,
  inlines: Inline[],
  attrs: { level?: 1 | 2 | 3; depth?: number } = {},
): Block {
  const norm = normalizeInlines(inlines);
  const block: Block = { id: nextId(), type, inlines: norm };
  if (attrs.level !== undefined) block.level = attrs.level;
  if (attrs.depth !== undefined) block.depth = attrs.depth;
  return block;
}

const isEmptySeg = (inlines: Inline[]): boolean => inlines.length === 1 && inlines[0].text === '';

/** Emit an inline-only block (paragraph/heading), splitting at <br> into siblings. */
function pushInlineBlocks(
  el: HTMLElement,
  type: BlockType,
  out: Block[],
  attrs: { level?: 1 | 2 | 3 },
  d: number,
): void {
  const segments: Inline[][] = [[]];
  for (const child of Array.from(el.childNodes)) walkInline(child, [], segments, d);
  let pushed = false;
  for (const seg of segments) {
    const inlines = normalizeInlines(trimSegment(seg));
    if (segments.length > 1 && isEmptySeg(inlines)) continue;
    out.push(blockFrom(type, inlines, attrs));
    pushed = true;
  }
  if (!pushed) out.push(blockFrom(type, [{ text: '', marks: [] }], attrs));
}

function emitListItem(
  li: HTMLElement,
  itemType: BlockType,
  out: Block[],
  depth: number,
  d: number,
): void {
  const segments: Inline[][] = [[]];
  const nested: HTMLElement[] = [];
  // Checklist item when: `data-checked` on the <li> (ours, TipTap's taskItem), a
  // checkbox <input> child (ours, GitHub's) or opening its first <p> (GitHub loose
  // task list), or a `data-type="taskList"|"checklist"` parent. The input itself is
  // in DROP_TAGS so it contributes no text.
  const isBox = (c: Element | null | undefined) =>
    c?.tagName === 'INPUT' && c.getAttribute('type') === 'checkbox';
  const first = li.firstElementChild;
  const box =
    Array.from(li.children).find(isBox) ??
    (first?.tagName === 'P' && isBox(first.firstElementChild) ? first.firstElementChild : null);
  const flag = li.getAttribute('data-checked');
  const listType = li.parentElement?.getAttribute('data-type');
  const checklist =
    flag === 'true' ||
    flag === 'false' ||
    !!box ||
    listType === 'taskList' ||
    listType === 'checklist';
  const checked =
    flag === 'true' || flag === 'false' ? flag === 'true' : !!box?.hasAttribute('checked');
  for (const child of Array.from(li.childNodes)) {
    if (isElement(child) && (child.tagName === 'UL' || child.tagName === 'OL')) nested.push(child);
    else walkInline(child, [], segments, d);
  }
  for (const seg of segments) {
    const inlines = normalizeInlines(trimSegment(seg));
    if (segments.length > 1 && isEmptySeg(inlines)) continue;
    if (checklist) {
      out.push({ id: nextId(), type: 'checklist_item', depth, checked, inlines });
    } else out.push({ id: nextId(), type: itemType, depth, inlines });
  }
  for (const sub of nested) {
    if (d + 1 >= MAX_HTML_DEPTH) {
      // Too deep to keep nesting: the sublist's text joins the current item's level.
      const t = flatText(sub).trim();
      if (t) out.push({ id: nextId(), type: itemType, depth, inlines: [{ text: t, marks: [] }] });
    } else emitBlock(sub, out, depth + 1, d + 1);
  }
}

function emitBlock(el: HTMLElement, out: Block[], listDepth: number, d: number): void {
  const tag = el.tagName;
  if (tag in HEADING_LEVEL) {
    pushInlineBlocks(el, 'heading', out, { level: HEADING_LEVEL[tag] }, d);
    return;
  }
  if (tag === 'P') {
    pushInlineBlocks(el, 'paragraph', out, {}, d);
    return;
  }
  if (tag === 'PRE') {
    const block = blockFrom('code_block', [{ text: el.textContent ?? '', marks: [] }]);
    const cls = `${el.querySelector('code')?.className ?? ''} ${el.className}`;
    const lang = normalizeCodeLanguage(/(?:^|\s)(?:language|lang)-(\S+)/.exec(cls)?.[1]);
    if (lang) block.language = lang;
    out.push(block);
    return;
  }
  if (tag === 'BLOCKQUOTE') {
    const inner: Block[] = [];
    collectBlocks(el, inner, listDepth, undefined, d + 1);
    // Hoist void blocks (e.g. an inner <img> → attachment) out as their own blocks
    // rather than coercing them to a text-less `{type:'blockquote', inlines:[]}`,
    // which would violate the "every text block holds ≥1 run" invariant.
    // Containers and their bodies keep their structure (a `> [!NOTE]` nested in a
    // quote, a pasted <aside> inside a <blockquote>).
    for (const b of inner) {
      if (isVoidBlock(b) || isContainer(b) || b.parent) {
        out.push(b);
      } else out.push({ id: nextId(), type: 'blockquote', inlines: b.inlines });
    }
    return;
  }
  if (tag === 'UL' || tag === 'OL') {
    const itemType: BlockType = tag === 'OL' ? 'ordered_item' : 'bullet_item';
    for (const child of Array.from(el.children)) {
      if (child.tagName === 'LI') emitListItem(child as HTMLElement, itemType, out, listDepth, d);
    }
    return;
  }
  if (tag === 'LI') {
    emitListItem(el, 'bullet_item', out, listDepth, d);
    return;
  }
  if (tag === 'ASIDE') {
    const block = { ...blockFrom('callout', []), tone: calloutTone(el.getAttribute('data-tone')) };
    const icon = calloutIcon(el.getAttribute('data-icon'));
    if (icon) block.icon = icon;
    emitContainer(block, el, out, d);
    return;
  }
  const alert = tag === 'DIV' ? /(?:^|\s)markdown-alert-(\w+)/.exec(el.className) : null;
  if (alert && alert[1] in GITHUB_ALERT) {
    const title = Array.from(el.children).find((c) => c.classList.contains('markdown-alert-title'));
    emitContainer({ ...blockFrom('callout', []), tone: GITHUB_ALERT[alert[1]] }, el, out, d, title);
    return;
  }
  if (tag === 'DETAILS') {
    const summary = Array.from(el.children).find((c) => c.tagName === 'SUMMARY');
    const segments: Inline[][] = [[]];
    if (summary) walkInline(summary, [], segments, d + 1);
    const block = blockFrom('toggle', trimSegment(segments.flat()));
    if (el.hasAttribute('open')) block.defaultOpen = true;
    emitContainer(block, el, out, d, summary);
    return;
  }
  if (tag === 'TABLE') {
    emitTable(el, out, d);
    return;
  }
  // The editor's own toggle markup (`div[data-container-id]`: chevron, summary
  // `<p>`, body `<div>`), from a native copy out of an editor. Its table markup
  // (`[data-table]`) unwraps to the `<table>` inside.
  if (tag === 'DIV' && el.hasAttribute('data-container-id') && !el.hasAttribute('data-table')) {
    const summary = Array.from(el.children).find((c) => c.tagName === 'P');
    const segments: Inline[][] = [[]];
    if (summary) walkInline(summary, [], segments, d + 1);
    emitContainer(blockFrom('toggle', trimSegment(segments.flat())), el, out, d, summary);
    return;
  }
  // Unknown block container (incl. a stray <summary>) → unwrap.
  collectBlocks(el, out, listDepth, undefined, d + 1);
}

// Merged cells are not modelled: a span expands into empty cells. Capped so a
// hostile colspan can't mint thousands of columns (HTML's own cap is 1000).
const MAX_COLSPAN = 64;

/** A `colspan` / `rowspan` value: an integer in [1, max], anything else 1. */
function span(el: Element, attr: string, max: number): number {
  const n = Number.parseInt(el.getAttribute(attr) ?? '', 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : 1;
}

function childrenTagged(el: Element, tags: string[]): Element[] {
  // Sibling walk, not `Array.from(el.children)`: jsdom's HTMLCollection makes that quadratic.
  const out: Element[] = [];
  for (let c = el.firstElementChild; c; c = c.nextElementSibling)
    if (tags.includes(c.tagName)) out.push(c);
  return out;
}

/** A table's rows: `<thead>` rows first, then `<tbody>` / bare rows in order, `<tfoot>` last. */
function tableRows(table: Element): Element[] {
  const rows = (tags: string[]) =>
    childrenTagged(table, tags).flatMap((s) =>
      s.tagName === 'TR' ? [s] : childrenTagged(s, ['TR']),
    );
  return [...rows(['THEAD']), ...rows(['TBODY', 'TR']), ...rows(['TFOOT'])];
}

const cellsOf = (tr: Element): Element[] => childrenTagged(tr, ['TD', 'TH']);

/** A row's cells' plain text, space-joined (a flattened row). */
const rowText = (tr: Element): string =>
  cellsOf(tr)
    .map((c) => flatText(c).trim())
    .filter(Boolean)
    .join(' ');

/** A width (`style` first, then the `width` attribute) as px, or a percentage; undefined when invalid. */
function widthOf(el: Element): { v: number; pct: boolean } | undefined {
  const raw = (el as HTMLElement).style?.width || el.getAttribute('width') || '';
  const m = /^\s*(\d+(?:\.\d+)?)\s*(px|pt|%)?\s*$/i.exec(raw);
  if (!m) return undefined;
  const unit = (m[2] ?? 'px').toLowerCase();
  const v = Number(m[1]) * (unit === 'pt' ? 4 / 3 : 1);
  return Number.isFinite(v) && v > 0 ? { v, pct: unit === '%' } : undefined;
}

/**
 * Column widths as fractions (summing to 1) keyed by column id, from `<colgroup>`
 * `<col>`s or else each column's first unspanned cell. Only when every column
 * has a valid width in one kind of unit (absolute or %); otherwise undefined.
 */
function tableWidths(
  table: Element,
  grid: (Element | null)[][],
  colIds: string[],
): Record<string, number> | undefined {
  let ws: ({ v: number; pct: boolean } | undefined)[] = childrenTagged(table, ['COLGROUP'])
    .flatMap((g) => childrenTagged(g, ['COL']))
    .flatMap((col) => Array(span(col, 'span', MAX_COLSPAN)).fill(widthOf(col)));
  if (ws.length === 0)
    ws = colIds.map((_, c) => {
      const cell = grid.find((row) => row[c] && span(row[c]!, 'colspan', 2) === 1)?.[c];
      return cell ? widthOf(cell) : undefined;
    });
  if (ws.length < colIds.length) return undefined;
  const known = ws.slice(0, colIds.length);
  if (!known.every((w) => w && w.pct === known[0]!.pct)) return undefined;
  const sum = known.reduce((t, w) => t + w!.v, 0);
  if (!Number.isFinite(sum) || sum <= 0) return undefined;
  // 4 decimals: toHtml writes 2-decimal percentages, so a saved import reads back identically.
  return Object.fromEntries(
    colIds.map((id, c) => [id, Math.round((known[c]!.v / sum) * 1e4) / 1e4]),
  );
}

/**
 * Push a table: the block, then each cell's content row-major as its children
 * (`parent` + `cell`; an empty cell gets one empty paragraph). The first row is
 * the header row when it sits in `<thead>` or is all `<th>`. A `<caption>`
 * becomes paragraphs before the table; a table with no rows / cells, nothing.
 * A table inside a cell (anywhere below a `<td>`/`<th>`) is flattened into
 * that cell: one paragraph per row, its cells' text joined by a space.
 * Bounded by `MAX_TABLE_COLS` / `MAX_TABLE_ROWS` / `MAX_TABLE_CELLS` without
 * losing text: cells past the column cap append (space-separated) to their
 * row's last kept cell, rows past the caps become paragraphs after the table.
 */
function emitTable(el: HTMLElement, out: Block[], d: number): void {
  const all = tableRows(el);
  const para = (t: string) => blockFrom('paragraph', [{ text: t, marks: [] }]);
  if (el.parentElement?.closest('td, th')) {
    for (const tr of all) {
      const t = rowText(tr);
      if (t) out.push(para(t));
    }
    return;
  }
  for (const cap of childrenTagged(el, ['CAPTION'])) collectBlocks(cap, out, 0, undefined, d + 1);
  // Grid slots (at most MAX_TABLE_ROWS × MAX_TABLE_COLS): the cell element at
  // its top-left slot, null where a span covers. A span stops at the caps and at
  // an occupied slot, so each slot is written once. Cells starting past the
  // column cap are kept per row as overflow.
  const trs = all.slice(0, MAX_TABLE_ROWS);
  const grid: (Element | null)[][] = trs.map(() => []);
  const overflow: Element[][] = trs.map(() => []);
  trs.forEach((tr, r) => {
    let c = 0;
    for (const td of cellsOf(tr)) {
      while (c < MAX_TABLE_COLS && grid[r][c] !== undefined) c += 1;
      if (c >= MAX_TABLE_COLS) {
        overflow[r].push(td);
        continue;
      }
      const cs = Math.min(span(td, 'colspan', MAX_COLSPAN), MAX_TABLE_COLS - c);
      const rs = span(td, 'rowspan', trs.length - r);
      for (let x = 0; x < cs; x += 1)
        for (let y = 0; y < rs && grid[r + y][c + x] === undefined; y += 1)
          grid[r + y][c + x] = x === 0 && y === 0 ? td : null;
      c += cs;
    }
  });
  const ncols = grid.reduce((m, row) => Math.max(m, row.length), 0);
  if (ncols === 0) return;
  // Rows past the cell cap (and past MAX_TABLE_ROWS) become paragraphs after the table.
  const kept = Math.min(trs.length, Math.floor(MAX_TABLE_CELLS / ncols));
  const rowIds = trs.slice(0, kept).map(() => nextId());
  const colIds = Array.from({ length: ncols }, () => nextId());
  const first = cellsOf(trs[0]);
  const table: Block = { ...blockFrom('table', []), rowIds, colIds };
  if (
    trs[0].parentElement?.tagName === 'THEAD' ||
    (first.length > 0 && first.every((c) => c.tagName === 'TH'))
  )
    table.headerRow = true;
  const widths = tableWidths(el, grid, colIds);
  if (widths) table.colWidths = widths;
  out.push(table);
  for (let r = 0; r < kept; r += 1) {
    const row = grid[r];
    // Overflow text joins the row's last real cell (space-separated).
    const extra = overflow[r]
      .map((td) => flatText(td).trim())
      .filter(Boolean)
      .join(' ');
    let lastCell = ncols - 1;
    while (lastCell > 0 && !row[lastCell]) lastCell -= 1;
    if (!row[lastCell]) lastCell = ncols - 1;
    for (let c = 0; c < ncols; c += 1) {
      const cell = `${rowIds[r]}:${colIds[c]}`;
      const inner: Block[] = [];
      const td = row[c];
      // Sheets formats the cell itself (`<td style="font-weight:bold">`): its CSS
      // marks apply to the cell's loose inline content.
      if (td) collectBlocks(td, inner, 0, undefined, d + 1, applyCssMarks(td as HTMLElement, []));
      if (c === lastCell && extra) {
        const last = inner[inner.length - 1];
        if (last?.type === 'paragraph' && last.parent === undefined)
          inner[inner.length - 1] = {
            ...last,
            inlines: normalizeInlines([...last.inlines, { text: ` ${extra}`, marks: [] }]),
          };
        else inner.push(para(extra));
      }
      if (inner.length === 0) inner.push(blockFrom('paragraph', []));
      for (const b of inner)
        out.push(b.parent === undefined ? { ...b, parent: table.id, cell } : b);
    }
  }
  for (const tr of all.slice(kept)) {
    const t = rowText(tr);
    if (t) out.push(para(t));
  }
}

/**
 * Push container `block`, then `el`'s content (minus `skip`) as its body: the
 * body's top-level blocks get `parent` = the container. An empty body gets one
 * empty paragraph, so import always yields a well-formed container.
 */
function emitContainer(
  block: Block,
  el: HTMLElement,
  out: Block[],
  d: number,
  skip?: Element,
): void {
  const inner: Block[] = [];
  collectBlocks(el, inner, 0, skip, d + 1);
  if (inner.length === 0) inner.push(blockFrom('paragraph', []));
  out.push(block);
  for (const b of inner) out.push(b.parent === undefined ? withParent(b, block.id) : b);
}

function collectBlocks(
  parent: Node,
  out: Block[],
  listDepth: number,
  skip: Node | undefined,
  d: number,
  marks: Mark[] = [],
): void {
  if (d >= MAX_HTML_DEPTH) {
    // Too deep to keep structure: the whole subtree becomes one paragraph of text.
    const t = flatText(parent).trim();
    if (t) out.push(blockFrom('paragraph', [{ text: t, marks: [] }]));
    return;
  }
  let buffer: Inline[][] = [[]];
  const flush = () => {
    for (const seg of buffer) {
      const inlines = normalizeInlines(trimSegment(seg));
      if (isEmptySeg(inlines)) continue;
      out.push(blockFrom('paragraph', inlines));
    }
    buffer = [[]];
  };
  for (const child of Array.from(parent.childNodes)) {
    if (child === skip) continue;
    if (isText(child)) {
      const t = collapseWs(child.nodeValue ?? '');
      if (t) buffer[buffer.length - 1].push({ text: t, marks });
      continue;
    }
    if (!isElement(child)) continue;
    // `<a data-link-card>` → linkCard; `<figure data-embed>` → embed (provider key + the link's
    // href only — an <iframe src> is never read). Invalid → falls through (link/text, or text).
    if (child.tagName === 'A' && child.hasAttribute('data-link-card')) {
      const attr = (n: string) => child.getAttribute(`data-${n}`) ?? undefined;
      const card = createLinkCard(child.getAttribute('href') ?? '', {
        title: attr('title') ?? '',
        description: attr('description'),
        siteName: attr('site-name'),
        image: safeImageSrc(attr('image')),
        favicon: safeImageSrc(attr('favicon')),
      });
      if (card) {
        flush();
        out.push(card);
        continue;
      }
    }
    if (child.tagName === 'FIGURE' && child.hasAttribute('data-embed')) {
      flush();
      const link = child.querySelector('a[href]');
      const href = link?.getAttribute('href') ?? '';
      const key = child.getAttribute('data-provider')?.slice(0, 64);
      if (key && isHttpUrl(href)) {
        const block = createEmbed(safeHref(href)!, { key } as EmbedProvider);
        const title = (link?.textContent ?? '').trim();
        if (title && title !== href) block.title = title.slice(0, 300);
        const ratio = Number(child.getAttribute('data-aspect-ratio'));
        if (child.hasAttribute('data-aspect-ratio') && Number.isFinite(ratio))
          block.aspectRatio = clampAspectRatio(ratio);
        const w = Number(child.getAttribute('data-width'));
        if (Number.isFinite(w) && w > 0) block.width = w;
        const ta = (child as HTMLElement).style.textAlign;
        if (ta === 'center' || ta === 'right') block.align = ta;
        out.push(block);
      } else {
        const t = flatText(child).trim();
        if (t) out.push(blockFrom('paragraph', [{ text: t, marks: [] }]));
      }
      continue;
    }
    // A block-level <img> (or a <figure> wrapping one) becomes a ready image
    // attachment. Must run before DROP_TAGS, which drops IMG/FIGURE outright.
    if (child.tagName === 'IMG' || (child.tagName === 'FIGURE' && child.querySelector('img'))) {
      flush();
      const img = (
        child.tagName === 'IMG' ? child : child.querySelector('img')!
      ) as HTMLImageElement;
      const src = safeHref(img.getAttribute('src') ?? '');
      if (src) {
        const altAttr = img.getAttribute('alt') ?? '';
        const fig = child.tagName === 'FIGURE' ? (child as HTMLElement) : null;
        const ta = fig?.style.textAlign;
        const align = ta === 'center' || ta === 'right' || ta === 'left' ? ta : undefined;
        const w = Number(img.getAttribute('width'));
        const h = Number(img.getAttribute('height'));
        const block: Block = {
          id: nextId(),
          type: 'attachment',
          inlines: [],
          status: 'ready',
          src,
          mime: 'image/*',
          alt: altAttr,
          name: altAttr,
        };
        if (align) block.align = align;
        if (Number.isFinite(w) && w > 0) block.width = w;
        if (Number.isFinite(h) && h > 0) block.height = h;
        out.push(block);
      }
      continue;
    }
    if (child.tagName === 'HR') {
      flush();
      out.push({ id: nextId(), type: 'divider', inlines: [{ text: '', marks: [] }] });
      continue;
    }
    if (DROP_TAGS.has(child.tagName) || isChrome(child)) continue;
    // An inline wrapper around a table (Google Docs' `<b id="docs-internal-guid-…">`,
    // Sheets' `<google-sheets-html-origin>`) unwraps like an unknown block.
    if (BLOCK_TAGS.has(child.tagName) || child.querySelector('table')) {
      flush();
      emitBlock(child, out, listDepth, d);
    } else {
      walkInline(child, marks, buffer, d); // unknown inline element → into the buffer
    }
  }
  flush();
}

/**
 * Parse an HTML string into a `RichDoc`. Recognized tags map to blocks/marks; an
 * inline-CSS subset (font-weight/style/text-decoration) recovers Word/Docs
 * formatting; `<aside>` (ours, generic → info) and GitHub alert markup become
 * callouts, `<details>` (and the editor's own toggle markup) becomes a toggle
 * (children get `parent`; nesting past `MAX_CONTAINER_DEPTH` is flattened, text
 * kept); any `<table>` (ours, Sheets / Docs / Word / web) becomes a table: cells
 * row-major with `parent` + `cell`, `<thead>` / an all-`<th>` first row →
 * `headerRow`, `<colgroup>` / cell widths → `colWidths`, spans expanded into
 * empty cells, a table nested in a cell flattened to paragraphs, size bounded
 * by `MAX_TABLE_COLS` / `MAX_TABLE_ROWS` / `MAX_TABLE_CELLS` (overflow text kept
 * in the last cell of its row or as paragraphs after the table); `aria-hidden`
 * and rendered chrome (a callout's tone label) are skipped; unknown containers
 * unwrap (text kept); script/style/etc. are dropped.
 * Hrefs are sanitized via `safeHref`. Requires a DOM environment.
 *
 * @example
 * const doc = fromHtml('<h1>Title</h1><p>Hello <strong>world</strong></p>');
 */
export function fromHtml(html: string): RichDoc {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  // DOMParser disables scripting, so <noscript> children are promoted into the
  // tree as real elements — remove them so their content isn't extracted.
  parsed.body.querySelectorAll('noscript').forEach((el) => el.remove());
  const blocks: Block[] = [];
  collectBlocks(parsed.body, blocks, 0, undefined, 0);
  // Never store a nesting the engine reads as capped (MAX_CONTAINER_DEPTH).
  return blocks.length ? capContainerDepth({ blocks }, 0) : emptyDoc();
}
