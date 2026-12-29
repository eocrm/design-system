# CodeInput Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `CodeInput`, a compact formula field with highlighting, marked errors and autocomplete for a language the consumer supplies.

**Architecture:** An in-flow `aria-hidden` layer holds the coloured text and sets the height; a transparent `<textarea>` fills it absolutely. A pure function cuts the text into segments. The popup list is extracted from LiquidEditor into `_internal/SuggestionMenu`.

**Tech Stack:** React 19, SCSS modules, `@floating-ui/react-dom`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-29-code-input-design.md` — read it first; its API block is the exact public API.

## Global Constraints

- `packages/design-system/CLAUDE.md` Hard rules 1–10 apply: tokens only, no root margin/placement, `forwardRef`, JSDoc on every exported prop and type, all UI strings through i18n (en and ru).
- No new dependency. No measuring of the field's height in JS: no ResizeObserver, no `scrollHeight`.
- Never `eslint-disable` an `eocrm/*` rule.
- LiquidEditor's public API, look and tokens do not change.
- Vitest runs from `packages/design-system`; `lint:css` and `format:check` from the repo root.
- Commit messages: plain, no trailers.

## Review Focus

- Errors one keystroke behind the value (span past the end) — no crash, no text lost from the layer.
- `value` replaced from outside while the list is open — list closes, nothing is inserted at old positions.
- Enter, Tab or an arrow while an input method composes — goes to the input method.
- The parent passes new `tokens`/`errors`/`suggest` identities on every render — no effect loop, list stays open.
- `<Field>` injects `invalid={false}` while `errors` is not empty — the field is still `aria-invalid`.

---

### Task 1: `_internal/SuggestionMenu`

**Files:**

- Create: `packages/design-system/src/components/_internal/SuggestionMenu/{SuggestionMenu.tsx,SuggestionMenu.module.scss,SuggestionMenu.test.tsx,index.ts}`
- Delete: `src/components/LiquidEditor/AutocompleteMenu.tsx`
- Modify: `LiquidEditor.tsx`, `LiquidEditor.module.scss`

**Interfaces — produces:**

```ts
export interface SuggestionMenuItem {
  label: string;
  description?: string;
  group?: string;
  tags?: readonly string[];
}
export interface SuggestionMenuProps {
  items: readonly SuggestionMenuItem[];
  activeIndex: number;
  /** What the list is placed at; `contextElement` keeps it there while an ancestor scrolls. */
  reference: VirtualElement; // from @floating-ui/react-dom
  listboxId: string;
  label: string; // accessible name, translated by the caller
  className?: string; // where a host re-points --suggestion-menu-*
  onSelect: (index: number) => void;
}
export function suggestionOptionId(listboxId: string, index: number): string; // `${listboxId}-opt-${index}`
```

- [ ] **Step 1:** Test in `SuggestionMenu.test.tsx`: portals to `document.body`; a group label shows once per run of equal `group`; the active option alone has `aria-selected="true"`; `mousedown` on an option calls `onSelect(index)` and is default-prevented; `tags` and `description` render. Run it: fails, no module.
- [ ] **Step 2:** Move `AutocompleteMenu`'s body there. Move the `.menu*` rules out of `LiquidEditor.module.scss` with their contrast comments, reading `var(--suggestion-menu-z, var(--z-overlay-floating))`, `-min-width`, `-max-height`, `-shadow`, `-border`, `-active-bg` with the primitives LiquidEditor's tokens point at today as fallbacks. `InsertVariableMenu` still uses `.menuItemMain`/`.menuItemDesc` or whichever classes it imports: keep those in LiquidEditor.
- [ ] **Step 3:** LiquidEditor renders `SuggestionMenu` with `className={styles.menu}`, a rule that only maps `--suggestion-menu-*: var(--liquid-editor-*)`. `tags` = collection tag then type, as before. Its reference is a memoised virtual element from `anchorRect`.
- [ ] **Step 4:** `npx vitest run src/components/LiquidEditor src/components/_internal src/structure.test.ts src/styles` passes with no LiquidEditor test changed. Commit `refactor: share LiquidEditor's suggestion list (DS-130)`.

### Task 2: `CodeInput`

**Files:**

- Create: `packages/design-system/src/components/CodeInput/{CodeInput.tsx,CodeInput.module.scss,CodeInput.tokens.scss,segments.ts,insertText.ts,types.ts,index.ts,segments.test.ts,CodeInput.test.tsx}`
- Create: `packages/design-system/docs/components/CodeInput.md`
- Modify: `src/index.ts`, `src/i18n/{messages,en,ru}.ts` (`codeInput.suggestions`), `src/_meta/manifest.ts` and `scripts/generate-manifest.mjs` (`CodeInput: 'Forms'`), `AI-PRIMER.md`, `docs/components/CodeBlock.md` (the "editable code" pointer), `src/components/_internal/overlay/escapeYield.test.tsx`, `src/styles/contrast.test.ts`, regenerated manifest and docs index

**Interfaces — consumes** Task 1's `SuggestionMenu`, `suggestionOptionId`. **Produces** the spec's API, and:

```ts
// segments.ts — pure
export interface Segment {
  start: number;
  text: string;
  kind?: CodeInputTokenKind;
  error: boolean;
}
export function segmentsOf(
  value: string,
  tokens: readonly CodeInputToken[],
  errors: readonly CodeInputError[],
  cut?: number,
): Segment[];
// insertText.ts — replaces from..to as typing does: undoable, fires `input`
export function insertText(
  field: HTMLTextAreaElement,
  from: number,
  to: number,
  text: string,
): void;
```

- [ ] **Step 1:** `segments.test.ts`. Every case also asserts that the joined `text` equals `value`:
  - `segmentsOf('a+1', [name 0-1, operator 1-2, number 2-3], [])` gives three kinds in order; gaps have no kind; unsorted tokens work; of overlapping tokens the earlier start wins.
  - error `{2,99}` on `'a+1'` marks `'1'`; `{3,3}` marks `'1'`; `{0,0}` marks `'a'`; `{7,9}` marks nothing; `{0,0}` on `''` gives `[]`.
  - an error across two tokens keeps both kinds; `cut: 1` makes a segment start at 1.
- [ ] **Step 2:** Implement `segmentsOf` (sorted boundaries, one pass) and run: passes.
- [ ] **Step 3:** `CodeInput.test.tsx`, with a small stateful host and a `suggest` over `height`, `heightMax`, `if` (`insert: 'if()'`, `caret: 3`):
  - Hard rule 1's minimum (sizes, ref, className on root, disabled, readOnly, invalid); in `<Field label error>` it has the label's name, the error as description and `aria-invalid`; `<Field label>` plus one of `errors` is still `aria-invalid`.
  - `errors` with messages: `toHaveAccessibleDescription` contains them, merged after a consumer's `aria-describedby`; without messages no empty element is referenced.
  - Typing `he` opens the list, `suggest` called with `('he', 2, { explicit: false })`; focus, Backspace and paste do not open it; Ctrl+Space and Alt+ArrowDown open it with `explicit: true`.
  - ArrowDown wraps and moves `aria-activedescendant`; Enter and Tab accept; `if` leaves the caret at 3; `from`/`to` replace the whole word; a click accepts and keeps focus.
  - Escape closes the list and keeps the value; Shift+Tab leaves without accepting; Tab with no list leaves; Tab on the no-op `height` leaves the field; Enter on it only closes.
  - Moving the caret with ArrowLeft, blur, and a new `value` from outside close the list.
  - While composing, Enter does not accept.
  - Enter adds no line; with `multiline` it does. Pasting `'a\n+ b\n'` gives `'a + b'`; with `multiline` it is unchanged.
  - `maxLength={5}`: `heightMax` and `height` are not offered for `he`; no list when nothing is left.
  - `readOnly`: Ctrl+Space opens nothing. A consumer's `onKeyDown` that prevents default wins.
  - `escapeYield.test.tsx`: first Escape closes the list, second the Modal.
- [ ] **Step 4:** Implement.
  - Layer: `div aria-hidden` in flow, `min-height` = Input's height for the size, one line vertically centred through padding; a zero-width space when the value is empty or ends in a line break. Textarea: `position: absolute; inset: 0`, same border width, padding, font, `line-height`, `letter-spacing`, `word-spacing`, `text-align: start`, `white-space: pre-wrap`, `overflow-wrap: anywhere`, `tab-size`, `font-variant-ligatures: none`; `overflow: hidden`, `color: transparent`, `caret-color`, and `::selection` with `--color-fg` text on the accent tint (transparent selected text would vanish).
  - Border, focus ring and states are Input's, on the textarea; background on the root. Component tokens mirror `Input.tokens.scss` including its touch block, plus seven `--code-input-token-*` with CodeBlock's primitives. `unknown`: `--color-danger` and a dotted underline. Error: wavy `--color-danger` underline.
  - List state `{ value, caret, from, to, options, active }`; it counts as open only while `state.value === value`. `segmentsOf` gets `cut = from`; the menu's reference is that segment's element (`contextElement`), its first client rect.
  - Open or update from the `input` event by `nativeEvent.inputType`: `insertText`/`insertCompositionText` open; `delete*` updates an open list; others close. Suppress it for our own insertion.
  - ARIA as LiquidEditor's textarea (`role="combobox"`, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`), only when `suggest` is given; without it a plain textbox. Escape: `overlayStack.consumeEscape(e.nativeEvent)`.
  - `spellCheck={false}`, `autoComplete="off"`, `autoCapitalize="none"`, `autoCorrect="off"` as defaults.
- [ ] **Step 5:** Docs page: TL;DR, a complete snippet with a small tokenizer and `suggest`, "`explicit`", "Errors in a `Field`" (leave `message` out), anti-patterns (Liquid → `LiquidEditor`; read-only → `CodeBlock`; prose → `Textarea`; one of a few values → `Select`). Run `npm run build:docs` and `npm run build:manifest`.
- [ ] **Step 6:** `npm test`, `npm run typecheck`, root `npm run lint:css`, `npm run lint:ts`, `npm run format:check` pass. Commit `feat: CodeInput (DS-130)`.

### Task 3: Demo and browser test

**Files:**

- Create: `packages/playground/src/pages/components/CodeInputDemo.tsx`, `tests/code-input.spec.ts`
- Modify: `packages/playground/src/{App.tsx,layout/AppShell/navItems.ts,pages/components/ComponentsIndex.tsx,pages/components/overviewSchematics.tsx,pages/mockups/registry.ts}`, `src/lib/props.manifest.json` (`npm run build:props`), `packages/design-system/size-budgets.json` only if `npm run size` fails after a build

- [ ] **Step 1:** Demo at `/components/code-input` with a small formula tokenizer, checker and `suggest` in the page: basic; in a `Field` with an error; sizes; `multiline`; `readOnly` and `disabled`; and a dense `Table` in a sideways `ScrollArea` with 50 formula rows.
- [ ] **Step 2:** `tests/code-input.spec.ts` (project `chromium`):
  - alignment: with a long formula, for widths 120–600 px in steps of 20, `textarea.scrollHeight <= clientHeight` and the layer's and textarea's computed font, padding, line height, letter spacing and white space are equal;
  - an empty `md` field is as high as an `md` `Input`;
  - accept a suggestion, Ctrl+Z restores what was typed, Ctrl+Shift+Z brings the suggestion back;
  - the list opened in the scrolling table lies wholly in the viewport and `elementFromPoint` at its centre is inside it;
  - typing 30 characters in one of the 50 fields takes under 3 s in all.
- [ ] **Step 3:** `npx playwright test tests/code-input.spec.ts` passes; the focus-ring sweep passes for the new route. Commit `feat(playground): CodeInput demo and browser test (DS-130)`.
