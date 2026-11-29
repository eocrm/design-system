# `<RichTextEditor>` — controlled rich-text editor (contentEditable)

Controlled WYSIWYG over the in-house engine. `value: RichDoc` + `onChange: (doc) => void` (feed it back into `value`). Blocks: paragraph, H1–H3, bullet/numbered/checklist items (nested by `depth`), quote, code block (with a language), divider, attachment, and — opt-in per type via `blocks` — the containers callout (a toned note box) and toggle (a collapsible section), which hold other blocks. Type to edit; ⌘/Ctrl+B/I/U, ⌘/Ctrl+⇧X and ⌘/Ctrl+E toggle bold/italic/underline, strike and inline code over a selection; Enter splits, Backspace/Delete merge. Opt-in `slashMenu` adds a `/` insert menu.

```tsx
const [doc, setDoc] = useState(emptyDoc());
// Plain editor (keyboard shortcuts only)
<RichTextEditor value={doc} onChange={setDoc} placeholder="Write a note…" />;

// With built-in formatting toolbar
<RichTextEditor value={doc} onChange={setDoc} toolbar placeholder="Write a note…" />;
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `value` | `RichDoc` | yes | Controlled document. Render the doc returned by `onChange` back into `value` as-is, right away — a cloned/normalized copy reads as an outside replacement and resets undo history; one stored only after a later edit (debounced, or a deferred render the next keystroke beats) is treated as rejected. Defer expensive consumers (preview, save), not `value`. |
| `invalid` | `boolean` | no | `aria-invalid` on the textbox. Field / SettingRow inject it. Default: `false`. |
| `required` | `boolean` | no | `aria-required` on the textbox. Field / SettingRow inject it. Default: `false`. |
| `onChange` | `(doc: RichDoc) => void` | yes | Fires with the new document after every edit. |
| `readOnly` | `boolean` | no | Non-editable: renders the content read-only (prefer `<RichText>` for pure display). |
| `placeholder` | `string` | no | Shown when the document is empty. |
| `autoFocus` | `boolean` | no | Focus the editor on mount. |
| `toolbar` | `false \| true \| 'auto'` | no | Render the built-in formatting toolbar above the editor — Undo/Redo buttons, mark toggle buttons (bold/italic/underline/strike/inline code), a block-type dropdown (paragraph/headings/quote/code/divider), and bullet/numbered/checklist list toggles. The toolbar dispatches through the same commit path the keyboard uses and reflects the active marks + current block of the live selection. Default `false` (keyboard-only). When `readOnly`, the toolbar renders disabled. `'auto'` shows the toolbar only when the editor is **focused or non-empty**, and keeps it shown while the editor's own overlays (the link editor / mention menu / slash menu) are open — so opening the link editor on a focused-but-empty composer doesn't collapse the bar. The editable is NOT remounted as the bar appears or hides (the bar toggles in a stable shell), so there's no focus/selection loss. Use it for a compact, focus-gated composer (e.g. a comment box) instead of hand-rolling the show-on-focus logic and working around overlay focus theft. |
| `mentions` | `MentionsConfig` | no | Enable `@`-mention autocomplete. Supply `onQuery` to resolve candidates for the text typed after the trigger (default `@`); the editor renders a floating combobox and inserts a styled mention chip carrying the chosen item's `id`. Omit to disable mentions. See {@link MentionsConfig}. |
| `slashMenu` | `boolean \| RichTextSlashMenuOption` | no | Enable the `/` insert menu: typing `/` at the start of a paragraph or heading (or after a space) opens a filterable list of blocks — paragraph, headings, quote, code, lists, checklist, divider, and image/file when `upload` is set. Arrow keys move, Enter picks, Escape closes and keeps the typed text. Picking an item (plus removing the typed `/query`) is one undo step. Pass `{ items: (defaults) => [...] }` to filter, reorder or add items (e.g. templates that call `api.insertBlocks`). Off by default; never opens in code blocks, read-only editors or during IME composition. See {@link SlashItem}. Default: `false`. |
| `autolink` | `boolean` | no | Turn typed and pasted URLs into links automatically. While typing, a URL is linked when you type a space after it; on paste, plain-text URLs are linked (a single bare URL pasted over a selection links the selection). Default `true`. Set `false` to disable both the type rule and paste autolinking (the ⌘/Ctrl+K link tool still works). The href is sanitized — only safe schemes (http/https/`www.`) become links. With `false`, pasting a lone URL into an empty paragraph offers no Link / Card / Embed chooser and runs no `pasteDefault` conversion (`linkPreview` / `embeds`): the URL is pasted as plain text. |
| `renderLink` | `RenderLink` | no | Substitute how a link renders. Called per link with `{ href, text }` and the default `<a>`; return your own node (e.g. a task/member chip) or the `defaultNode` to keep the standard anchor. A custom node renders as a non-editable **atomic chip** — the caret steps over it and a single Backspace/ Delete removes the whole link. |
| `renderMention` | `RenderMention` | no | Substitute how an `@`-mention renders. Called per mention with `{ id, label }` and the default mention span; return your own node (e.g. an interactive member chip / popover trigger) or the `defaultNode` to keep the standard non-interactive span. A custom node renders as a non-editable **atomic chip** — the caret steps over it as a single unit. Composes with `renderLink` (both usable together). |
| `imageMaxHeight` | `number` | no | Maximum DISPLAYED height of image attachments, in px. Default: the `--size-rich-text-image-max-height` token (480px). A taller image shrinks (width follows, aspect preserved); the resize handle and width slider stop where the image hits the cap. Render-time only — stored `width`/`height` are unchanged. Pass the same value to the read-only `<RichText>` so both agree. |
| `blockControls` | `boolean` | no | Show Notion-style per-block controls: a left gutter that appears on the hovered/focused block with an insert button (`＋`, adds an empty paragraph below) and a drag handle (`⠿`) that opens a block menu (Turn into ▸, Duplicate, Move up/down, Delete). Reordering is subtree-aware for nested lists. Keyboard: Shift+F10 / the ContextMenu key opens the focused block's menu; ⌘/Ctrl+⇧↑ / ⌘/Ctrl+⇧↓ move the block; ⌘/Ctrl+D duplicates. Default `false`. Ignored when `readOnly`. Independent of `toolbar`. |
| `upload` | `UploadConfig` | no | Enable file upload: a toolbar button (when `toolbar`) and clipboard-file paste. `onUpload(file)` resolves with where the file landed; images render inline as a preview, other files as a download chip. Reject `onUpload` to show a retry/remove error; reject with `new UploadError(message)` to also show that (user-facing, localized) reason on the block — any other rejection shows only "Upload failed". `onUploadingChange` fires while any upload is in flight — wire it to your submit button's disabled state. Validation (size/type) belongs in `onUpload` (`accept` is only a native-picker hint and is bypassed by paste). Omit to disable. Ignored when `readOnly`. When `blockControls` is also on, a ready image attachment can be configured (alt text, alignment, replace, open/download) via the block menu's "Configure" item. The width slider appears only for an image that renders as a preview (a safe, fetchable src — an embed); an uploaded image whose object-URL src renders as a download chip isn't resizable here. Alignment + width round-trip through HTML but not Markdown. |
| `linkPreview` | `LinkPreviewConfig` | no | Turn link preview cards on (DS-98). A link-only paragraph's block menu gets "Show as card"; a card's gets "Show as link" and "Refresh preview". `resolve(url, signal)` is the ONLY source of card data (the DS never fetches): nothing is written while it runs, a result replaces the paragraph in one undo step (discarded if the paragraph changed meanwhile), and `null` / a rejection leaves the link and announces the failure. Omit to keep cards unreachable (pasted cards degrade to a link; existing cards still render). |
| `embeds` | `EmbedsConfig` | no | Turn media embeds on (DS-105): the allowed `providers` (e.g. `embedProviders.youtube`), `privacy` (click-to-load placeholder) and `pasteDefault`. A link-only paragraph whose URL a provider matches gets "Embed" in its block menu; an embed gets "Show as link" and the image align/width controls. Pass the same value to `<RichText>`. Omit to keep embeds unreachable (pasted embeds degrade to a link; existing ones render as a link). Pass a stable reference: a new object each render rebuilds every embed block. |
| `history` | `'internal' \| 'external'` | no | Who keeps the undo history. `'internal'` (default): the editor's own. `'external'`: a sync layer's (e.g. per-user undo over a shared doc) — the editor keeps none, sends ⌘Z / ⌘⇧Z / menu undo and the toolbar buttons to `onUndo` / `onRedo`, and accepts an outside `value` as-is (never a rejected edit or a history reset), keeping the caret where `controller.setSelection` puts it (default: the current selection, clamped to the new doc). |
| `onUndo` | `(() => void)` | no | Undo, with `history="external"` (keyboard, menu and toolbar). |
| `onRedo` | `(() => void)` | no | Redo, with `history="external"` (keyboard, menu and toolbar). |
| `canUndo` | `boolean` | no | Whether the toolbar's Undo button is enabled, with `history="external"`. Default: `false`. |
| `canRedo` | `boolean` | no | Whether the toolbar's Redo button is enabled, with `history="external"`. Default: `false`. |
| `onEdit` | `((edit: { kind: RichTextEditKind; }) => void)` | no | Fires once per local edit, right before its `onChange`, with its kind (see {@link RichTextEditKind}; `'silent'` edits are not undo steps). Not fired for undo / redo. |
| `createBlockId` | `(() => string)` | no | Id source for every block the editor creates (Enter, paste, insert, duplicate, attachments), per editor instance. Use it when ids must be unique across users of a shared doc (e.g. prefix a client id). Omit for session-unique `rtN` ids. |
| `onSelectionChange` | `((selection: RichRange \| null) => void)` | no | Fires on every selection change with the model selection, and with `null` when the editor loses focus or the selection leaves it. Relay it (throttled) as this user's presence. |
| `controller` | `Ref<RichTextEditorController>` | no | Receives the {@link RichTextEditorController} for a sync layer. |
| `onCompositionEnd` | `(() => void)` | no | Fires after the editor committed an IME composition (and its `onChange`): if remote changes arrived during it, rebuild the doc once from your shared state now and pass it as `value`. |
| `presence` | `readonly RichTextPresence[]` | no | Other users in a shared doc: drawn as carets with a name flag and selection tints in each user's colour (hidden from assistive tech), and named in the status area's accessible text ("2 others editing: …", one per `id` with a non-empty name; nameless peers are drawn but not counted). Leave out the local user. Setting it (or `syncStatus`) wraps the editable in a root element that holds the overlay and status, so set it from the first render (`[]` while nobody else is there): switching it between `undefined` and set remounts the editable when neither `toolbar` nor `blockControls` already wraps it. |
| `syncStatus` | `'synced' \| 'connecting' \| 'offline'` | no | Connection state of the app's sync transport, shown as a small text + icon indicator in the toolbar row (`toolbar={true}`) or below the editable, and announced politely on change. Omit to show none. Set it from the first render (e.g. `'connecting'`): going from `undefined` to set announces nothing (the live region mounts with it) and, like `presence`, can remount the editable. |
| `uploadOwner` | `((blockId: string) => RichTextUploadOwner)` | no | Who owns each in-flight or failed upload in a shared doc (see {@link RichTextUploadOwner}): `'orphaned'` shows "Upload interrupted" with Remove; Retry appears only for `'mine'`. Omit and every failed upload offers Retry, and none reads as interrupted. Its identity drives re-rendering: pass a new function whenever ownership changes (e.g. `useMemo` on presence). |
| `blocks` | `{ callout?: boolean; toggle?: boolean; table?: boolean; }` | no | Which container block types the user can CREATE (toolbar, block menu, slash menu, input rules; pasted content of a disabled type degrades to its text). `callout`: a toned note box holding blocks. `toggle`: a collapsible block — an editable summary line and a body of blocks. `table`: a grid of cells, each holding blocks (inserted 3 × 3 with a header row; a table toolbar and column-resize handles appear while editing one). Containers already in `value` always render and stay editable whatever the flags. Turn a type on only once everything that stores or syncs the doc handles it (`parent` links, the new block types; for tables `cell`, `rowIds`, `colIds`, `headerRow`, `colWidths`). Default: `{} (all off)`. |
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

**`toolbar` prop** (`boolean | 'auto'`, default `false`): renders a formatting bar above the editor surface. `toolbar="auto"` shows the bar only when the editor is **focused or non-empty**, and keeps it shown while the editor's own overlays (link editor / mention menu) are open — so opening the link editor on a focused-but-empty composer doesn't collapse the bar. The editable is not remounted as the bar appears/hides (no focus/selection loss). Use `'auto'` for a compact, focus-gated composer (e.g. a comment box) instead of hand-rolling show-on-focus + overlay-focus handling. The toolbar contains:

- **Mark buttons** — Bold, Italic, Underline, Strikethrough, Inline code. Reflect `aria-pressed` based on the current selection (or pending marks at a collapsed caret). Clicking with a selection toggles the mark over it; clicking at a collapsed caret sets a "pending" mark applied to the next typed characters (then clears). Applying inline code strips bold/italic/underline/strike and text/highlight colour from the range (links stay); while the selection is entirely code those buttons are disabled. Existing stored documents are never normalised — a code+bold run already in a doc keeps rendering.
- **Block-type dropdown** — Paragraph, Heading 1–3, Quote, Code block, plus a Divider item that inserts a divider (a divider is not a "Turn into" target — it holds no text). Shows the current block type; mixed multi-block selections show "Mixed".
- **List toggles** — Bullet list, Numbered list, Checklist. Toggle between the list type and paragraph.
- **Link button** — add/edit a link on the selection. Reflects `aria-pressed` when the caret is inside a link.
- **Emoji insert** — opens a searchable `EmojiPickerPopover`; selecting an emoji inserts it at the caret.
- **Color** — two separate pickers, **Text color** and **Highlight**, each its own toolbar button (and its own ⠿-menu submenu when `blockControls` is enabled). Each picker is a grid of small **named badges** (the Palette-demo chip look — subtle bg fill + strong fg text): the default brand colors first (gray + semantic red/green/amber/blue, backed by the `--color-fg-muted`/`--color-danger`/`--color-success`/`--color-warning`/`--color-accent` tokens), then the rest of the categorical palette (each palette extra uses its `-fg`/`-bg` token), led by a Default/clear badge. Applied to the selection from the toolbar, or to a whole block from the ⠿ menu. Colors round-trip through HTML and are dropped in Markdown.
- **Undo / Redo buttons** — undo/redo the last change; disabled at the ends of the history.

**List keys:**

- `Enter` on an empty list item exits the list (converts to paragraph). Enter on a checklist item starts an unchecked one.
- `Tab` / `Shift+Tab` indent and outdent list items (clamped at depth 0). Checklist, bullet and numbered items nest under each other freely; at the same depth a switch to or from a checklist starts a new list (so a numbered run interrupted by a checklist restarts at 1, as GFM renders it).

**Checklist:** each item has a native checkbox beside its text (named by the text; "Checklist item" when empty). Clicking it toggles `checked` as one undo step (`onEdit` kind `'other'`) and keeps focus in the editor. From the keyboard, ⌘/Ctrl+Enter with the caret in an item toggles it (one undo step; with a selection over several items, each is set to the inverse of the first item's state) — Tab indents in a list, so it never reaches the checkbox. Neither works when `readOnly`, and ⌘/Ctrl+Enter does nothing while the slash or mention menu is open (only plain Enter/Tab pick there). The checkbox is disabled when `readOnly`.

**Code blocks:** while the caret is in a code block, a compact language picker sits in a strip at the block's top-end corner — "Plain text" (no `language`) first, then JavaScript, TypeScript, JSON, PHP, Python, SQL, Bash, YAML, HTML, CSS, Markdown, Go, Kotlin, Java, C#, Rust. Changing it is one undo step. Code with a known language is syntax-highlighted; the highlighter (Prism) loads lazily on first use, so the first paint is plain text. Keys in a code block: `Tab` inserts two spaces at a caret (indents the selected lines with a selection), `Shift+Tab` outdents. **Escape, then Tab** leaves the editor (focus moves on to the language picker, then out) — the APG pattern for editors that capture Tab; Escape then Tab works the same way in lists. Inside a `Modal` / `Drawer`, the first Escape in a code block or list item stays with the editor (it arms Tab-out); the next Escape closes the dialog.

**Pending marks:** toggling a mark at a collapsed caret (via toolbar or ⌘B/I/U/⌘⇧X shortcut) queues it; the next inserted text gets that mark applied, then the queue clears. Moving the caret discards pending marks (with or without a toolbar).

**`blockControls` prop** (opt-in, default off): Notion-style per-block gutter — `＋` insert below, drag the gutter (the whole strip) to reorder with an in-place reflow (subtree-aware for nested lists) + a block menu (turn into / duplicate / move up·down / delete). Reorder/duplicate/delete are subtree-aware for nested lists (a list item carries its nested children); **turn-into acts on the single anchor block only** (idempotent — choosing the current type is a no-op). Keyboard: Shift+F10 opens the menu, ⌘/Ctrl+⇧↑·↓ move, ⌘/Ctrl+D duplicate. Independent of `toolbar`; ignored when `readOnly`. All ops route through `value`/`onChange` and are undoable.

**Containers — callout and toggle** (`blocks={{ callout: true, toggle: true }}`, each off by default): a **callout** is a toned note box (`info` · `success` · `warning` · `danger` · `neutral`, optional emoji icon) whose body is other blocks; a **toggle** is a collapsible section — an editable summary line plus a body of blocks. Any block (lists, checklists, code, images, other callouts and toggles) can sit inside either. Tables have their own section below.

- **Create:** the toolbar's block-type dropdown (Callout / Toggle wrap the selected blocks), the block menu's Turn into ▸ Callout / Toggle (wraps the block and its nested list children), the slash menu's Advanced group, or `>> ` at the start of a paragraph (a toggle; `> ` stays a quote). Wrapping a paragraph in a toggle makes it the summary. A disabled type has none of these.
- **Inside:** Enter makes a new block in the container; Enter on an empty last child exits it (the empty block moves after the container; when it is the only child a new paragraph opens after the container instead). Enter at the end of a toggle summary goes into its body (opening it); Enter at the start of a non-empty summary opens an empty line above the toggle (the caret stays in the summary). A divider (`---` or the toolbar) inserted inside a container stays in it; in a toggle summary it opens the body.
- **Backspace at a container edge** (caret at the very start; each is one undo step, `onEdit` kind `'other'`): in a toggle summary → the toggle unwraps (the summary becomes a paragraph, the body is lifted out; an empty toggle with an empty body leaves one empty paragraph); in a toggle body's first line → a text line joins the end of the summary (caret at the join; its nested list items stay in the body), while a divider, attachment, code block or container there only moves the caret to the end of the summary; in a callout's first child → that block (with its nested list items) moves out above the callout, one level per press, caret staying at its start. A container's only child when it is empty, or a callout's only child, removes the container instead (unwrap). Backspace at the start of the block after a collapsed toggle moves the caret to the end of its summary without opening it; after an open container it moves into the container's last line.
- **Toggle open/closed:** the chevron button beside the summary (a real `<button>`, `aria-expanded`, described by its summary text so screen readers hear which toggle each "Expand" belongs to; clickable but not a Tab stop, so Tab out of the editor never walks the chevrons; `aria-keyshortcuts` names the key route), or ⌘/Ctrl+Enter with the caret in the summary — the keyboard route (not propagated there, like on a checklist item). In a `readOnly` editor there is no caret, so each chevron is a normal Tab stop that toggles with Enter / Space. Open state is per view (each editor/viewer starts from `defaultOpen` — in the editor, a toggle the user just created starts open — then keeps its own) and is never written to the doc. Collapsing with the caret in the body moves it to the end of the summary. In a summary the toolbar offers only Paragraph (it unwraps the toggle: the summary becomes a paragraph and the body is lifted out); other block types are disabled, since retyping a summary would orphan its body.
- **Block menu** (with `blockControls`), on a block inside a container: Unwrap (lift the nearest container's blocks out; a toggle's summary stays as a paragraph), and for a callout Tone ▸ and Icon… (emoji picker, with Remove icon). These work on existing containers even when the type is disabled.
- **Move:** dragging and ⌘/Ctrl+⇧↑·↓ (or the ⠿ menu's Move up/down) carry a container with its whole body, and move blocks into and out of callouts and toggles. A keyboard / menu move of a container past an adjacent container swaps the two — it never nests; only a drag can put a container inside another. Any move that would nest deeper than 16 containers (`MAX_CONTAINER_DEPTH`) is refused, and so is a wrap (Turn into, toolbar, slash, `>> `) that would. Moving into a collapsed toggle opens it. Turn into never changes a container's own type.
- **Copy / cut:** a selection copies as the doc's own HTML (`toHtml` of the selected slice — containers, tones and marks kept) plus plain text (one line per block), so pasting it into another editor rebuilds the same callouts and toggles. A selection that covers a collapsed toggle's whole summary also copies its hidden body; part of a summary copies as plain text. A selection covering all of a callout's text (from the start of its first line, or before it, to the end of its last line, or past it) copies the callout itself (tone and icon kept); part of a callout copies only the selected text. Cut is copy plus one delete, its own undo step (`onEdit` kind `'other'`), that removes exactly what was copied (a collapsed toggle with its body, a covered callout). Any other container whose own block is outside the selection is not copied (its selected lines paste as plain blocks).
- **Paste** into an editor with a type disabled degrades it: a callout becomes its children, a toggle its summary as a paragraph followed by its children. Containers already in `value` always render and stay editable. A pasted container is never merged with the line around the caret: the text after the caret stays its own block at the caret's level (in a toggle summary: the toggle's body); with nothing after the caret, no empty block is added and the caret ends the pasted text. Pasted or slash-inserted containers that would nest deeper than 16 are flattened into the deepest one that fits (their text is kept).
- **Callout accessibility:** in the editor, as in `<RichText>`, a callout is a `role="note"` with its tone icon (or emoji, hidden from screen readers and not editable); the editor names the note by its tone ("Warning:") instead of the read-only view's hidden text label.

**Tables** (`blocks={{ table: true }}`, off by default): a grid of cells, each holding blocks (paragraphs, lists, checklists, code, images, callouts, toggles; never another table).

- **Insert:** the toolbar's block-type dropdown "Table", the block menu's "Insert table below" (with `blockControls`) or the slash menu's Advanced "Table" — a 3 × 3 grid with a header row, caret in the first cell. With `blocks.table` off none of these exist, and a pasted table degrades to one paragraph per cell (row by row, cell content lifted out).
- **Table toolbar:** while the caret is in a table (not `readOnly`), a floating toolbar above it adds a row above / below, a column left / right, deletes the row / column, toggles the header row (`aria-pressed`) and deletes the table. Deleting the last row or column deletes the table — no confirmation; undo restores it. **Alt+F10** with the caret in a table moves focus into this toolbar (←/→, Home/End between buttons; **Escape** returns to the caret). Each action is one undo step and returns focus to the caret in the table, so press Alt+F10 again for the next one.
- **Keys in a cell:** Tab → start of the next cell (row by row), Shift+Tab → previous cell; **Tab in the last cell adds a row** and moves into it. ↑ on a cell's first line / ↓ on its last line → the same column in the row above / below; from the first / last row the caret leaves the table (↓ with no block after the table opens an empty paragraph there). ← at a cell start / → at a cell end → previous / next cell (mirrored in RTL). **Enter** makes a new block in the same cell (an empty last line never exits a cell). **Backspace at a cell's start does nothing** — text never merges across cells. In a list item inside a cell, Tab moves between cells (it does not indent); in a code block inside a cell, Tab indents as in any code block, so leave with the arrows. **Escape then Tab** is the route out of the editor from anywhere in a table (see the known issue under Column resize). ⌘/Ctrl+⇧↑·↓ moves a block within its cell only; dragging moves blocks between cells.
- **Drag** (with `blockControls`): drop a block on a cell to put it there (the cell is outlined; the gap between the cell's blocks follows the pointer's height); drag a block from a cell back over the gutter to move it out; dragging a table moves it whole. A table dropped on a cell is refused (no outline, nothing moves). Callouts and toggles inside a cell are not drop targets of their own — drop into the cell, then move the block with ⌘/Ctrl+⇧↑·↓. Only the visible part of a cell counts: in a table scrolled sideways, cells scrolled out of view take no drops.
- **Column resize:** a separator on each inner column border resizes the two columns beside it — drag it, or Tab to it and press ←/→ for 5% steps (mirrored in RTL). Resizing never makes a column narrower than 10% of the table — or, in a table of more than 5 columns, half an equal share (1 ÷ twice the column count) — so a border at an equal split can always move both ways (two columns already narrower than that can only even out); a key press at that limit changes nothing and adds no undo step. Only the table holding the caret has its separators in the Tab order (the intended route: Escape, then Tab out of a cell reaches them before leaving the editor). **Known issue (DS-112):** in a document with checklists or code blocks, an Escape-armed Tab currently stops on the checklist checkboxes and code block scroll regions first, and from there Tab is captured by the editor again — so it does not yet reliably reach the separators or leave the editor. The outer edge has no handle: the last column resizes from its inline-start border. Widths are stored as fractions in `colWidths`; one undo step per drag or border-moving key press.
- **Cell selection:** Shift+Arrow at a cell's edge, a drag from one cell into another, or Shift+click selects a rectangle of cells (highlighted; announced politely, e.g. "4 cells selected, A1 to B2"; Escape or a plain click drops it). Delete / Backspace clears its cells and a typed character replaces them (one undo step each). An IME composition started over a rectangle is never destructive: the rectangle is dropped and the text is composed at the end of its anchor cell. The public selection (`controller.getSelection`, `onSelectionChange`, `presence`) reports a text range from the anchor cell's start to the focus cell's end.
- **Copy / paste:** copying a rectangle puts TSV text and an HTML table of exactly those cells on the clipboard; cut also clears them. Pasting with the caret in a cell fills cells from there — adding rows / columns as needed, one undo step — **only** when the clipboard holds only a table — an HTML table with nothing else beside it (Google Sheets / Docs, Word, another table — if its HTML has a `<table>` that import can't read, the tab-separated plain text beside it fills the cells instead) or plain TSV with no HTML at all; anything else (e.g. code with tabs copied from an IDE, which carries HTML) pastes normally into the cell. A single-cell paste behaves like normal paste. A table pasted outside a table becomes a table; one pasted inside a cell's callout or toggle goes after the outermost table (no table in a table).
- **Size caps:** at most 128 columns, 2,000 rows and 10,000 cells. Import cuts larger grids at the caps — the text of cut cells is kept, appended to the last kept cell of the row, and cut rows follow as paragraphs; a paste that would grow past them appends the remaining content to the last filled cell; add-row / add-column stop at them. Stored content past the caps (e.g. from a peer) is shown, and exported, as blocks after the table. A cell whose row or column was deleted (e.g. concurrently by a peer) is hidden everywhere.
- **Merged cells** aren't modelled: an imported `colspan` / `rowspan` becomes empty cells beside / below the content.

**`upload` prop** (opt-in): file upload via a toolbar button (when `toolbar`) + clipboard-file paste. `upload={{ onUpload, accept?, onUploadingChange? }}` — `onUpload(file)` resolves `{ url, name?, mime?, width?, height?, alt? }`; images render inline as a preview, other files as a download chip. Reject `onUpload` to show a retry/remove error; reject with `new UploadError(message)` (exported) to show that reason on the block — write it for end users, localized. Any other rejection shows only "Upload failed", so raw `Failed to fetch` / HTTP-client messages never leak. A failure is also announced to screen readers through a polite live region ("Upload failed: {file}. {reason}"), since it usually lands while the user is typing elsewhere; the read-only `<RichText>` shows a failed block's text without Retry/Remove. Wire `onUploadingChange(uploading)` to your submit button's disabled state. Validate size/type inside `onUpload` (the picker `accept` is a hint only; paste bypasses it). Uploaded files are void **attachment blocks** — `blockControls` can reorder/duplicate/delete them. With the caret on an attachment (e.g. after an image that ends the doc), typing or Enter continues in a new paragraph after it — even from a caret before the image, since the model has one position per attachment; Backspace from after it (or Delete from before it) removes it; Backspace from before it (or Delete from after it) only moves the caret into the neighboring block — unless that block is empty or another attachment, which is removed instead (the caret stays put). Stored doc JSON round-trips losslessly; HTML import maps `<img>` → an image attachment (Markdown image import is not supported). Ignored when `readOnly`. Ready image attachments are configurable via the block-menu's "Configure" item (requires `blockControls`): alt text, alignment, replace-in-place, open/download — plus a width slider **only** when the image renders as a preview (a safe, fetchable src — an embedded/imported image); an uploaded image whose object-URL src renders as a download chip isn't resizable here. A previewable image also gets a drag handle on its bottom-right corner (pointer only — keyboard/AT users use the Width slider); both the slider and the handle resize the image **live** and a whole drag is one undo step. Alignment + width persist in the doc and serialize to HTML; Markdown drops them. A newly uploaded/pasted image is laid out at its **perceived** size — natural pixels ÷ device pixel ratio, capped to the editor width — so a retina screenshot isn't inserted at 2× the size you saw; image **display height** is capped (`imageMaxHeight`, default 480px via `--size-rich-text-image-max-height`) — a tall photo shrinks with its aspect kept, the resize handle / width slider stop at the cap, and stored `width`/`height` are untouched (pass the same `imageMaxHeight` to the read-only `<RichText>`); return natural `width`/`height` from `onUpload` (or omit them and the editor measures the file). Persisted/imported image blocks (whose transient upload `status` is dropped on save) stay fully editable — the resize handle and the "Configure" popover treat "ready **or** status-absent" as settled, so editing an existing image comment works exactly like the brand-new composer.

**Links:** select text and press ⌘/Ctrl+K (or the toolbar link button) to add or edit a link; with the caret inside a link the URL is pre-filled and a Remove button appears; with no selection the URL is inserted as linked text. Esc / click-outside cancels. Stored hrefs are sanitized at render time (`safeHref` blocks `javascript:`/`data:`/protocol-relative).

**Autolink** (`autolink` prop, default `true`): typing a URL followed by a space, or pasting text containing a URL, turns it into a `link` mark automatically (`http(s)://…` or a bare `www.…` host; unsafe schemes are left as plain text). Set `autolink={false}` to disable both the type rule and paste autolinking.

**`renderLink`** (optional, same `RenderLink` as `<RichText>`): preview links inline — the consumer checks "is this URL in my space?" and returns a chip or the `fallback` `<a>`. In the editor a substituted link becomes an **atomic chip**: the caret sits before/after it (arrow keys step over it, never inside) and Backspace deletes the whole chip in one step. It's render-time only — `toHtml`/`toMarkdown` and the model still emit a plain link, so serialization is unchanged. Don't do heavy synchronous work inside it.

**`renderMention`** (optional, same `RenderMention` as `<RichText>`): `(mention: { id, label }, defaultNode) => ReactNode` — same contract as `renderLink` but for `@`-mention marks (render an interactive member chip/popover trigger); composes with `renderLink`. A substituted mention becomes an **atomic chip** the caret steps over as one unit. Render-time only — `toHtml`/`toMarkdown` and the model still emit the mention mark.

```tsx
const renderLink: RenderLink = ({ href }, fallback) => {
  const m = /^https?:\/\/app\.eocrm\/task\/(\d+)/i.exec(href);
  return m ? <Badge tone="purple">#{m[1]}</Badge> : fallback;
};
// autolink is on by default; type/paste a URL to link it
<RichTextEditor value={doc} onChange={setDoc} toolbar renderLink={renderLink} />;
```

**Link cards** (`linkPreview`, off by default; **new in wave 4**): `linkPreview={{ resolve, pasteDefault? }}` turns cards on. `resolve(url, signal)` returns `{ title, description?, siteName?, image?, favicon? }` (`LinkPreviewData`) or `null`; the DS never fetches anything itself, so your server does the fetching (and any SSRF protection) and you own the timeout. A card is a void `linkCard` block showing the snapshot (favicon, site, title, description, image) as one link; the snapshot is stored in the document, so readers never refetch. **Return proxied or re-hosted image and favicon URLs from `resolve`** so readers don't hit third parties; only absolute `http(s)` URLs are kept, anything else is dropped. Reach it by pasting a lone URL (below) or the block menu: on a link-only paragraph "Show as card"; on a card "Show as link" and "Refresh preview" (replaces the snapshot in one commit; failure keeps the old one). Loading is local: choosing Card writes nothing, the link paragraph shows a loading marker while `resolve` runs, and the result is ONE commit (undo restores the link). If the paragraph was edited, moved or converted meanwhile, the request is aborted via `signal` and its result discarded. `null` or a rejection writes nothing, the link stays and a failure message is announced. Loading and failure are announced through an always-mounted live region. Several cards may resolve at once. Only the client that asked resolves, so peers never duplicate fetches.

**Embeds** (`embeds`, off by default; **new in wave 4**): `embeds={{ providers: [embedProviders.youtube, embedProviders.vimeo], privacy?, pasteDefault? }}` turns embeds on; pass the same `embeds` to `<RichText>`. The DS ships opt-in definitions `embedProviders.youtube`, `.vimeo`, `.loom` and `.figma`; add your own as an `EmbedProvider` `{ key, label, match(url), embedUrl(url), aspectRatio?, sandbox, allow? }`. An `embed` block stores the page URL (`href`) and the provider `key`; **the iframe URL is never stored**: it is rebuilt with `provider.embedUrl(new URL(href))` at every render, so a peer edit or import can never point an iframe at an origin your provider definition would not. The iframe renders only if the provider is in your list, `match` is true, `embedUrl` returns an absolute `https:` URL, and its origin differs from the host page's; otherwise the block shows as a plain link. It carries the provider's `sandbox` and `allow`, `referrerpolicy="strict-origin-when-cross-origin"`, `loading="lazy"` and a `title` (the block title or "<label>: <href>"). `aspectRatio` is clamped to 0.25-4 (default: the provider's, else 16/9); `width` / `align` and the resizer work as for images. **Privacy mode** (`privacy`) shows a real button placeholder and makes no third-party request until it is clicked. The `sandbox` string is trusted consumer config; the cross-origin rule is what keeps `allow-scripts allow-same-origin` safe, so only pass providers you wrote or shipped.

**Paste chooser** (needs `linkPreview` or `embeds`): pasting one http(s) URL (trimmed plain text) into an **empty** paragraph, anywhere, including containers and table cells, first inserts it as a link (one undo step), then opens a small menu "Link · Card · Embed" (only the enabled, applicable choices; Embed only when a provider matches). It does not take focus: **Alt+F10** moves focus into it, **Escape** returns focus to the editor and dismisses it, and typing, moving the caret off the paragraph, or any local or remote edit of that paragraph dismisses it (a remote edit elsewhere leaves it open). Choosing Card or Embed is its own undo step: undo goes back to the link, again to nothing. A "Paste options available. Press Alt+F10." hint is announced politely. `pasteDefault` is per feature: `linkPreview.pasteDefault` is `'ask' | 'link' | 'card'`, `embeds.pasteDefault` is `'ask' | 'link' | 'embed'`. `'card'` / `'embed'` converts at once with no menu (`'embed'` only when a provider matches the URL); when both would convert, embed wins if a provider matches. `'link'` suppresses only its own feature's option: the other feature's choice still appears (with both `'link'`, or one feature off, there is no chooser). With `autolink={false}` there is no chooser: the URL pastes as plain text. Pasted **HTML** that is just one URL (a lone link or a bare URL) takes the same path; a friendly link (text differs from the URL) keeps its text instead of showing the raw URL. With a feature off, nothing about it is reachable, and pasted or imported cards/embeds degrade to a paragraph holding one link; blocks already in the document still render.

**Import:** `fromHtml(html)` and `fromMarkdown(md)` parse a string into a `RichDoc` (e.g. to seed `value` from stored/legacy content). Pasting rich HTML into the editor imports it as formatted content (parsed + sanitized). Markdown import is via `fromMarkdown` only — pasted plain text (incl. Markdown source) inserts literally, except that bare URLs in pasted plain text autolink (see Autolink above). Both `from*` functions require a DOM environment (`DOMParser`); Markdown has no underline syntax and Markdown images aren't imported. Wave-2 blocks map both ways: divider ↔ `<hr>` / `---` (also `***`, `___` on import); checklist ↔ `<ul data-type="checklist"><li data-checked="true|false"><input type="checkbox" …>text</li></ul>` / `- [ ] text`, `- [x] text` (indent = depth; `fromHtml` also accepts GitHub-style `<li><input type="checkbox">` in any `<ul>`, including loose items whose checkbox opens the first `<p>`, plus TipTap's `<ul data-type="taskList">` / `<li data-type="taskItem" data-checked>`); code language ↔ `<pre><code class="language-x">` (`lang-x` is accepted on import) / the fence info string. Imported language names are normalised (see Stored format). Containers: callout ↔ `<aside data-callout data-tone="warning" data-icon="🚧">…</aside>` / a GitHub alert (`> [!NOTE]` info, `[!TIP]` success, `[!IMPORTANT]` neutral, `[!WARNING]` warning, `[!CAUTION]` danger; Markdown drops the icon); toggle ↔ `<details data-toggle><summary>…</summary>…</details>` / a raw `<details>` block in Markdown (`open` = `defaultOpen`); table ↔ `<table data-table>` (`<colgroup>` percentages for `colWidths`, `<thead>` + `<th scope="col">` for `headerRow`) / a GFM pipe table — written only when the table has a header row and every cell is plain inline text, otherwise raw `<table>` HTML inside the Markdown (a GFM table imports with `headerRow`). `fromHtml` imports any `<table>`: `<thead>` or a first row of `<th>` → header row, `<colgroup>` / cell widths → `colWidths`, cell content (lists, images, links) kept, a table nested in a cell flattened to one paragraph per row. `fromHtml` also imports GitHub's alert markup, a plain `<aside>` (→ info callout), any `<details>`, and the editor's and `<RichText>`'s own rendered markup (a native copy out of a page): `aria-hidden` content and the rendered tone label are skipped, so no stray "Warning:" or icon lines. Nesting is capped on import (64 levels), so a hostile string can't blow the stack.

**Export:** `toHtml(doc)` and `toMarkdown(doc)` serialize a `RichDoc` back to a string (the inverse of `fromHtml`/`fromMarkdown`) — e.g. for storage, email bodies, or display outside the editor. `toHtml` is lossless (`fromHtml(toHtml(doc))` round-trips); `toMarkdown` drops underline (no Markdown syntax — use `toHtml` for full fidelity). Both escape output and run hrefs through `safeHref`. `toHtml(doc, { embeds: providers })` also emits each embed's `<iframe>`; an export has no host page, so it skips the same-origin check and assumes your providers never return your own origin.

**Mentions:** pass `mentions={{ onQuery }}` (optional `trigger`, default `@`) to
enable `@`-autocomplete. `onQuery(query)` returns `MentionItem[]` (`{ id, label,
description?, avatarUrl? }`), sync or async. Picking a candidate inserts a chip
carrying the `id`; chips survive `toHtml`/`fromHtml` round-trips but degrade to
plain `@label` text in `toMarkdown`. Chips are inert references, not links.

**Undo/redo:** built in — ⌘/Ctrl+Z undo, ⌘/Ctrl+Shift+Z (or ⌘/Ctrl+Y) redo, plus the toolbar Undo/Redo buttons. Typing coalesces into one step (short bursts), and replacing `value` from outside the editor clears the history.

**Input rules:** typing a Markdown marker + space at the start of a paragraph auto-converts the block (text already after the caret stays in the converted block). One Undo reverts the conversion.

<!-- prettier-ignore -->
| Type | Result |
|---|---|
| `# ` / `## ` / `### ` | Heading 1 / 2 / 3 |
| `- ` / `* ` / `+ ` | Bullet list item |
| `1. ` (or `1) `) | Numbered list item |
| `> ` | Quote |
| ` ``` ` + space | Code block |
| `[] ` / `[ ] ` | Checklist item, unchecked |
| `[x] ` / `[X] ` | Checklist item, checked |
| `>> ` | Toggle (the paragraph's text becomes the summary). Only with `blocks.toggle`. |
| `---` + space, or `---` + Enter | Divider inserted before the block (Enter fires only when `---` is all the block holds) |
| `` `text`` then a closing `` ` `` | Inline code over `text` (backticks dropped; one undo step). A lone or doubled backtick does nothing. Not inside code blocks. |

**Shortcuts:** Alt+F10 focuses the paste chooser (Escape returns and dismisses; see Paste chooser); ⌘/Ctrl+B bold, I italic, U underline, ⇧X strike, E inline code, K link; ⌘/Ctrl+Z undo, ⌘/Ctrl+⇧Z or ⌘/Ctrl+Y redo; ⌘/Ctrl+Enter toggles the checklist item(s) at the caret, or opens / closes the toggle whose summary holds the caret. Mod+Enter inside a checklist item or a toggle summary acts there and is not propagated; elsewhere it reaches your handlers (e.g. a host "Ctrl+Enter to send"). In lists, Tab / Shift+Tab indent and outdent; in code blocks they indent and outdent lines (each indent is its own undo step); Escape then Tab leaves the editor. Inside a `Modal` or `Drawer`, the first Escape with the caret in a list item or code block stays with the editor (it arms Tab-out) and the next Escape closes the dialog.

**Slash menu** (`slashMenu`, off by default): typing `/` at the start of a paragraph or heading, or after whitespace, opens a filterable list grouped Text · Lists · Media · Advanced. It never opens in code blocks, during IME composition or when `readOnly`. Typing filters by label and `keywords`; Arrow keys move, Enter (or Tab) picks, Escape closes and leaves the typed `/text`; with no match a "No matches" row shows and Enter types normally. Defaults: Paragraph, Heading 1–3, Quote, Bullet list, Numbered list, Checklist, Code block, Divider — plus Image and File when `upload` is set (they open the upload picker), and Callout / Toggle (Advanced) when `blocks.callout` / `blocks.toggle` is on. Picking an item, together with removing the typed `/query`, is one undo step (`onEdit` kind `'other'`). It shares the mention menu's ARIA (the textbox's `aria-controls` / `aria-activedescendant`, a `role="listbox"`). With `toolbar="auto"` the bar stays visible while the menu is open.

Pass `{ items: (defaults) => SlashItem[] }` to filter, reorder or extend. A `SlashItem` is `{ id, group, label, hint?, icon?, keywords?, run }`; `run(api)` gets a `SlashApi`: `blockId` (the block that held the `/`, already stripped of `/query`), `turnInto({ type, level? })` (like the block menu's "Turn into"; void targets are refused), `insertBlocks(blocks)` (insert after that block, or replace it when it's empty; ids are reassigned through `createBlockId` and `parent` links follow; a trailing void gets a paragraph after it; a container type disabled in `blocks` is degraded as on paste, and so is one that would nest deeper than 16; a second call inserts after the first call's blocks, never inside a container it inserted) and `openUpload('image' | 'file')`. `label` / `hint` are shown as given — pass translated strings.

```tsx
const slashMenu: RichTextSlashMenuOption = {
  items: (defaults) => [
    ...defaults.filter((i) => i.id !== 'quote'),
    {
      id: 'crm-record',
      group: 'advanced',
      label: t('wiki.linkRecord'), // "Link to a CRM record"
      hint: t('wiki.linkRecordHint'),
      keywords: ['deal', 'record'],
      run: (api) =>
        api.insertBlocks([
          {
            ...createBlock('paragraph'),
            inlines: [
              { text: 'Related deal: ', marks: [] },
              { text: deal.name, marks: [{ type: 'link', href: `/deals/${deal.id}` }] },
            ],
          },
        ]),
    },
  ],
};
<RichTextEditor value={doc} onChange={setDoc} toolbar slashMenu={slashMenu} />;
```

`run` is synchronous. Something that needs a fetch (a template from the server) is your own later edit: you hold `value`, so build the new doc when the data arrives and pass it in.

Read-only display of an existing document: `<RichTextEditor value={doc} onChange={() => {}} readOnly />` (or use `<RichText>`). `@`-mentions: `<RichTextEditor value={doc} onChange={setDoc} mentions={{ onQuery: (q) => searchUsers(q) }} />`.

**Shared editing (sync hooks):** the props `history`, `onUndo`/`onRedo`/`canUndo`/`canRedo`, `onEdit`, `createBlockId`, `onSelectionChange`, `controller`, `onCompositionEnd`, `presence`, `syncStatus` and `uploadOwner` let a sync layer (e.g. a CRDT) drive the editor. The library ships no sync engine and no yjs dependency; the Yjs binding lives in the app.

- **`history="external"`**: the editor keeps no undo stack. ⌘Z / ⌘⇧Z, the menu and the toolbar buttons call `onUndo` / `onRedo`; enable the toolbar buttons with `canUndo` / `canRedo`. An outside `value` is accepted as-is (never a rejected edit, no history reset) and the caret stays where it was (clamped to the new doc) unless `controller.setSelection` moves it. `onEdit({ kind })` fires once per local edit right before `onChange`, with `kind` one of `'type'` (typing), `'delete'`, `'resize'` (an image width drag), `'other'` (formatting, Enter, paste, cut, block actions, insert) or `'silent'` (an upload settling or a failed upload's removal). Group consecutive edits of the same kind into one undo step, never group `'other'`, and keep `'silent'` out of the undo stack.
- **`controller`** (a ref to `RichTextEditorController`): `getSelection()` returns the editor's selection, `setSelection(range)` sets the caret the next `value` gets (map it through remote changes yourself), `isComposing()` is `true` during an IME composition. While composing, don't pass outside values (replacing the DOM mid-composition breaks the IME): skip them and, in `onCompositionEnd`, rebuild once from your shared state. Inside `onEdit`, `getSelection()` is still the pre-edit caret: store it with the undo step so undo can put the caret back. Outside values and `setSelection` never move focus: whenever focus is outside the editable (anywhere, not just the editor's menus), their caret is held and placed when the editable regains focus.
- **Applying a remote change** (`rebuild`, `mapCaret` and `setValue` are your app's own functions; this assumes your `onChange` writes local edits into the shared state synchronously):

  ```ts
  let dirty = false;
  // on a remote update: never replace the doc mid-composition
  if (controller.current?.isComposing()) dirty = true;
  else apply();
  // onCompositionEnd={() => dirty && apply()} — the shared state now holds the composed text
  function apply() {
    dirty = false;
    const next = rebuild(sharedState); // once, from the current shared state
    // The caret is in the coordinates of the doc the editor shows (`shown`), not of `next`:
    // map it across that change (with Yjs: via relative positions captured before applying).
    controller.current?.setSelection(mapCaret(controller.current.getSelection(), shown, next));
    setValue(next); // after setSelection
  }
  ```

- **Local transactions**: with `history="external"`, pass `onChange`'s exact object back as `value` (not a doc rebuilt from your shared state) — the editor tells its own edits from outside values by identity.
- **`createBlockId`**: id source for every block the editor creates; the ids are applied before `onChange` sees the doc. Use it when ids must be unique across users (prefix a client id).
- **`presence`**: other users as `{ id, name, color, selection }`, drawn as carets, name flags and selection tints (hidden from assistive tech) and named in the status text. Leave out the local user. Feed your own `onSelectionChange` (throttled) to the peers.
- **`syncStatus`** (`'synced' | 'connecting' | 'offline'`): small indicator, announced politely on change; the initial value is not announced.
- **`uploadOwner(blockId)`**: `'mine'` | `'theirs'` | `'orphaned'`. Retry shows only for `'mine'`; `'orphaned'` reads "Upload interrupted". Pass a new function whenever ownership changes.
- Set `history`, `presence` and `syncStatus` from the first render (`presence={[]}` while alone); switching them at runtime is unsupported — toggling `presence` / `syncStatus` between `undefined` and set remounts the editable when neither `toolbar` nor `blockControls` wraps it.

```tsx
// One editor + an app-owned undo/redo stack (toy whole-document history; a real app syncs ops).
const [doc, setDoc] = useState(emptyDoc());
const [undo, setUndo] = useState<RichDoc[]>([]);
const [redo, setRedo] = useState<RichDoc[]>([]);
const [sel, setSel] = useState<RichRange | null>(null); // local user's selection, relayed to peers
const change = (d: RichDoc) => {
  setUndo((u) => [...u, doc]);
  setRedo([]);
  setDoc(d); // the exact object onChange gave
};
<RichTextEditor
  value={doc}
  onChange={change}
  history="external"
  onUndo={() => {
    const prev = undo.at(-1);
    if (!prev) return;
    setUndo(undo.slice(0, -1));
    setRedo([...redo, doc]);
    setDoc(prev);
  }}
  onRedo={() => {
    const next = redo.at(-1);
    if (!next) return;
    setRedo(redo.slice(0, -1));
    setUndo([...undo, doc]);
    setDoc(next);
  }}
  canUndo={undo.length > 0}
  canRedo={redo.length > 0}
  createBlockId={() => `${clientId}-${crypto.randomUUID()}`}
  onSelectionChange={setSel}
  presence={[{ id: 'bob', name: 'Bob', color: 'var(--color-success)', selection: bobSel }]}
  syncStatus="synced"
/>;
```

## Stored format

The editor's `value` is the stored format: a `RichDoc` is `{ blocks: Block[] }`, an ordered, **flat** list (no block tree — lists nest by `depth`). Store it as JSON; `toHtml` / `toMarkdown` are exports, not the source of truth. **New in wave 2** rows are new stored shapes: a sync layer with its own schema (e.g. eocrm's Yjs mapping) must add them or it will drop them.

<!-- prettier-ignore -->
| Block `type` | Attributes (besides `id`, `type`, `inlines`) | Notes |
|---|---|---|
| `paragraph` | — | |
| `heading` | `level`: `1 \| 2 \| 3` | |
| `bullet_item` | `depth`: 0-based nesting | |
| `ordered_item` | `depth` | Numbering is derived from position, not stored. |
| `checklist_item` — **new in wave 2** | `depth`; `checked`: `boolean` (absent = unchecked) | |
| `blockquote` | — | |
| `code_block` | `language` — **new in wave 2**: absent = plain text | Inline marks inside it aren't rendered or serialized. |
| `divider` — **new in wave 2** | — | Void: `inlines` is a single empty run. |
| `attachment` | `src`, `name`, `mime`, `width`, `height`, `alt`, `align`: `'left' \| 'center' \| 'right'`; transient `status`: `'uploading' \| 'ready' \| 'error'` and `uploadError` | Void. `status`/`uploadError` exist only while an upload is in flight or failed; such blocks never serialize to HTML/Markdown. |
| `linkCard` — **new in wave 4** | `href` (absolute http(s)); `title`, `description`, `siteName`, `image`, `favicon` (all optional text; `image` / `favicon` absolute http(s) only) | Void. A snapshot from `resolve`, rendered as text. **No status is stored**: loading and failure are local editor state, so a shared doc never holds a half-resolved card. |
| `embed` — **new in wave 4** | `provider`: provider key; `href` (absolute http(s) page URL); `aspectRatio` (width ÷ height, clamped to 0.25-4); `title`; `width`; `align` (as for attachments) | Void. **The iframe URL is never stored**, only rebuilt from the provider at render. |

`code_block.language` holds a canonical name: `javascript`, `typescript`, `json`, `php`, `python`, `sql`, `bash`, `yaml`, `html`, `css`, `markdown`, `go`, `kotlin`, `java`, `csharp`, `rust`. HTML/Markdown import lower-cases and normalises aliases — `js`, `jsx` → `javascript`; `ts`, `tsx` → `typescript`; `sh`, `shell`, `zsh` → `bash`; `py` → `python`; `yml` → `yaml`; `md` → `markdown`; `cs`, `c#` → `csharp`; `kt` → `kotlin`; `rs` → `rust`; `htm`, `xml` → `html` — and stores no attribute for `plain` / `text` / `plaintext`. Any other value is stored as-is (lower-cased) and rendered plain. Canonical names and simple identifiers (`[\w+#.-]+`, e.g. `swift`, `objective-c`) round-trip through HTML and Markdown; other characters do not survive: Markdown export strips them from the fence info, and HTML import ends the name at the first whitespace.

Each `inlines` entry is `{ text, marks }`. Marks: `bold`, `italic`, `underline`, `strike`, `code`, `link` (`href`), `mention` (`id`, `label`), `textColor` / `bgColor` (`color`: a palette key such as `'red'`, never a raw value). The inline `code` mark is not new to the model, but before wave 2 only paste/import produced it; now the editor creates it (⌘/Ctrl+E, the toolbar, the backtick rule), so a sync schema that skipped it must add it. Applying it strips the other formatting marks from the range at edit time; stored documents are never rewritten.

**Containers — new in wave 3** (a sync schema must add these or it will drop or flatten them):

<!-- prettier-ignore -->
| Field / type | Shape | Notes |
|---|---|---|
| `parent` (any block) | id of the containing `callout` / `toggle` | Absent = top level. List `depth` stays relative to the list's container. |
| `callout` | `tone`: `'info' \| 'success' \| 'warning' \| 'danger' \| 'neutral'` (absent or unknown = `info`); `icon`: one emoji (anything else is ignored) | Holds no text (`inlines` is a single empty run); its body is its children. |
| `toggle` | `inlines` = the summary line; `defaultOpen`: `boolean` (absent = closed) | Body = its children. `defaultOpen` is only each viewer's starting state. |
| `table` — **new in wave 3b** | `rowIds`: `string[]`; `colIds`: `string[]`; `headerRow`: `boolean` (absent = no header row); `colWidths`: `Record<colId, number>` (fractions of the table width, keyed by column id; absent = equal) | Holds no text. Grid structure lives only in `rowIds` / `colIds`; its children are the cell contents. |
| `cell` (a table's child) — **new in wave 3b** | `'<rowId>:<colId>'` | Which cell the block sits in (with `parent` = the table id). Meaningless, and dropped by the editor, outside a table. |

- **Order invariant:** a container's descendants follow it contiguously, in pre-order — the doc is still one flat list, a tree written out in document order. Everything the editor and import produce keeps it.
- **Tolerant view, no repair writes:** a doc that breaks the rules (e.g. after a merge of concurrent edits) is _interpreted_, never rewritten behind your back — a block whose `parent` is missing, is not a container, or isn't inside that container's contiguous run reads as top level; nesting deeper than 16 containers (`MAX_CONTAINER_DEPTH`) reads as siblings at the cap; a `parent` cycle can't loop. An empty container shows one virtual empty paragraph that is never written back until the user types in it (that edit is theirs). So several clients never race to "fix" a shared doc.
- **Tables:** the order of the cells' blocks inside the table's run is **not** enforced — only the order of blocks within one cell matters; the grid comes from `rowIds` × `colIds`. Map `rowIds` and `colIds` to Y.Arrays (not one replaced value) so concurrent row and column edits from different users merge. New row and column ids come from `createBlockId` when that prop is passed, so they are peer-unique; without it they are session-unique `rtN` ids, and concurrent row / column adds from two peers can collide. Tolerant rules: a child whose `cell` names a missing row or column is not shown (nor exported); a table child with no `cell` shows in the first cell; a cell with no blocks shows one virtual empty paragraph; duplicate row / column ids are read once; content past the size caps shows after the table. Nothing is rewritten.
- **Never sync toggle open state.** Open/closed is per viewer and not in the doc; only `defaultOpen` (set by whoever authored it) is stored.
- **Cards and embeds (wave 4):** both are void blocks and may sit in containers and cells. Store `linkCard` (`href`, `title`, `description`, `siteName`, `image`, `favicon`) and `embed` (`provider`, `href`, `aspectRatio`, `title`, `width`, `align`) fields; enable `linkPreview` / `embeds` only after your sync schema handles them, or pasted ones degrade to a link. Never share paste-chooser or card-loading state; it is per client. HTML contract: card `<a data-link-card href data-title data-description data-site-name data-image data-favicon>`; embed `<figure data-embed data-provider data-aspect-ratio data-width>` with a link (export adds a derived iframe that import never reads). `toMarkdown` turns both into a plain link `[title](href)` (the URL when untitled), so a Markdown round trip loses the card or embed.
- **Enable each type only after your sync schema handles it** (`parent` plus that type's attributes; for tables also `cell`, `rowIds`, `colIds`, `headerRow`, `colWidths`) — until then leave `blocks.callout` / `blocks.toggle` / `blocks.table` off and pasted containers degrade to plain blocks.

UI state is not stored: the slash menu, the language picker, open menus, toggle open/closed, Escape-then-Tab, the caret. Nothing in the doc records whether something is open or focused.

**Anti-patterns**

- ❌ Treating it as uncontrolled — you MUST feed `onChange`'s doc back into `value`, or edits won't stick. Never mutate `value` in place.
- ❌ Storing `onChange`'s doc later (debounced / `setTimeout` / after an `await`), or deferring `value` itself (`startTransition` / `useDeferredValue` on the editor's doc) — every edit builds on the current `value`, so the next keystroke can beat the late update and drop text. Store it right away; defer the expensive consumers (preview, autosave) instead. An edit whose doc hasn't arrived as `value` by the next edit, undo or upload settle is treated as rejected: its undo step is dropped and its caret isn't restored.
- ❌ Cloning or normalizing the doc in `onChange` before storing it (`setDoc(structuredClone(d))`, a re-parse, an immutable-library copy) — the editor detects an outside `value` replacement by object identity, so a copy wipes undo history on every keystroke. Store the exact object `onChange` gave you; transform only on save.
- ❌ Toggling `presence` / `syncStatus` between `undefined` and set at runtime — it can remount the editable (focus and caret lost); set them from the first render.
- ❌ `history="external"` without `onUndo` / `onRedo` — ⌘Z and the toolbar buttons do nothing.
- ❌ Non-unique ids from `createBlockId` (a bare counter shared across users) — blocks collide in the shared doc; prefix a client id.
- ❌ Implementing your own undo/redo stack (except with `history="external"`) — history is tracked internally (⌘/Ctrl+Z, ⌘/Ctrl+⇧Z or ⌘/Ctrl+Y, toolbar buttons).
- ❌ Hand-rolling a link UI or a toolbar by reaching into the DOM — press ⌘/Ctrl+K or pass `toolbar`; both route through the controlled `value`/`onChange` round-trip.
- ❌ Pre-stripping pasted HTML to plain text — paste rich HTML directly; the editor parses it (sanitized) into the model. Seed stored content with `fromHtml` / `fromMarkdown`.
- ❌ Hand-rolling HTML/Markdown from the model — use `toHtml` / `toMarkdown`.
- ❌ Using mentions or `renderMention` for plain links — that is the link tool (⌘K) / `renderLink`. A mention chip is an inert reference carrying an `id`, not a navigable anchor; the two compose.
- ❌ Returning thousands of unfiltered items from `onQuery` — filter server-side (or by `query`); the menu renders what you return.
- ❌ Relying on Markdown to preserve mentions — `toMarkdown` is lossy (plain `@label`); use `toHtml`/`fromHtml` to round-trip the id.
- ❌ Building a custom block drag/menu by reaching into the DOM — pass `blockControls`; insert/move/duplicate/delete route through `value`/`onChange` and are undoable.
- ❌ Expecting Backspace to delete a whole block — it edits text; use the block menu's Delete (or select the block's text and delete).
- ❌ Persisting or submitting the doc while an upload is in flight — gate your submit on `upload.onUploadingChange` (transient attachment blocks are skipped by `toHtml`/`toMarkdown`, but the model still carries them until they settle).
- ❌ Relying on the picker `accept` for validation — it is only a hint and paste bypasses it; enforce size/type inside `onUpload` and reject to show an error.
- ❌ Expecting image alignment/width to survive a Markdown round-trip — they serialize to HTML only; the stored RichDoc JSON is lossless.
- ❌ `slashMenu` together with `mentions={{ trigger: '/' }}` — both menus claim `/`. Keep mentions on `@` (the default) when the slash menu is on.
- ❌ Async work inside `SlashItem.run` (`await fetch(...)` then `api.insertBlocks`) — `run` is synchronous and the API is only valid during that call. Insert a placeholder or nothing, fetch, then commit the result yourself through `value`.
- ❌ Storing aliases or display names in `code_block.language` when you build docs by hand (`'ts'`, `'TypeScript'`) — store the canonical name (`'typescript'`); only import normalises.
- ❌ Syncing the doc through a schema that only knows the pre-wave-2 block types — `divider`, `checklist_item` / `checked` and `code_block.language` are silently lost. Extend the schema (see Stored format).

- ❌ Enabling `blocks.callout` / `blocks.toggle` before your sync schema (e.g. eocrm's Yjs mapping) stores `parent`, `tone`, `icon` and `defaultOpen` — container bodies come back flattened to top level and tones lost. Extend the schema first, then flip the flag.
- ❌ Storing or syncing a toggle's open/closed state (or writing it into `defaultOpen` on every click) — it is per-viewer view state; one user collapsing a section must not collapse it for everyone.
- ❌ "Repairing" a doc whose `parent` links are inconsistent on load or in `onChange` (re-parenting, reordering) — the editor already interprets it tolerantly, and competing automatic repairs from several clients fight in a shared doc. Fix structure only through user edits or import.
- ❌ Enabling `blocks.table` before your sync schema stores `cell`, `rowIds`, `colIds`, `headerRow` and `colWidths` — tables come back as loose paragraphs in the first cell or vanish. Store `rowIds` / `colIds` as Y.Arrays, not a replaced JSON value, or concurrent row and column edits overwrite each other.
- ❌ Reordering a table's child blocks to match the grid (row by row) on load or save — cell order in the flat list is free by design, and competing reorders fight in a shared doc.
- ❌ Nesting a table in a table cell by hand — the editor never creates one (insert, paste, wrap and drag all refuse or place it after the outer table); a hand-built nested table still renders, but editing inside it is unsupported. Keep tables at the top level or inside callouts / toggles.
- ❌ Building nested content with a real tree (`children` arrays) or out-of-order children by hand — the model is flat; set `parent` and keep descendants right after their container.
- ❌ Putting iframe URLs in documents (a stored `embedUrl`, or HTML with a hand-written `<iframe>`) - the DS ignores them; store the page `href` and the provider `key`, and add an `EmbedProvider` for new sites.
- ❌ Passing untrusted or user-supplied provider definitions or `sandbox` strings in `embeds` — `sandbox` and `allow` are applied as given; only pass providers you wrote or shipped.
- ❌ Returning third-party image or favicon URLs from `resolve` — readers' browsers then hit those hosts; return proxied or re-hosted URLs.
- ❌ Syncing paste-chooser or card-loading state, or writing a `status` onto a card — both are local to the client that asked.
- ❌ Fetching previews inside `onChange` / on load to fill cards — cards are a snapshot taken once through `resolve`; "Refresh preview" is the explicit re-fetch.

When NOT to use: read-only display → `<RichText>`. It's controlled — render `onChange`'s doc back into `value`, never mutate in place.
