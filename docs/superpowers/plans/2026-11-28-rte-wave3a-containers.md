# RichTextEditor wave 3a (container model, callout, toggle) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the flat-list `parent` container model plus `callout` (DS-100) and `toggle` (DS-102) in RichText / RichTextEditor, opt-in via a `blocks` prop. Tables (DS-97) are plan 3b on top of this.

**Architecture:** Blocks gain `parent?: string`; a container's descendants follow it contiguously (pre-order). Renderers group a container's children inside a wrapper element; the editor's selection code learns that blocks may sit inside container wrappers. No automatic repair writes: views interpret malformed docs (orphans render top-level).

**Tech Stack:** React 19, TypeScript, Vitest (`unit` Node for `*.test.ts`, `dom` jsdom for `*.test.tsx`), SCSS modules with tokens only, lucide-react icons (already a dependency).

**Spec:** `docs/superpowers/specs/2026-11-28-rte-wave3-containers-design.md` — binding; read it before any task. Sections "Table", "Selection" and the table parts of serialization belong to plan 3b and are out of scope here, except that the model must not preclude them (`parent` may later point at a table and blocks may carry `cell`).

## Global Constraints

- Read `packages/design-system/CLAUDE.md` Hard rules. Tokens only in SCSS; no layout properties in component SCSS; `:focus-visible`; every user-facing string via `useTranslation()` in `messages.ts` + `en.ts` + `ru.ts`; JSDoc on every exported member; Hard rule 10.
- Paths relative to `packages/design-system/`. Run tests there: `npx vitest run <paths>`.
- Stored values: `Block.parent?: string`; `type: 'callout'` with `tone: 'info'|'success'|'warning'|'danger'|'neutral'` (default `'info'`) and `icon?: string` (an emoji); `type: 'toggle'` with summary in `inlines` and `defaultOpen?: boolean`. Toggle open state is per-view and never in the doc.
- A callout or toggle always has ≥1 child when well-formed; a view renders a virtual empty paragraph when it has none (never written back until the user types).
- Every structural edit commits through `commit(result, 'other')`. `renameNewBlocks` must remap `parent` refs of renamed ids.
- `blocks?: { callout?: boolean; toggle?: boolean; table?: boolean }` on `RichTextEditor`, all default off. Disabled types are unreachable (toolbar, block menu, slash, input rules) and pasted content degrades them (callout → its children at the callout's level; toggle → summary paragraph followed by its children). `<RichText>` renders all types always.
- Existing documents (no `parent`, no new types) must render byte-identical in read-only and editable modes.
- Commit after each task; no trailers.

## Review Focus

1. **Undo of wrap/unwrap/drag into a container** restores exact prior structure and caret — test in Tasks 5 and 6.
2. **Malformed docs from a peer** (child whose `parent` was deleted; container with zero children; child separated from its container by an unrelated block) render without crashing and stay editable — test in Tasks 1 and 3.
3. **Caret movement across container edges** (ArrowDown from a callout's last child to the block after; Backspace at the start of the block after a callout) never lands inside the callout wrapper element itself — test in Task 4.
4. **Pasting a callout/toggle into an editor with that type disabled** yields its text content, not lost text — test in Task 5.
5. **Pre-existing documents** render byte-identical (reuse the wave-2 fixture approach: capture at BASE) — test in Task 3.

---

### Task 1: Model, tree helpers, container-aware transforms

**Files:** Modify `src/components/RichText/engine/model.ts`, `transforms.ts`, `listDepths.ts`, `blockUnit.ts`; Create `src/components/RichText/engine/containers.ts`; Tests `containers.test.ts`, `transforms.test.ts`, `blockUnit.test.ts`.

**Interfaces (produces):**

- `BlockType` += `'callout' | 'toggle'`; `Block.parent?`, `Block.tone?: CalloutTone`, `Block.icon?`, `Block.defaultOpen?`; exported `type CalloutTone = 'info'|'success'|'warning'|'danger'|'neutral'`.
- `containers.ts`: `isContainer(b): boolean` (callout|toggle); `resolveParents(doc): Map<string, string | undefined>` — effective parent per block id after tolerant interpretation (missing parent → undefined; a child not inside its container's contiguous run → undefined); `subtreeEnd(doc, index): number` (exclusive end of the block's descendants); `childRange(doc, containerIndex): [start, end)`; `parentChain(doc, id): string[]`; `wrapInContainer(doc, startIdx, endIdx, container: Block): RichDoc` (inserts container before `startIdx`, sets each top-of-range block's `parent` to it, keeps inner structure); `unwrapContainer(doc, containerId): RichDoc` (removes the container, lifts its direct children to the container's parent; toggle summary becomes a paragraph in its place).
- `effectiveDepths` computes list depth runs per sibling group (blocks with the same effective parent), so a list inside a callout starts at depth 0 for that callout.
- `splitBlock`: right half inherits `parent`; splitting a **toggle summary** creates the new paragraph as the toggle's first child (`parent: toggleId`) at the start of its body.
- `mergeBlockBackward`: merges only into the previous block with the same effective parent; at the first child of a container it is a no-op (editor handles unwrap/exit). Backspace at the start of a block right after a container does not merge into the container; it moves the caret to the end of the container's last text descendant (tested).
- `deleteRange` across different parents: fully covered blocks/subtrees are removed; the two endpoint blocks are trimmed; they merge only when they share an effective parent.
- `insertFragment`: fragment-internal `parent` refs are remapped to the fragment's new ids; fragment top-level blocks get the target block's `parent`.
- New blocks created by `insertText`/`splitBlock` on a void and by `insertVoidBlock` inherit the void's `parent`.
- `blockUnitRange`: a container's unit is itself + `subtreeEnd`; list units stay as today within a sibling group. `moveBlockUnitToIndex(doc, from, to, parentId?: string)` re-parents the moved unit's head to `parentId` (undefined = top level) and keeps descendants; `duplicateBlockUnit`/`cloneBlock` remap `parent` of cloned descendants to the cloned ids.

- [ ] Step 1: failing tests — each bullet above with concrete docs (e.g. `[callout c, p a(parent c), p b(parent c), p x]`): `subtreeEnd(0)===3`; split inside `a` keeps parent; split toggle summary makes first child; merge at first child no-op; delete across callout boundary; fragment remap; move unit into/out of callout; duplicate callout remaps children; `resolveParents` for orphan, empty callout, separated child (Review Focus 2); list inside callout starts depth 0.
- [ ] Step 2: run `npx vitest run src/components/RichText/engine` — FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: re-run + `npx tsc --noEmit` — PASS; `npx vitest run src/components/RichText src/components/RichTextEditor` stays green.
- [ ] Step 5: commit `feat(RichText): container model — parent, callout/toggle types, tree helpers (DS-100/102)`.

### Task 2: Serialization

**Files:** `engine/toHtml.ts`, `fromHtml.ts`, `toMarkdown.ts`, `mdToHtml.ts`; tests alongside (Node).

**Interfaces:** consumes Task 1. Output:

- callout → `<aside data-callout data-tone="warning" data-icon="⚠️">…children html…</aside>` (`data-icon` only when set).
- toggle → `<details data-toggle><summary>…inlines…</summary>…children html…</details>` (`open` attribute when `defaultOpen`).
- Markdown callout → GitHub alert: `> [!NOTE]` info, `> [!TIP]` success, `> [!IMPORTANT]` neutral, `> [!WARNING]` warning, `> [!CAUTION]` danger, children's Markdown prefixed with `> `; icon not exported. Toggle → raw HTML block `<details>\n<summary>…</summary>\n\n…children markdown…\n\n</details>`.
- Import: `fromHtml` reads our markup, generic `<aside>` (→ info callout), GitHub's rendered alert markup (`.markdown-alert-note` etc.) and generic `<details>`; children get `parent`. `mdToHtml` turns `> [!TYPE]` blockquotes into our `<aside>` and passes `<details>` blocks through with their inner Markdown converted.
- `degradeContainers(doc, enabled: { callout?: boolean; toggle?: boolean }): RichDoc` in `containers.ts` (used by the editor on paste/value import) — callout → children lifted; toggle → summary paragraph + lifted children.

- [ ] Step 1: failing round-trip tests (HTML and Markdown) for callout of each tone, toggle open/closed, nested (toggle inside callout, list inside toggle, callout inside toggle), GitHub alert import, `<details>` import from arbitrary HTML, `degradeContainers` both types (Review Focus 4 at engine level).
- [ ] Step 2–4: RED, implement, GREEN.
- [ ] Step 5: commit `feat(RichText): serialize callout and toggle (DS-100/102)`.

### Task 3: Read-only rendering

**Files:** `engine/renderDoc.tsx`, `RichText/RichText.tsx`, `_prose.scss` / `RichText.module.scss`, Create `RichText/RichTextCallout.tsx`; tests `renderDoc.test.tsx`, `RichText.test.tsx`.

**Interfaces:** renderDoc top-level loop gets a third branch: a container block renders its wrapper and recursively renders its `childRange` slice (lists grouped per slice with per-container depths). Containers are not cached (output depends on children). Editable mode: callout wrapper `<aside data-container-id={id} data-tone>` (no `data-block-id`, no text), children inside; toggle → `<div data-container-id={id}>` containing the summary element (`data-block-id={id}`, own inlines only) and a body `<div>` holding the children. Read-only: callout `<aside>` with tone icon (lucide `Info`/`CheckCircle2`/`AlertTriangle`/`XCircle`/`Lightbulb` for neutral — reuse Alert's tone tokens via the component token layer) or the emoji, plus `<VisuallyHidden>` tone label (`t('richText.calloutTone.<tone>')` → "Note:", "Tip:", "Important:", "Warning:", "Caution:"); toggle → `<details open={defaultOpen}><summary>…</summary>children</details>` styled with tokens and a chevron.

- Orphans and empty containers per `resolveParents` (Review Focus 2); empty container → virtual empty paragraph in editable mode only.

- [ ] Step 1: capture BASE HTML for the wave-2 pre-existing fixture (Review Focus 5) before editing; failing tests: callout per tone has accessible tone label + icon, emoji replaces icon; toggle details/summary with defaultOpen; nested list depth inside callout; malformed docs; byte-identical fixture.
- [ ] Step 2–4: RED, implement, GREEN; `npx stylelint "src/**/*.scss"`.
- [ ] Step 5: commit `feat(RichText): render callout and toggle (DS-100/102)`.

### Task 4: Editor rendering + selection generalisation + gating prop

**Files:** `RichTextEditor/RichTextEditor.tsx`, `selection.ts`, `RichTextEditor.module.scss`; tests `selection.test.ts`, `RichTextEditor.test.tsx`.

**Interfaces:**

- `blocks` prop (JSDoc, defaults off) and an internal `enabled` object threaded to later tasks.
- selection.ts: block lookup and the root-children assumptions (lines ~121-160, `blockWithin`, `figureBlock`, the `node === root` void branch) generalised so blocks may be nested in `[data-container-id]` wrappers and the toggle body; `offsetWithinBlock`/`pointToDom` only count the block's own text (reuse the `blockOwnText` skip of nested `[data-block-id]`); a DOM point on a container wrapper itself (between children) maps to the nearest child edge — never to the container (Review Focus 3).
- Toggle chevron: a real `<button type="button" aria-expanded aria-controls={bodyId} aria-label={t('richTextEditor.toggleExpand'|'toggleCollapse')}>` inside a `contentEditable={false}` wrapper next to the summary; open state per view in editor state (initialised from `defaultOpen`, new toggles open); collapsing with the caret inside the body moves the caret to the end of the summary; closed body is `hidden`.
- `renameNewBlocks` remaps `parent` refs (Global Constraint).
- `blockIdFromNode`, `blockAtPointerY` respect nesting (deepest block, not container wrapper).

- [ ] Step 1: failing tests — caret placement/reading in a child of a callout and a toggle; ArrowDown/Up and click on the wrapper padding never yield a container point; toggle collapse moves caret; renamed ids remap parents; disabled `blocks` renders existing callouts from `value` but can't create them (creation is Task 5 — here assert prop typing/default).
- [ ] Step 2–4: RED, implement, GREEN.
- [ ] Step 5: commit `feat(RichTextEditor): container-aware rendering and selection (DS-100/102)`.

### Task 5: Editor behaviour — insert, enter/exit, unwrap, tone/icon, input rule, paste gating

**Files:** `RichTextEditor.tsx`, `commands.ts`, `inputRules.ts`, `RichTextToolbar.tsx`, `RichTextBlockMenu.tsx`, `slashItems.tsx`, `icons.tsx`; tests alongside.

**Interfaces:** `runWrap(doc, range, type: 'callout'|'toggle'): CommandResult` (wraps the caret's block unit, or every top-level unit the selection touches, in one container; toggle takes the first wrapped block's text as summary when it is a paragraph, else an empty summary), `runUnwrap(doc, containerId)`, `runSetCalloutTone(doc, id, tone)`, `runSetCalloutIcon(doc, id, icon | undefined)`.

- Toolbar block dropdown: "Callout", "Toggle" (when enabled). Block menu: "Turn into ▸ Callout/Toggle", on a container "Unwrap", on a callout "Tone ▸" (5 radio items) and "Icon…" (EmojiPicker popover; "Remove icon"). Slash menu (Advanced): callout, toggle (when enabled).
- Enter on an empty last child of a callout or toggle body exits: the empty block moves to after the container (same parent as the container). Backspace at the start of the first child of a container whose only child is empty → unwrap. Backspace at the start of an empty toggle summary with an empty body → turns into a paragraph.
- Input rule `>> ` (paragraph start, space) → toggle with that paragraph's remaining text as summary and one empty child.
- Paste / value import: the editor applies `degradeContainers` for disabled types to pasted fragments (not to `value`, which renders as-is).
- i18n (en/ru): `richTextEditor.callout` ("Callout"/"Выноска"), `toggle` ("Toggle"/"Раскрывающийся блок"), `unwrap` ("Unwrap"/"Убрать контейнер"), `calloutTone` ("Tone"/"Тон"), tone names info/success/warning/danger/neutral ("Info","Success","Warning","Danger","Neutral" / "Инфо","Успех","Предупреждение","Опасность","Нейтральный"), `calloutIcon` ("Icon…"/"Значок…"), `removeIcon` ("Remove icon"/"Убрать значок"), `toggleExpand`/`toggleCollapse` ("Expand"/"Collapse", "Развернуть"/"Свернуть"), slash hints, `richText.calloutTone.*` from Task 3.

- [ ] Step 1: failing tests for each behaviour incl. Review Focus 1 (wrap + undo restores; unwrap + undo) and 4 (paste a callout into an editor with callouts disabled keeps the text).
- [ ] Step 2–4: RED, implement, GREEN.
- [ ] Step 5: commit `feat(RichTextEditor): callout and toggle editing (DS-100/102)`.

### Task 6: Block controls and drag into/out of containers

**Files:** `RichTextBlockControls.tsx`, `blockDrop.ts`, `blockReflow.ts`, `RichTextEditor.tsx` (onBlockReorder wiring); tests alongside.

**Interfaces:** gutter appears for blocks inside containers (aligned to the child) and for the container itself (hover on the wrapper's edge/head); dragging a container moves its subtree; the drop gap is computed among siblings at the pointer's nesting level — `gapTarget(y, x) → { index, parentId }` — so dropping between two children of a callout re-parents into it, and dropping beside the callout's outer edge re-parents out. `onBlockReorder(fromId, toIndex, parentId)` → `moveBlockUnitToIndex(..., parentId)`; Mod+Shift+↑/↓ moves within siblings and steps out of / into adjacent containers at the edges (my call: at the first child, ↑ moves it out above the container; a block directly below a container moving ↑ enters as its last child).

- [ ] Step 1: failing tests — drag child out; drag top-level block into callout; drag a container (subtree follows); keyboard move in/out; undo restores (Review Focus 1); a table-in-table rule hook is a no-op for now.
- [ ] Step 2–4: RED, implement, GREEN.
- [ ] Step 5: commit `feat(RichTextEditor): move blocks into and out of containers (DS-100/102)`.

### Task 7: Docs, playground, gates

**Files:** `docs/components/RichTextEditor.md`, `docs/components/RichText.md` (blocks, `blocks` prop, keyboard rules, Stored format: `parent`, order invariant, tolerant-view rules, `callout`/`toggle` attributes, "never sync toggle open state", "enable each type only after your sync schema handles it"), `AI-PRIMER.md` if summaries change, `packages/playground/src/pages/components/RichTextEditorDemo.tsx` (Wiki page example gains `blocks={{ callout: true, toggle: true }}` and seed content with an FAQ toggle containing a list and a warning callout containing a checklist), `RichTextDemo.tsx` (read-only callouts of every tone + toggles).

- [ ] Step 1: write docs; `npm run build:docs`, `npm run build:manifest` if needed.
- [ ] Step 2: gates from repo root: `make test`, `make build-lib`, `make lint`, `npm run format:check`; package: `npm run size` (raise only `rte`/`all` to measured + ~1% if needed; report numbers). All exit 0.
- [ ] Step 3: commit `docs(RichTextEditor): callout, toggle, container model, stored format (DS-100/102)`.
