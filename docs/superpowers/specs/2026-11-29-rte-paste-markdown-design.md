# RichTextEditor — convert pasted Markdown (DS-110)

Requested for the eocrm wiki (EO-260): answers copied from ChatGPT / Claude
arrive as Markdown source and today paste literally (`#`, `-`, `**`).
Approved by dpws 2026-11-29 (short design).

## Approach

Detect in the editor's existing plain-text paste path and convert with the
existing `fromMarkdown`; no new parser. Rejected: a separate "Paste as
Markdown" command (the task asks for automatic, opt-in behaviour, and a prop
matches the editor's other opt-ins).

## Behaviour

- Prop `pasteMarkdown?: boolean | 'auto'`, default off (today's behaviour).
  - `true`: every plain-text paste (no usable HTML on the clipboard) is parsed
    with `fromMarkdown`.
  - `'auto'`: convert only when the text clearly is Markdown — ≥ 2 lines AND
    (a complete fenced code block — an opening and a closing fence of three
    backticks or tildes — OR ≥ 2 lines starting with a block marker: a `#` to
    `######` heading, a `-` / `*` / `+` item, an `N.` / `N)` item, a `>` quote,
    a `- [ ]` / `- [x]` task, or a `|…|` table row). One line, or prose with a
    stray asterisk, stays literal.
- Undo: the paste first commits the literal text (as today), then the
  conversion commits as a separate edit with `onEdit` kind `'other'`; one ⌘Z
  returns to the literal text, a second removes it (like input rules).
- Never converts: HTML clipboard content (today's HTML path), a paste whose
  caret is inside a `code_block`, Shift+⌘/Ctrl+V ("paste as plain text"), and a
  lone URL (that goes to the link/card/embed paste chooser as today).
- What lands: converted blocks pass through the same degrade path as other
  pasted fragments (`blocks` gating for callout/toggle/table, `linkPreview` /
  `embeds` gating for cards/embeds), the no-table-in-a-cell rule, and the
  container depth cap. New ids come from `createBlockId` (the existing
  rename path for pasted fragments).
- Docs: prop JSDoc + RichTextEditor.md (behaviour, heuristic, undo, the
  exceptions); playground demo with a sample "copy as Markdown" snippet.

## Left to the builder

How Shift+⌘V is detected (keydown flag before the paste event), test
placement, the exact heuristic implementation (a pure, Node-tested function).
