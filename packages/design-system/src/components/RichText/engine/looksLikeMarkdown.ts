// looksLikeMarkdown.ts — the `pasteMarkdown="auto"` heuristic: does pasted plain
// text clearly read as Markdown source? Pure, no DOM.

// A heading (`#`–`######` + space), list item (`-`/`*`/`+` or `N.`/`N)` + space;
// task items included), quote (`>`) or pipe-table row (`|…|`) at a line's start.
const BLOCK_MARKER = /^\s*(?:#{1,6} |[-*+] |\d+[.)] |>|\|.*\|\s*$)/;
const FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * Whether `text` clearly is Markdown: at least 2 lines AND either a complete
 * fenced code block (an opening and a closing ``` / ~~~ fence) or at least 2
 * lines starting with a block marker. One line, or prose with a stray `*`, is not.
 */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r\n?|\n/);
  if (lines.length < 2) return false;
  let markers = 0;
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (open) {
      const close = new RegExp(`^\\s*${open[1][0] === '`' ? '`' : '~'}{${open[1].length},}\\s*$`);
      if (lines.slice(i + 1).some((l) => close.test(l))) return true;
    }
    if (BLOCK_MARKER.test(lines[i]) && ++markers >= 2) return true;
  }
  return false;
}
