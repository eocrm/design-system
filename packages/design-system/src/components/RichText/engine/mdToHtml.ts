// mdToHtml.ts — minimal Markdown → HTML-subset converter (INTERNAL). Emits only
// the tags fromHtml understands (h1-6, p, pre>code, blockquote, ul/ol/li,
// aside (GitHub `> [!NOTE]` alerts), details/summary (raw `<details>` blocks,
// summary passed through for fromHtml to sanitize), table (GFM pipe tables, and
// raw `<table>` blocks passed through for fromHtml to sanitize), and inline
// strong/em/del/code/a), so fromMarkdown = fromHtml(mdToHtml(md)) reuses
// one mapping. CommonMark + GFM strikethrough subset. Never throws.

import { escapeHtml, escapeAttr } from './escape';
import { MAX_TABLE_CELLS, MAX_TABLE_COLS, MAX_TABLE_ROWS } from './containers';

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+([^\n]*)$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const TASK_RE = /^\[([ xX])\](?:\s+([^\n]*))?$/;
// HTML block lines: up to 3 spaces of indent (4+ is an indented code line).
const DETAILS_OPEN_RE = /^ {0,3}<details\b([^>]*)>([^\n]*)$/i;
const DETAILS_CLOSE_RE = /^ {0,3}<\/details>\s*$/i;
// Tags that could close or open structure from inside a raw <summary>.
const SUMMARY_STRIP_RE = /<\/?(?:details|summary|aside)\b[^>]*>?/gi;
// A well-formed inline formatting tag fromHtml maps (attribute values without
// `<`, `>` or a stray quote). Any other `<` in a raw summary is escaped, so a
// raw-text / void / structural tag (`<plaintext>`, `<script>`, `<textarea>`,
// a comment…) can never swallow or restructure what follows.
const SUMMARY_INLINE_RE =
  /<\/?(?:strong|b|em|i|u|s|del|strike|code|a|span|br)(?:\s+[\w-]+(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>=`]+))?)*\s*\/?>/gi;

/**
 * Raw summary HTML minus container tags, with every non-inline `<` escaped and
 * the kept tags balanced: a close with nothing open is dropped, and anything
 * still open at the end is closed, so no mark leaks into the body.
 */
function summaryHtml(raw: string): string {
  const src = raw.replace(SUMMARY_STRIP_RE, '');
  const open: string[] = [];
  let out = '';
  let last = 0;
  for (const m of src.matchAll(SUMMARY_INLINE_RE)) {
    out += src.slice(last, m.index).replace(/</g, '&lt;');
    last = m.index + m[0].length;
    const name = /^<\/?([a-z]+)/i.exec(m[0])![1].toLowerCase();
    if (m[0][1] === '/') {
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      out += open
        .splice(at)
        .reverse()
        .map((t) => `</${t}>`)
        .join('');
    } else {
      out += m[0];
      // HTML ignores `/>` on non-void elements (`<b/>` opens bold): only br is void.
      if (name !== 'br') open.push(name);
    }
  }
  out += src.slice(last).replace(/</g, '&lt;');
  return (
    out +
    open
      .reverse()
      .map((t) => `</${t}>`)
      .join('')
  );
}
// Raw `<table>` HTML block opener (0–3 spaces of indent, as for <details>).
const TABLE_OPEN_RE = /^ {0,3}<table(?=[\s/>]|$)/i;
// A matched RAW_TABLE_TAG_RE tag that opens / closes a table (not `<table-of-contents>`).
const TABLE_TAG_RE = /^<\/?table(?=[\s/>])/i;
// Tags a raw table block passes through to fromHtml (which maps / sanitizes them).
// Any other `<` is escaped, so a raw-text or comment tag (`<plaintext>`,
// `<script>`, `<!--`…) can't swallow or restructure what follows the table.
const RAW_TABLE_TAG_RE =
  /<\/?(?:table|caption|colgroup|col|thead|tbody|tfoot|tr|td|th|p|h[1-6]|pre|blockquote|ul|ol|li|input|figure|img|aside|details|summary|div|hr|strong|b|em|i|u|s|del|strike|code|a|span|br)(?:\s+[\w-]+(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'|[^\s"'<>=`]+))?)*\s*\/?>/gi;
// GFM delimiter row: `---` cells (alignment colons ignored) with at least one `|`.
const DELIM_RE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** Every table tag in a body's lines (original offsets) and each opener's matching close. */
interface TableTags {
  line: number[];
  start: number[];
  end: number[];
  close: boolean[];
  /** Tag index of the close that matches an opener (-1 = unterminated). */
  match: number[];
  /** Tag indexes per line, in order. */
  byLine: number[][];
}

/**
 * Index the table tags of `lines` once, matching opens to closes with a stack
 * (a stray close is ignored), so every raw-table opener finds its close in O(1)
 * and hostile input with many unclosed tables stays linear.
 */
function tableTags(lines: string[]): TableTags {
  const t: TableTags = { line: [], start: [], end: [], close: [], match: [], byLine: [] };
  const open: number[] = [];
  // Fenced lines (delimiters included) hold no tags: a `</table>` in a later
  // code block must not close an unterminated table above it.
  let fence: string | null = null;
  lines.forEach((l, j) => {
    t.byLine.push([]);
    if (fence !== null) {
      if (l.startsWith(fence)) fence = null;
      return;
    }
    const f = /^(```|~~~)/.exec(l);
    if (f) {
      fence = f[1];
      return;
    }
    for (const m of l.matchAll(RAW_TABLE_TAG_RE)) {
      if (!TABLE_TAG_RE.test(m[0])) continue;
      const k = t.line.length;
      const close = m[0][1] === '/';
      t.line.push(j);
      t.start.push(m.index);
      t.end.push(m.index + m[0].length);
      t.close.push(close);
      t.match.push(-1);
      t.byLine[j].push(k);
      if (!close) open.push(k);
      else if (open.length) t.match[open.pop()!] = k;
    }
  });
  return t;
}

/** One raw-table line with every `<` that doesn't open a passed-through tag escaped. */
function rawTableLine(line: string): string {
  let out = '';
  let last = 0;
  for (const m of line.matchAll(RAW_TABLE_TAG_RE)) {
    out += line.slice(last, m.index).replace(/</g, '&lt;') + m[0];
    last = m.index + m[0].length;
  }
  return out + line.slice(last).replace(/</g, '&lt;');
}

/** GFM row cells: outer pipes dropped, split at unescaped `|`, `\|` read as `|`. */
function rowCells(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  const cells: string[] = [];
  let cur = '';
  for (let k = 0; k < s.length; k += 1) {
    if (s[k] === '\\' && s[k + 1] === '|') {
      cur += '|';
      k += 1;
    } else if (s[k] === '\\' && k + 1 < s.length) {
      cur += s[k] + s[k + 1];
      k += 1;
    } else if (s[k] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else cur += s[k];
  }
  if (cur.trim() !== '') cells.push(cur.trim());
  return cells;
}

/** True when `line` starts a block other than a paragraph (ends a paragraph / table). */
function startsBlock(line: string): boolean {
  return (
    /^(```|~~~)/.test(line) ||
    HR_RE.test(line) ||
    /^#{1,6}\s/.test(line) ||
    /^>\s?/.test(line) ||
    DETAILS_OPEN_RE.test(line) ||
    TABLE_OPEN_RE.test(line) ||
    LIST_RE.test(line)
  );
}

const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
// GitHub alert type → our callout tone.
const ALERT_TONE: Record<string, string> = {
  NOTE: 'info',
  TIP: 'success',
  IMPORTANT: 'neutral',
  WARNING: 'warning',
  CAUTION: 'danger',
};

/** `src.indexOf(ch, from)` for a non-decreasing `from`, reusing the last hit (linear overall). */
function forwardIndexOf(src: string, ch: string): (from: number) => number {
  let at = -2;
  return (from) => {
    if (at === -2 || (at !== -1 && at < from)) at = src.indexOf(ch, from);
    return at;
  };
}

const WORD_RE = /[\p{L}\p{N}_]/u;
const isWord = (ch: string | undefined) => !!ch && WORD_RE.test(ch);

/**
 * The next `_` run of `marker` at or after `from` that can close emphasis: not
 * followed by a word character (CommonMark intraword rule). Cached forward like
 * forwardIndexOf, so every opener's probe stays linear overall.
 */
function forwardUnderscoreCloser(src: string, marker: string): (from: number) => number {
  let at = -2;
  return (from) => {
    if (at === -2 || (at !== -1 && at < from)) {
      at = from - 1;
      do at = src.indexOf(marker, at + 1);
      while (at !== -1 && isWord(src[at + marker.length]));
    }
    return at;
  };
}

/** Convert inline Markdown to HTML. Unbalanced markers degrade to literal text. */
function inline(src: string): string {
  // `_` closers per marker length (see forwardUnderscoreCloser).
  const underscoreClose = [1, 2, 3].map((n) => forwardUnderscoreCloser(src, '_'.repeat(n)));
  // A `_` run opens only when not preceded by a word character; its closer comes from
  // underscoreClose. `*` keeps the plain next-marker search.
  const closer = (c: string, n: number, from: number) =>
    c === '_' ? underscoreClose[n - 1](from) : src.indexOf(c.repeat(n), from);
  const canOpen = (c: string, at: number) => c !== '_' || !isWord(src[at - 1]);
  // Each `[` / `![` probe looks ahead for its `]` and `)`. Probes only move
  // forward, so each scan is cached and reused: every character is scanned a
  // bounded number of times, keeping `'['.repeat(n)` linear (DS-109).
  const imgClose = forwardIndexOf(src, ']');
  const imgParen = forwardIndexOf(src, ')');
  const linkParen = forwardIndexOf(src, ')');
  let stop = -1;
  // First unescaped `]` at or after `from` (`\x` pairs skipped; a `\` before a
  // line break or the end ends the text, as the regex `(?:[^\]\\]|\\.)*\]` did),
  // or -1. `from` is always just past a `[`, a pair boundary in any earlier scan,
  // so a cached stop at or after it is still the answer.
  const linkClose = (from: number): number => {
    if (stop < from) {
      let k = from;
      while (k < src.length && src[k] !== ']') {
        if (src[k] !== '\\') k += 1;
        else if (k + 1 < src.length && !/[\n\r\u2028\u2029]/.test(src[k + 1])) k += 2;
        else break;
      }
      stop = k;
    }
    return src[stop] === ']' ? stop : -1;
  };
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) {
      out += escapeHtml(src[i + 1]);
      i += 2;
      continue;
    }
    if (c === '`') {
      const end = src.indexOf('`', i + 1);
      if (end !== -1) {
        out += '<code>' + escapeHtml(src.slice(i + 1, end)) + '</code>';
        i = end + 1;
        continue;
      }
    }
    if (c === '!' && src[i + 1] === '[') {
      // `![alt](src)`: alt runs to the first `]`.
      const j = imgClose(i + 2);
      const e = j !== -1 && src[j + 1] === '(' ? imgParen(j + 2) : -1;
      if (e !== -1) {
        out += inline(src.slice(i + 2, j)); // image → its alt text (not a link, not an <img>)
        i = e + 1;
        continue;
      }
    }
    if (c === '[') {
      // `[text](href)`. Allow backslash-escaped `]` inside the link text (toMarkdown
      // escapes a literal `]` to `\]`); a plain first-`]` scan would stop at it and lose the link.
      const j = linkClose(i + 1);
      const e = j !== -1 && src[j + 1] === '(' ? linkParen(j + 2) : -1;
      if (e !== -1) {
        out += '<a href="' + escapeAttr(src.slice(j + 2, e).trim()) + '">';
        out += inline(src.slice(i + 1, j)) + '</a>';
        i = e + 1;
        continue;
      }
    }
    // Triple marker → bold+italic. Checked before the double marker so `***x***`
    // isn't mis-split into `**` + a stray `*`.
    if ((c === '*' || c === '_') && canOpen(c, i) && src[i + 1] === c && src[i + 2] === c) {
      const end = closer(c, 3, i + 3);
      if (end > i + 3) {
        out += '<strong><em>' + inline(src.slice(i + 3, end)) + '</em></strong>';
        i = end + 3;
        continue;
      }
    }
    if ((c === '*' || c === '_') && canOpen(c, i) && src[i + 1] === c) {
      const end = closer(c, 2, i + 2);
      if (end !== -1) {
        out += '<strong>' + inline(src.slice(i + 2, end)) + '</strong>';
        i = end + 2;
        continue;
      }
    }
    if (c === '~' && src[i + 1] === '~') {
      const end = src.indexOf('~~', i + 2);
      if (end !== -1) {
        out += '<del>' + inline(src.slice(i + 2, end)) + '</del>';
        i = end + 2;
        continue;
      }
    }
    // Emphasis: require non-space immediately inside the markers (a minimal
    // CommonMark flanking check) so `a _ b _ c` stays literal instead of
    // wrapping whitespace in <em>.
    if ((c === '*' || c === '_') && canOpen(c, i) && src[i + 1] !== ' ') {
      const end = closer(c, 1, i + 1);
      if (end > i + 1 && src[end - 1] !== ' ') {
        out += '<em>' + inline(src.slice(i + 1, end)) + '</em>';
        i = end + 1;
        continue;
      }
    }
    out += escapeHtml(c);
    i += 1;
  }
  return out;
}

// Recursion cap over block nesting (quotes, lists, <details>). Past it the
// remaining content is emitted as escaped plain text, so hostile input can't
// overflow the stack.
const MAX_MD_DEPTH = 64;

/** Parse one list starting at `lines[start]` whose marker indent is `indent`. */
function parseList(lines: string[], start: number, indent: number, d = 0): [string, number] {
  const ordered = /\d/.test(LIST_RE.exec(lines[start])![2]);
  const tag = ordered ? 'ol' : 'ul';
  let i = start;
  let html = `<${tag}>`;
  while (i < lines.length) {
    const m = LIST_RE.exec(lines[i]);
    if (!m || m[1].length < indent) break;
    if (m[1].length > indent) break; // deeper line handled as nested below
    // A bullet↔ordered marker change starts a new list (CommonMark); the caller
    // opens it at this same indent.
    if (/\d/.test(m[2]) !== ordered) break;
    const text = m[3].trim();
    const task = TASK_RE.exec(text);
    let item = task
      ? `<li><input type="checkbox"${task[1] === ' ' ? '' : ' checked'}>` +
        inline((task[2] ?? '').trim())
      : '<li>' + inline(text);
    i += 1;
    while (i < lines.length) {
      const deeper = LIST_RE.exec(lines[i]);
      if (deeper && deeper[1].length > indent && d >= MAX_MD_DEPTH) {
        item += ' ' + escapeHtml(lines[i].trim()); // too deep: keep the text, drop the nesting
        i += 1;
      } else if (deeper && deeper[1].length > indent) {
        const [nested, consumed] = parseList(lines, i, deeper[1].length, d + 1);
        item += nested;
        i = consumed;
      } else break;
    }
    item += '</li>';
    html += item;
  }
  return [html + `</${tag}>`, i];
}

/**
 * `html` (inline() output: only its own tags, text escaped) as one paragraph per line;
 * elements open across a break close before it and reopen after (`**a\nb**` stays bold).
 */
function splitAtBreaks(html: string): string {
  const open: string[] = [];
  let out = '<p>';
  for (const part of html.split(/(<[^>]*>|\n)/)) {
    if (part === '\n') {
      const close = open.map((t) => `</${/^<(\w+)/.exec(t)![1]}>`).reverse();
      out += close.join('') + '</p><p>' + open.join('');
      continue;
    }
    if (part.startsWith('</')) open.pop();
    else if (part.startsWith('<')) open.push(part);
    out += part;
  }
  return out + '</p>';
}

/**
 * Convert a Markdown string to the HTML subset fromHtml understands. `breaks`: each line
 * of a paragraph becomes its own paragraph (the editor's Markdown paste, whose model has
 * no hard breaks); off, paragraph lines join with a space (CommonMark soft breaks).
 */
export function mdToHtml(md: string, { breaks = false }: { breaks?: boolean } = {}): string {
  return convert(md, 0, breaks);
}

function convert(md: string, d: number, breaks = false): string {
  if (d >= MAX_MD_DEPTH) return md.trim() ? '<p>' + escapeHtml(md.trim()) + '</p>' : '';
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  // Raw-table bookkeeping (see tableTags): the tag index, built on first use;
  // per line, how much an earlier table cut off its start, and the next tag.
  let tags: TableTags | undefined;
  const cutAt: number[] = [];
  const tagAt: number[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    if (HR_RE.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }
    const fence = /^(```|~~~)[ \t]*([^\s`]*)/.exec(line);
    if (fence) {
      i += 1;
      const code: string[] = [];
      while (i < lines.length && !lines[i].startsWith(fence[1])) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      const lang = fence[2] ? ` class="language-${escapeAttr(fence[2])}"` : '';
      out.push(`<pre><code${lang}>` + escapeHtml(code.join('\n')) + '</code></pre>');
      continue;
    }
    const h = /^(#{1,6})\s+([^\n]*)$/.exec(line); // `[^\n]`, not `.`: U+2028/9 must not reject a line startsBlock accepts
    if (h) {
      const level = h[1].length;
      out.push(`<h${level}>` + inline(h[2].trim()) + `</h${level}>`);
      i += 1;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      const alert = ALERT_RE.exec(quote[0].trim());
      out.push(
        alert
          ? `<aside data-callout data-tone="${ALERT_TONE[alert[1].toUpperCase()]}">` +
              convert(quote.slice(1).join('\n'), d + 1, breaks) +
              '</aside>'
          : '<blockquote>' + convert(quote.join('\n'), d + 1, breaks) + '</blockquote>',
      );
      continue;
    }
    const details = DETAILS_OPEN_RE.exec(line);
    if (details) {
      // Raw <details> block: find its matching close (nesting counted per line,
      // skipping fenced code — same fence rule as below, so the body parses the
      // way it was scanned), pass <summary> through for fromHtml to sanitize
      // (inline formatting tags only, see summaryHtml), convert the rest.
      const oneLine = /^([^\n]*)<\/details>\s*$/i.exec(details[2]);
      const inner = [oneLine ? oneLine[1] : details[2]];
      let nest = oneLine ? 0 : 1;
      i += 1;
      let fenceMark = '';
      while (nest > 0 && i < lines.length) {
        const f = /^(```|~~~)/.exec(lines[i]);
        if (fenceMark) {
          if (lines[i].startsWith(fenceMark)) fenceMark = '';
        } else if (f) fenceMark = f[1];
        else if (DETAILS_OPEN_RE.test(lines[i])) nest += 1;
        else if (DETAILS_CLOSE_RE.test(lines[i]) && --nest === 0) break;
        inner.push(lines[i]);
        i += 1;
      }
      if (!oneLine) i += 1; // skip </details> (or step past the end)
      let body = inner.join('\n');
      let summary = '';
      const sm = /^\s*<summary\b[^>]*>([\s\S]*?)<\/summary>/i.exec(body);
      if (sm) {
        summary = summaryHtml(sm[1]);
        body = body.slice(sm[0].length);
      }
      const open = /\bopen\b/i.test(details[1]) ? ' open' : '';
      out.push(
        `<details${open}><summary>${summary}</summary>${convert(body, d + 1, breaks)}</details>`,
      );
      continue;
    }
    if (TABLE_OPEN_RE.test(line)) {
      // Raw <table> block: passed through (see RAW_TABLE_TAG_RE; a tag split
      // over lines is escaped to text) up to its matching </table>, blank lines
      // included. Text after the close on that line goes back to the loop.
      // Unterminated → it ends at the first blank line (CommonMark type 6). A
      // </table> in a fenced block never matches (tableTags skips fenced lines).
      tags ??= tableTags(lines);
      // This opener: the first table tag left on line i (an earlier table may
      // have cut the line's start off).
      const on = tags.byLine[i];
      while ((tagAt[i] ?? 0) < on.length && tags.start[on[tagAt[i] ?? 0]] < (cutAt[i] ?? 0))
        tagAt[i] = (tagAt[i] ?? 0) + 1;
      const k = on[tagAt[i] ?? 0];
      const close = k !== undefined && !tags.close[k] ? tags.match[k] : -1;
      let end = i;
      let cut: number;
      if (close !== -1) {
        end = tags.line[close];
        cut = tags.end[close] - (cutAt[end] ?? 0);
      } else {
        while (end + 1 < lines.length && lines[end + 1].trim() !== '') end += 1;
        cut = lines[end].length;
      }
      const chunk = lines.slice(i, end).map(rawTableLine);
      chunk.push(rawTableLine(lines[end].slice(0, cut)));
      lines[end] = lines[end].slice(cut);
      cutAt[end] = (cutAt[end] ?? 0) + cut;
      i = end;
      let html = chunk.join('\n');
      if (close === -1) {
        // Close what the chunk opened, so the HTML parser doesn't keep the
        // table open over the blocks that follow.
        let open = 0;
        for (const m of html.matchAll(RAW_TABLE_TAG_RE))
          if (TABLE_TAG_RE.test(m[0])) open = Math.max(0, open + (m[0][1] === '/' ? -1 : 1));
        html += '</table>'.repeat(open);
      }
      out.push(html);
      continue;
    }
    if (LIST_RE.test(line)) {
      const [html, consumed] = parseList(lines, i, LIST_RE.exec(line)![1].length, d);
      out.push(html);
      i = consumed;
      continue;
    }
    // GFM table: a header row and a delimiter row with the same cell count, both
    // with a `|`; body rows run to a blank line or another block, each padded /
    // truncated to the header's width. Bounded like fromHtml's import: cells
    // past MAX_TABLE_COLS join the row's last cell, rows past the row / cell
    // caps become paragraphs after the table.
    const header = line.includes('|') ? rowCells(line) : [];
    const next = lines[i + 1] ?? '';
    if (
      header.length > 0 &&
      next.includes('|') &&
      DELIM_RE.test(next) &&
      rowCells(next).length === header.length
    ) {
      const width = Math.min(header.length, MAX_TABLE_COLS);
      const maxRows = Math.min(MAX_TABLE_ROWS, Math.floor(MAX_TABLE_CELLS / width));
      // Cells' inline HTML, space-joined (each parsed on its own, so a marker
      // never pairs across cells).
      const joined = (cells: string[]) => cells.filter(Boolean).map(inline).join(' ');
      const row = (all: string[], tag: string) => {
        // Cells past the header are dropped (GFM); past the column cap, joined
        // into the last cell.
        let html = '<tr>';
        for (let k = 0; k < width; k += 1) {
          const cell = k === width - 1 ? joined(all.slice(k, header.length)) : inline(all[k] ?? '');
          html += `<${tag}>${cell}</${tag}>`;
        }
        return html + '</tr>';
      };
      let html = `<table><thead>${row(header, 'th')}</thead><tbody>`;
      const after: string[] = [];
      let rows = 1;
      i += 2;
      while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i])) {
        const cells = rowCells(lines[i]);
        if (rows < maxRows) html += row(cells, 'td');
        else if (cells.some(Boolean)) after.push(`<p>${joined(cells.slice(0, header.length))}</p>`);
        rows += 1;
        i += 1;
      }
      out.push(html + '</tbody></table>', ...after);
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i])) {
      buf.push(lines[i].trim());
      i += 1;
    }
    // Safety net: a line startsBlock claims but no block parser took is a
    // paragraph line, so the loop always advances.
    if (buf.length === 0) buf.push(lines[i++].trim());
    if (breaks) out.push(splitAtBreaks(inline(buf.join('\n'))));
    else out.push('<p>' + inline(buf.join(' ')) + '</p>');
  }
  return out.join('');
}
