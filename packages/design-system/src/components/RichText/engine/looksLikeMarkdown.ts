// looksLikeMarkdown.ts — the `pasteMarkdown="auto"` heuristic: does pasted plain
// text clearly read as Markdown source? Pure, no DOM. Errs towards literal.

// Block markers: a heading (`#`–`######` + space) or quote (`> `) at column 0; a list
// item (`-`/`*`/`+` or `N.`/`N)` + space; task items included), which counts indented
// only once a list has started at column 0; a pipe-table row (`|…|`).
const HEADING_OR_QUOTE = /^(?:#{1,6} |> )/;
const LIST_ITEM = /^(\s*)(?:[-*+]|\d+[.)]) /;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

// Strong code / data signals outside fences: a line ending in `;` `{` `}`, a REPL
// (`>>>`) or shell (`$ `) prompt, a diff header or hunk, an assignment, a bare call.
const CODE_LINE = [
  /[;{}]\s*$/,
  /^>>>/,
  /^\$ /,
  /^(?:diff --git |--- |\+\+\+ |@@ )/,
  /^\s*[A-Za-z_][\w.]*(?:\[[^\]]*\])?\s*[-+*/%]?=(?!=)\s*\S/,
  /^\s*[A-Za-z_][\w.]*\([^)]*\)\s*$/,
];
// A `key: value` line (YAML, headers, logs; any script), never a list item. A majority
// (2+) of the lines that are not column-0 list items reads as data.
const KEY_VALUE = /^\s*[\p{L}\p{N}_"'.-]+:(?:\s|$)/u;
// A `-` / `*` / `N.` list item at column 0: never a code signal (`1. Установить пакет;`).
// `+ ` items (rare in LLM answers) are always checked, and the exemption lapses when the
// paste has both `- ` and `+ ` lines (a headerless diff).
// Indented `-` / `*` / `N.` items share the exemption once a column-0 list has started.
const TOP_ITEM = /^(?:[-*]|\d+[.)]) /;
const ANY_ITEM = /^\s*(?:[-*]|\d+[.)]) /;
// A capitalised `Key:` line with no value (`Pros:`, `Плюсы:`), a label, not data, over
// 2+ column-0 items. YAML keys (`steps:`) are almost never capitalised.
const EMPTY_VALUE = /^\s*\p{Lu}[^:]*:\s*$/u;
// Inline signals: `**bold**`, a `code` span, a `[text](url)` link.
const INLINE = [/\*\*[^*\s](?:[^*\n]*[^*\s])?\*\*/, /`[^`\n]+`/, /\[[^\]\n]+\]\([^)\s]+\)/];

const isBlockStart = (l: string) =>
  HEADING_OR_QUOTE.test(l) || LIST_ITEM.test(l) || TABLE_ROW.test(l) || FENCE.test(l);

/**
 * Whether `text` clearly is Markdown: at least 2 lines, no strong code signal outside
 * fences, AND a complete fenced code block, at least 2 block-marker lines, or at least
 * 2 different inline signals. One line, prose with a stray `*`, code, YAML, a diff or
 * shell output is not.
 */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r\n?|\n/);
  if (lines.length < 2) return false;
  // Lines outside complete fences; `fenced` once one closes.
  const outside: string[] = [];
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (open) {
      const close = new RegExp(`^\\s*${open[1][0] === '`' ? '`' : '~'}{${open[1].length},}\\s*$`);
      const end = lines.findIndex((l, k) => k > i && close.test(l));
      if (end !== -1) {
        fenced = true;
        i = end;
        continue;
      }
    }
    outside.push(lines[i]);
  }
  const diff = outside.some((l) => l.startsWith('- ')) && outside.some((l) => l.startsWith('+ '));
  // Lines that are not list items (see TOP_ITEM): the ones checked for code signals.
  const prose: string[] = [];
  let listed = false;
  for (const l of outside) {
    if (TOP_ITEM.test(l)) listed = true;
    else if (!(listed && ANY_ITEM.test(l)) && l.trim()) listed = false;
    if (diff || !(listed && ANY_ITEM.test(l))) prose.push(l);
  }
  if (prose.some((l) => CODE_LINE.some((re) => re.test(l)))) return false;
  const labels = outside.filter((l) => TOP_ITEM.test(l)).length >= 2;
  const filled = prose.filter((l) => l.trim() && !(labels && EMPTY_VALUE.test(l)));
  const keyValues = filled.filter((l) => KEY_VALUE.test(l)).length;
  if (keyValues >= 2 && keyValues * 2 > filled.length) return false;
  if (fenced) return true;
  let markers = 0;
  let inList = false;
  for (const [k, l] of outside.entries()) {
    // `# ` counts only before a blank line, a block marker or the end: a shell comment
    // sits right above its command.
    const next = outside[k + 1];
    if (l.startsWith('# ') && next !== undefined && next.trim() && !isBlockStart(next)) continue;
    const item = LIST_ITEM.exec(l);
    if (item && (item[1] === '' || inList)) inList = true;
    else if (!item && !l.trim()) continue;
    else if (!item) inList = false;
    const counts = HEADING_OR_QUOTE.test(l) || TABLE_ROW.test(l) || (!!item && inList);
    if (counts && ++markers >= 2) return true;
  }
  return INLINE.filter((re) => re.test(text)).length >= 2;
}
