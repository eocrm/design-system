# RichTextEditor wave 3b (tables) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the `table` container block (DS-97) in RichText / RichTextEditor on top of the wave-3a container model, opt-in via `blocks.table`.

**Architecture:** A table is a container whose children are grouped by a `cell` key (`'<rowId>:<colId>'`). Every engine comparison that today uses a block's effective `parent` switches to its effective **body key** (`parent` + `cell`), so a cell behaves like its own small container: merges, deletes, caret snapping, exit/backspace rules and drag never cross a cell boundary. Grid structure lives in `rowIds`/`colIds` (two lists, so concurrent row and column edits merge in Yjs); cell order inside the table's flat subtree is not enforced.

**Tech Stack:** React 19, TypeScript, Vitest (`unit` Node / `dom` jsdom), SCSS modules (tokens only).

**Spec:** `docs/superpowers/specs/2026-11-28-rte-wave3-containers-design.md` — Model (table), Editor → Table, Read-only → Table, Serialization (tables), Selection, Gating, Stored format. Read it before any task. Wave-3a behaviour (callout/toggle) must stay exactly as shipped in 0.9.4.

## Global Constraints

- `packages/design-system/CLAUDE.md` Hard rules: tokens-only SCSS; no layout properties in component SCSS (sanctioned exceptions only); `:focus-visible`; i18n en + ru for every string; JSDoc on every export; Hard rule 10.
- Paths relative to `packages/design-system/`. Tests: `npx vitest run <paths>`.
- Stored values: `type: 'table'` with `rowIds: string[]`, `colIds: string[]`, `headerRow?: boolean`, `colWidths?: Record<colId, number>` (fractions); table content blocks carry `parent: <tableId>` and `cell: '<rowId>:<colId>'`. No other new stored fields.
- Tolerant view (no repair writes): a table child whose `cell` names a missing row/column is not rendered; a cell with no blocks shows a virtual empty paragraph in the editor; a child of a table with no `cell` renders in the first cell; rendering/serialisation never throws on malformed grids (duplicate ids, empty lists).
- No table inside a table cell (anywhere in a cell's ancestor chain). Creation, paste, slash insert, wrap and drag that would break it insert the table after the outermost table instead (or refuse the move).
- `blocks.table` default off: unreachable from toolbar, block menu, slash, paste (degraded: one paragraph per cell, row-major, cell content lifted), drag. `<RichText>` renders tables always.
- Cell-range selection is editor-internal; the public selection (`controller.getSelection`, `onSelectionChange`, `presence`) reports a text range from the anchor cell's start to the focus cell's end.
- Every structural edit is one `commit(…, 'other')`; undo restores structure and caret.
- Existing documents (no tables) render byte-identically and behave exactly as before; existing callout/toggle tests stay green unchanged.
- Commit after each task; no trailers; stage files explicitly.

## Review Focus

1. **Concurrent-style edits from a peer**: a cell block whose row was deleted, a row added with no blocks, duplicate row ids — render, edit and serialise without crashing or writing repairs (Task 1, 3).
2. **Typing and Backspace at cell boundaries** never merge text across cells (Task 1, 4).
3. **Paste of a sheet (TSV) / Google Docs / Word table** into a cell and into a paragraph (Task 2, 6).
4. **Wide tables never widen the page** (Task 3).
5. **Undo of add/delete row/column and of a multi-cell Delete** restores exact content (Task 5, 6).

---

### Task 1: Model + engine (body keys, grid ops, invariants)

**Files:** `RichText/engine/model.ts`, `containers.ts`, `transforms.ts`, `blockUnit.ts`, `RichTextEditor/commands.ts`; Create `RichText/engine/table.ts`; tests alongside + extend `RichTextEditor/containers.fuzz.test.ts`.

**Interfaces (produces):**

- `Block.cell?`, `Block.rowIds?`, `Block.colIds?`, `Block.headerRow?`, `Block.colWidths?`; `BlockType` += `'table'`; `isContainer` includes table.
- `containers.ts`: `bodyKey(doc|tree, index): string` (`parent` ⊕ `cell`); `resolveTree` also returns per-block effective `cell` (undefined unless the effective parent is a table and the cell exists; a table child with no/invalid cell → see Global tolerant rules); helpers `cellBlocks(doc, tableIdx, cellKey): number[]`, `firstInBody`/`lastInBody`.
- All transforms/commands that compare or assign parents use body keys and carry `cell`: `rightHalf`/`createBlock` attrs, `splitBlock`, `insertText`/`insertVoidBlock` on voids, `mergeBlockBackward`, `deleteRange` (never merges across bodies), `insertFragment` (top-level fragment blocks take the caret's body; fragment-internal `cell` keys kept only when their table is in the fragment), `insertEmptyBlockBelow`, `runInsertDivider`, `runExitContainer`, `runContainerEnter/Backspace` (cell = body: Enter on empty last line of a cell does NOT exit the table — it stays (cells are exited with Tab/arrows); Backspace at a cell's first block start is a no-op), `runWrap` (never wraps across cells; wrap inside a cell is allowed for callout/toggle), `runUnwrap`, `moveBlockUnit`/`moveBlockUnitToIndex(…, parentId?, cell?)` (validate cell exists), `cloneBlocks`, `selectionSlice`/`cutSlice` (a whole table only when fully covered), `degradeContainers` (table → per-cell paragraphs row-major + lifted content, `cell` dropped), `liftContainers`/`capContainerDepth` (drop `cell` when lifting), `nestingAllowed` (forbid table in a cell's chain), `calloutCaret` (unchanged for callouts; a caret on a table block snaps to the first cell's first text block).
- `table.ts` pure grid ops, each returning `{ doc, selection }`: `createTable(doc, at, rows=3, cols=3, headerRow=true)`, `addRow(doc, tableId, rowId, 'above'|'below')`, `addColumn(doc, tableId, colId, 'left'|'right')`, `deleteRow`, `deleteColumn` (delete that row/column's cell blocks; deleting the last row/column deletes the table), `toggleHeaderRow`, `setColumnWidths`, `deleteTable`; ids from `nextId` (renamed by `createBlockId` in the editor).

- [ ] Step 1: failing tests — body-key behaviour (split/merge/delete/paste never cross cells; `cell` carried on split/void insert/paste), each grid op incl. last-row deletion, tolerant cases (Review Focus 1), table-in-table refusal, degrade, cut/copy whole vs partial table; extend the fuzz test: table generator (2–3 rows/cols, cells with paragraphs/lists/callouts), invariants (cell keys valid for rendered blocks, no cross-cell text merge, table never inside a cell) and the new grid ops in `randomOp`.
- [ ] Step 2–4: RED, implement, GREEN; `npx vitest run src/components/RichText src/components/RichTextEditor`, `npx tsc --noEmit`. Existing callout/toggle tests unchanged.
- [ ] Step 5: commit `feat(RichText): table model — cell bodies, grid ops (DS-97)`.

### Task 2: Serialization

**Files:** `engine/toHtml.ts`, `fromHtml.ts`, `toMarkdown.ts`, `mdToHtml.ts`; tests.

- toHtml: `<table data-table>` with `<colgroup>` when `colWidths`, `<thead><tr><th scope="col">` when `headerRow`, `<tbody>`, cells containing their blocks' HTML (single plain paragraph → inline content only).
- fromHtml: remove table tags from `DROP_TAGS`; import any `<table>` (thead/tbody/tfoot, th/td, `<colgroup>`/`width` → `colWidths`, first row of `<th>` or `<thead>` → `headerRow`); `colspan`/`rowspan` expand into empty cells (merged cells not modelled); cell content via the normal block walker (images, lists, links kept); a `<table>` nested in a cell is flattened into that cell's content as paragraphs (table-in-table rule); depth caps still apply; images in cells become attachments in cells.
- Markdown: GFM pipe table when `headerRow` is on and every cell is a single paragraph of inline content (GFM requires a header row; a GFM table imports with `headerRow: true`); otherwise raw HTML `<table>` (covers header-less tables and rich cells). `mdToHtml` gains a GFM table rule (header + delimiter row, alignment ignored) before the paragraph fallback; raw `<table>` HTML blocks pass through to fromHtml (like `<details>`).

- [ ] Steps: failing round-trip tests (HTML, Markdown both forms), imports from Google Sheets/Docs/Word-shaped HTML samples (Review Focus 3), colspan expansion, table-in-cell flattening; implement; GREEN; commit `feat(RichText): serialize tables (DS-97)`.

### Task 3: Read-only rendering

**Files:** `engine/renderDoc.tsx`, `RichText/RichText.tsx`, `_prose.scss` / `RichText.module.scss`, Create `RichText/RichTextTable.tsx`; tests.

- Read-only: `<div role="region" aria-label={t('richText.table')} tabIndex={0}>` scroll wrapper (horizontal scroll, never widens the page — Review Focus 4) containing a semantic `<table>` styled like DS `Table` via tokens (borders, padding, header weight); `<th scope="col">` header cells; `colgroup` widths as percentages. Don't import the DS `Table` component unless it is already in the `rte` bundle and fits (check `npm run size`).
- Editable markup (owned here, Task 4 adapts selection to it): `<div data-container-id={tableId} data-table>` → scroll wrapper → `<table>` with `<td data-cell={key}>` / `<th data-cell>` each holding the cell's blocks or a virtual empty paragraph (no data-block-id).
- i18n: `richText.table` (en "Table", ru "Таблица").
- [ ] Steps: capture BASE byte-identical fixture first; failing tests (semantics, region label/focusable, header scope, widths, tolerant rendering, wide table container has `overflow-x` and `max-inline-size: 100%`); implement; GREEN; stylelint; commit `feat(RichText): render tables (DS-97)`.

### Task 4: Editor — rendering, selection, cell navigation

**Files:** `RichTextEditor/RichTextEditor.tsx`, `selection.ts`; tests.

- Selection mapping inside cells (incl. `virtualParagraphOf` / `emptyContainerAt` for a cell's virtual paragraph → typing/IME/paste creates the first block of that cell with `parent`+`cell`).
- Keys (inserted in the keydown order before list Tab handling, after slash/mention): Tab → start of next cell (row-major); Shift+Tab → previous cell; Tab in the last cell adds a row below and moves there (one 'other' commit); Escape-armed Tab still leaves the editor. ArrowUp at the first line of a cell → same column, row above (last line); ArrowDown at the last line → row below; at the table's first/last row → leave the table above/below (create an empty paragraph after the table if none, one commit). ArrowLeft at cell start / ArrowRight at cell end → previous/next cell.
- Enter inside a cell makes a new block in that cell; Backspace at a cell's start does nothing (no cross-cell merge — Review Focus 2).
- [ ] Steps: failing tests for each key path and the virtual paragraph; implement; GREEN; commit `feat(RichTextEditor): table editing and cell navigation (DS-97)`.

### Task 5: Editor — insert, table toolbar, column resize, gating

**Files:** `RichTextEditor.tsx`, Create `RichTextTableToolbar.tsx`, `RichTextToolbar.tsx`, `RichTextBlockMenu.tsx`, `slashItems.tsx`, `RichTextEditor.module.scss`, i18n; tests.

- `blocks.table` gating everywhere (toolbar dropdown "Table", block menu insert-below "Table", slash Advanced "Table"; paste/insertBlocks degrade when disabled). Remove the "reserved" wording from JSDoc/docs.
- Insert creates a 3×3 table with header row on, caret in the first cell.
- Table toolbar: a DS toolbar (`role="toolbar"`, roving tabindex like the existing RichTextToolbar) anchored above the table (`useAnchoredFloating`) while the caret is in it and the editor isn't readOnly: Add row above / below, Add column left / right, Delete row / column, Header row (toggle, `aria-pressed`), Delete table. Each one 'other' commit (Review Focus 5). i18n en+ru for every label.
- Column resize: a `contentEditable={false}` handle on each column's inline-end border (pointer drag, keyboard: focusable separator `role="separator" aria-orientation="vertical" aria-valuenow` with ArrowLeft/Right adjusting by 5%), writes `colWidths` on release (one commit); min width 10%; RTL-aware.
- [ ] Steps: failing tests; implement; GREEN; stylelint; commit `feat(RichTextEditor): table toolbar, column resize, gating (DS-97)`.

### Task 6: Editor — cell-range selection, copy/paste TSV and tables

**Files:** `RichTextEditor.tsx`, Create `tableSelection.ts` (pure helpers), `commands.ts`; tests.

- Rectangle selection: Shift+Arrow across a cell boundary, or pointer drag from one cell into another, selects a cell rectangle (editor state, not DOM selection); cells get a token highlight (`aria-selected` on cells; announce the count via the existing live region — Hard rule 10); Escape or a plain click clears it.
- Delete/Backspace on a rectangle clears those cells' content (each keeps one empty paragraph) — one 'delete' commit; typing replaces the anchor cell content.
- Copy/cut a rectangle: `text/plain` TSV (cell text, tabs/newlines escaped as spaces) + `text/html` table of the rectangle; cut clears the cells.
- Paste with the caret in a cell: TSV (no HTML table) or an HTML table fills cells starting at the caret cell, adding rows/columns as needed (one commit); a single-cell paste behaves like normal paste. Paste of a table outside a table creates a table (subject to gating/table-in-table).
- Public selection reports the anchor-cell-start → focus-cell-end text range.
- [ ] Steps: failing tests (rectangle via keys and pointer, delete, copy TSV/HTML, paste TSV growing the grid, Review Focus 3/5); implement; GREEN; commit `feat(RichTextEditor): table cell selection, copy and paste (DS-97)`.

### Task 7: Drag/move + docs + playground + gates

**Files:** `RichTextBlockControls.tsx`, `blockDrop.ts`, `blockUnit.ts` (drag into/out of cells: the drop target resolves to a cell under the pointer; `moveBlockUnitToIndex` with `cell`; whole-table drag moves its subtree; table-in-cell refused), docs (`RichTextEditor.md`: Tables section, keyboard, toolbar, selection, paste; Stored format rows for `table`, `cell`, `rowIds`/`colIds`/`headerRow`/`colWidths`, cell order not enforced, tolerant rules, "map rowIds/colIds to Y.Arrays"; anti-patterns), `RichText.md`, playground (Wiki page example gains `blocks.table` and a pricing table with an image and a checklist in cells; RichTextDemo a read-only wide table showing horizontal scroll), gates (`make test`, `make build-lib`, `make lint`, `npm run format:check`, `npm run size` — raise only `rte`/`all` to measured + ~1% if needed).

- [ ] Steps: failing drag tests; implement; docs; demo; gates all exit 0; commits `feat(RichTextEditor): drag blocks into and out of table cells (DS-97)` and `docs(RichTextEditor): tables, stored format (DS-97)`.
