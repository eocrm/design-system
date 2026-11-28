# RichTextEditor wave 3 — containers: callout, toggle, table

Tasks: DS-100 (callout), DS-102 (toggle), DS-97 (table). Requested for the
eocrm wiki (EO-260). Builds on wave 2 (0.9.3).

## Intent

Wiki pages need highlighted notes, collapsible sections and tables whose cells
hold real content — images, links, lists, checklists, code, not just text
(dpws, 2026-11-28: "we need to be able to put images in cells, links, etc...
anything"). All three are _containers_: blocks that hold other blocks.

## Decisions taken with dpws

- **Model: flat block list + `parent` id** (not a nested tree, not text-only
  containers). The document stays one ordered list — eocrm's Yjs storage stays
  a list and gains one attribute plus the new block types.
- **Nesting: anything inside anything, except a table inside a table cell.**
  Callouts and toggles may sit in cells and in each other.

## Approaches considered

1. **Flat list + `parent`** (chosen). A tree written out in document order, the
   same idea as list `depth`. Smallest change to caret, undo, drag/move,
   serializers and the Yjs schema.
2. **Real block tree (`children`)**. Any depth, cleaner long-term; rewrites
   selection, transforms, drag and every serializer, and turns eocrm's Yjs
   schema into nested maps. 2–3× the work, high regression risk.
3. **Text-only containers** (body = inline text). Trivial, but no images/lists
   in cells or callouts — fails the stated need.

## Model

- `Block.parent?: string` — the id of the containing callout, toggle or table
  block (table content also carries `cell`, below). Absent = top level.
- **Order invariant:** a container's descendants follow it contiguously in
  document order (pre-order). Engine helpers: `parentChain(doc, id)`,
  `subtreeEnd(doc, index)`, `isInside(doc, id, containerId)`.
- **Tolerant view, no silent repair writes** (my call — a shared doc must not
  get competing automatic repairs from several clients): renderers and the
  editor _interpret_ violations without writing them back — a block whose
  `parent` doesn't exist renders at top level; a cell whose row/column no
  longer exists is not rendered; an empty container or cell renders one
  virtual empty paragraph that becomes real only when the user types in it
  (that edit is the user's own commit). Import (`fromHtml`/`fromMarkdown`)
  produces well-formed docs, so normalisation happens there only.
- List `depth` stays relative to the list's container.
- `callout`: `{ type: 'callout', tone: 'info'|'success'|'warning'|'danger'|'neutral', icon?: string }`.
  Holds no text itself; its body is its children (≥1 block).
- `toggle`: `{ type: 'toggle', inlines (= summary line), defaultOpen?: boolean }`.
  Body = children (≥1 block). Open/closed is view state per viewer, never
  synced; `defaultOpen` is only the initial state.
- `table`: `{ type: 'table', rowIds: string[], colIds: string[], headerRow?: boolean, colWidths?: Record<colId, number> }`
  (dpws, 2026-11-28: row + column id lists, so concurrent row/column edits
  merge — eocrm maps `rowIds` and `colIds` to Y.Arrays). A cell is addressed
  as row × column; cell content = blocks with `parent: <tableId>` and
  `cell: '<rowId>:<colId>'` (≥1 per cell when rendered). `colWidths` are
  fractions keyed by column id (absent = auto). Rectangular grid; no merged
  cells (not requested — later if needed).
- **Cell order in the flat list is not enforced** (my call): cell content
  blocks stay contiguous inside the table's subtree, but renderers and
  serializers group them by `cell` key; order _within_ a cell is document
  order. So adding/removing/reordering rows or columns only edits
  `rowIds`/`colIds` (plus deleting the removed cells' blocks), never reorders
  other blocks.
- **Nesting rule:** no `table` whose parent chain contains a table cell. Paste
  or slash/turn-into that would break it inserts the table after the
  outermost table instead.
- All ids (rows, columns, children) come from `createBlockId`; the existing
  `renameNewBlocks` path also renames row/column ids and remaps children's
  `parent` and `cell`. Every structural edit commits with `onEdit` kind `'other'`.

## Editor

Common: insert from toolbar block dropdown, block menu ("Turn into" wraps the
current block / selection unit in a callout or toggle; "Unwrap" lifts children
out), and the slash menu (Advanced group). Drag/move: a container moves with
its subtree; blocks can be dragged into and out of callouts, toggles and cells.
Backspace at the start of the first child of an empty container removes the
container (unwrap).

- **Callout:** Enter inside makes a new block in the callout; Enter on an empty
  last line exits it (block after the callout). Tone + emoji changed from the
  block menu ("Tone ▸", "Icon ▸" via EmojiPicker). Backspace at the start of an
  empty single-paragraph callout turns it back into a paragraph.
- **Toggle:** summary is editable; a chevron button (real `<button>`,
  `aria-expanded`) opens/closes. Enter at the end of the summary goes into the
  body (opening it). Collapsing with the caret in the body moves the caret to
  the end of the summary. Input rule: `>> ` at the start of a paragraph makes a
  toggle (my call — `> ` is already blockquote).
- **Table:** created 3×3 with header row on. Tab / Shift+Tab move between
  cells; Tab in the last cell adds a row. Arrow keys leave a cell at its
  first/last line into the neighbouring cell. A small table toolbar (anchored
  above the table while the caret is in it): add row above/below, add column
  left/right, delete row/column, toggle header row, delete table. Column
  resize by dragging the column border (writes `colWidths`). Cell range
  selection: Shift+arrows / drag across cells selects a rectangle; Delete clears
  those cells, copy yields TSV + HTML table. Paste of TSV or an HTML table with
  the caret in a table fills cells from the caret and adds rows/columns as
  needed; outside a table it creates a table.

## Read-only (`<RichText>`)

- Callout: `<aside>` with DS tone tokens (Alert's tone colours), the tone icon
  (or the emoji), and a visually hidden tone label ("Warning:") so colour is
  never the only signal.
- Toggle: native `<details>`/`<summary>` (keyboard + expanded state for free),
  `open` from `defaultOpen`.
- Table: DS `Table` look inside a horizontally scrolling region
  (`role="region"`, labelled, focusable) so a wide table never widens the page;
  real `<th scope="col">` for the header row.

## Serialization

- HTML: callout `<aside data-callout data-tone="warning">…</aside>`; toggle
  `<details><summary>…</summary>…</details>`; table `<table>` (`<thead>` with
  `<th scope="col">` when `headerRow`), cell content as block HTML. `fromHtml`
  imports these plus generic `<table>` (pasted from sheets/Docs/web), GitHub
  alert markup and `<details>`. Images in cells import as attachments in cells.
- Markdown (my calls): callout ↔ GitHub alert blockquote — info `[!NOTE]`,
  success `[!TIP]`, neutral `[!IMPORTANT]`, warning `[!WARNING]`, danger
  `[!CAUTION]`. Toggle → raw HTML `<details>` (GFM allows it); imported back.
  Table → GFM pipe table when every cell is a single paragraph of inline
  content, otherwise a raw HTML `<table>`; both import back.

## Accessibility

Callout tone carried by icon + hidden label; toggle expanded state via
`<details>` / `aria-expanded`; table header cells with `scope`, the scroll
region keyboard-focusable; table toolbar is a DS toolbar with i18n labels; all
new strings en + ru.

## Gating (my call)

New prop `blocks?: { callout?: boolean; toggle?: boolean; table?: boolean }`
on `RichTextEditor`, default all off. A disabled type is unreachable from the
toolbar, block menu, slash menu and input rules, and paste/`fromHtml` import
degrades it (callout → its children; toggle → summary paragraph + body;
table → one paragraph per cell, row-major). `<RichText>` always renders all
types. So eocrm turns each on only once its Yjs schema handles it.

## Selection (my call)

Table cell-range selection is internal to the editor. The public selection
API (`controller.getSelection`, `onSelectionChange`, `presence`) keeps the
anchor/focus text range — a rectangle is reported as a range from the anchor
cell's start to the focus cell's end, so peers see a text range. Undo restores
a text caret. A public rectangle type can come later if eocrm needs it.

## Delivery (my call)

Two PRs, one release each, same spec:

- **3a** — `parent` model, normaliser, container editing primitives
  (enter/exit/unwrap/drag in and out), callout, toggle, serializers, docs.
- **3b** — table on top of 3a.

## Shared editing / stored format

Docs' Stored format gains `parent`, `cell`, `callout` (`tone`, `icon`),
`toggle` (`defaultOpen`), `table` (`rowIds`, `colIds`, `headerRow`,
`colWidths`), the order invariant and the tolerant-view rules. eocrm must extend its Yjs schema before enabling these in the
wiki; a sync layer must never share toggle open state.

## Left to the builder

Icon set, exact CSS, table toolbar layout, emoji picker placement, test
placement per package rules.
