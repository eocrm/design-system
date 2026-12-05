# CLAUDE.md — `@eocrm/design-system`

The library that ships to the CRM. Ships compiled ESM (`dist/`: JS, `.d.ts`, CSS) built by `npm run build`; `prepack` runs it. The playground resolves `src/` through the `@eocrm/source` export condition.

`package.json` `files` field whitelists what gets published: `dist`, `AI-PRIMER.md`, `docs`. `README.md` is auto-included by npm. Anything outside that won't reach the consumer.

## Hard rules

### 1. Every component has unit tests

A new `<Name>.tsx` requires `<Name>.test.tsx` next to it. Minimum coverage:

- Renders without crashing with default props
- All `variant` / `size` / `tone` etc. options render the right classes
- Controlled props (e.g. `value` + `onChange`) round-trip correctly
- `ref` is forwarded to the right DOM node
- `className` from props is merged, not replaced
- Disabled / readonly / invalid states render as expected
- A11y attributes (`aria-*`, `role`) where the component sets them

**Vitest is configured with `globals: true`.** Tests do NOT import `describe`, `it`, `expect`, or `vi` — they're global. React Testing Library auto-cleans the DOM between tests.

Imports tests DO need:

- `render`, `screen` from `@testing-library/react`
- `userEvent` (default) from `@testing-library/user-event`
- The component under test

Run with `make test` (single run) or `make test-watch`. Tests run as part of the publish workflow before npm publish — a failing test blocks the release.

`make test` runs `npm test`, which covers **every workspace** — design-system's
vitest suite AND design-tokens' `node --test`. Read its EXIT CODE, not a
filtered pipeline: `make test | grep …` reports grep's status, so a red
design-tokens run looks green while the CI gate fails on it. The same mistake
in `;`-chained gate commands has now shipped twice on this repo.

#### Test placement (#614)

- **Cheapest environment wins.** Pure logic and static source analysis go in `*.test.ts` and run in Node (Vitest project `unit`). DOM/component semantics go in `*.test.tsx` (project `dom`, jsdom). A `.test.ts` that genuinely needs DOM globals opts in with a first-line `// @vitest-environment jsdom`. Playwright only for real layout, geometry or focus that jsdom cannot prove.
- **One invariant, one owner.** Don't re-prove a pure engine's behaviour through a rendered component; test the engine in Node and the wiring in jsdom.
- **No raw source hashes or formatting snapshots** for public API — `src/publicApi.test.ts` checks exported names (values and types) against their source modules.
- **No exact counts on extensible collections** (components, tokens, palette colours, variants, registries, inventories). Assert membership, uniqueness or parity with the source of truth instead; keep an exact number only when the number itself is the documented contract (a protocol tuple, a fixture's own size, a cap) and say so in a comment. A `> N` "found something to check" floor is fine — it only fires when a scan shrinks — but prefer naming files or tokens that must be found.
- **No redundant smoke tests.** A "renders without crashing / renders its children / renders a <tag>" test earns its place only if nothing stronger in the same file already renders that path. Fold the check into the stronger test instead of adding a parallel one. Hard rule 1's "Renders without crashing with default props" minimum is met by any test that renders with default props and asserts something.
- **CI is path-selected** (`scripts/ci-changes.sh`, `.github/workflows/quality.yml`). A new expensive stage gets a `changes` flag and joins the `check` aggregator's `needs`.

### 2. Every component has a playground demo

When adding `src/components/<Name>/`, the same change must add `packages/playground/src/pages/components/<Name>Demo.tsx` and wire it into the playground's nav (see `packages/playground/CLAUDE.md` Hard rule 4 for the four files). Components without demos are invisible to the team and accumulate inconsistency.

### 3. No raw values in `.module.scss`

Colors, spacing, radii, shadows, font sizes — all via `var(--...)`. If you need a shared value that is not a token, add it to `packages/design-tokens/src/tokens.json`, regenerate, and run `npm run tokens:check`. Never edit `src/styles/tokens.scss` or generated token files directly. Stylelint blocks `color: #fff` and `background: red`-style raw values.

**Component tokens layer:** Within a component's `.module.scss`, prefer the component's own tokens (`var(--button-bg)`) over primitives (`var(--color-accent)`) directly. The component tokens live in `Component.tokens.scss` and default to the primitive — so the resolved value is identical, but the SCSS reads as "the button's background" instead of "the accent color we happen to use here." See `docs/superpowers/specs/2026-05-27-component-tokens-design.md` and `docs/theming.md`. Not enforced by stylelint (yet); convention-only in v1.

### 3a. Focus styling — `:focus-visible`, not `:focus`

For buttons, menu items, tabs, and other **non-input focusable elements**, style focus with `:focus-visible`, not `:focus`. The difference matters for mouse interaction:

- `:focus` matches whenever the element has focus — including after a mouse click. The element stays styled until something else takes focus. Clicking a DropdownMenu.Item or a Button leaves it visually highlighted even after the cursor moves away.
- `:focus-visible` matches only when focus arrived via the keyboard (Tab, Arrow keys, programmatic focus following a keydown). Mouse-click focus doesn't trigger it. This matches the actual UX intent — "highlight this so the user can see where they are on the keyboard."

Wrong:

```scss
.item:hover,
.item:focus {
  /* stays red after mouse click */
  background: var(--color-bg-danger-subtle);
}
```

Right:

```scss
.item:hover,
.item:focus-visible {
  background: var(--color-bg-danger-subtle);
}
```

**Exception — text inputs and textareas.** A text input always needs a visible focus ring when typed into, regardless of how focus arrived. Modern browsers treat typing as keyboard interaction, so `:focus-visible` works fine here too — the library's `<Input>` uses `:focus-visible` for consistency. `:focus` is also acceptable for text inputs. Either is fine; pick one and stay consistent in a given file.

### 4. A component never places itself in its parent

Where a component sits, how far it is from its siblings and how much of the row it takes is the _parent's_ job: `Stack` / `Cluster` / `Grid` / `Split`, or the parent's own `.module.scss` via `className`. So on a component's **root** element, forbidden:

- `margin` (any side). Resetting a UA default to `margin: 0` on a `<ul>` / `<h2>` / `<p>` / `<fieldset>` root is fine.
- `position` other than `relative`, any inset (`top` / `right` / `bottom` / `left` / `inset-*`), `z-index`
- `flex: 1` / `flex-grow` / `flex-basis`, `align-self` / `justify-self`
- `width` other than `100%` / `auto`, unless it is the component's own intrinsic or computed size (a `Dot`, a `TimeField`, a popover panel), never a size chosen to fit one layout. Use a token: the raw px widths on ColorPicker's panel (240px), the Toast stack (360px) and Tooltip's `max-width` (240px) are known Hard rule 3 debt, not precedent.
- `grid-column` / `grid-row` / `grid-area`

`height: 100%` on the root is allowed when the component's purpose is to fill its container (a layout frame, a chart or other visualisation that sizes to its box); it then needs a parent with a height.

**Enforcement.** stylelint enforces part of this in every `src/components/**/*.module.scss`: `property-disallowed-list` blocks `margin*`, `flex-grow`, `flex-basis`, `align-self`, `justify-self`, `grid-column` and `grid-row` (parts included), and `declaration-property-value-disallowed-list` blocks `position: fixed`. Every allowed use below, a root `margin: 0` UA reset included, therefore needs a `stylelint-disable` comment with a reason: an inline `// stylelint-disable-next-line <rule> -- <reason>` (see `Sortable.module.scss` `.list`) or, for several lines, a scoped `/* stylelint-disable <rule> -- <reason> */ … /* stylelint-enable <rule> */` block (as Modal and Drawer do). The rest (non-fixed `position`, insets, `z-index`, `width`, the `flex` shorthand, `grid-area`) is enforced in review.

**Internal parts may use all of these.** Anything inside the root (child elements, pseudo-elements) may be positioned, inset, z-indexed, margined or grid-placed when the component's own design needs it: absolutely positioned parts on a `position: relative` root (Slider fill/thumb, Tooltip arrow, Rail badge dot), sticky parts in the component's own scroll box (Table header), compound children placed in the component's own grid (PageHeader areas), negative margins that join or overlap siblings (ButtonGroup, AvatarGroup), the visually-hidden input's `margin: -1px`. Conditions:

- Comment each one in place with why.
- Keep `z-index` local: a small integer that orders parts within the component. When a part can overlap something outside the root, give the root `isolation: isolate` so the value can't compete with page content (ToolWindows, AppLayout).

**Layout primitives arranging their own children** (`Stack`, `Cluster`, `Grid`, `Split`, `Page`, `Indent`) are doing internal layout, not placing themselves: no exception needed.

**Components that may place their own root.** Only these, and each one's stylesheet comments its root placement in place:

- `Sticky`: `position: sticky`, `top`, `align-self: start` (a stretched grid/flex item has nowhere to stick), layer `--sticky-layer-z`.
- `TopBar`: `position: sticky; top: 0` on the global tier `--topbar-z-index`, plus its own height.
- `Divider` (vertical): `align-self: stretch`, so it spans its row.
- `Constrain`: width / height / flex on its own box; it is the sizing wrapper.
- Compound items in their parent compound's grid: `Grid.Item`, `Sortable` items, `DashboardCanvas` items set `grid-column` / `grid-row`.
- Layout frames that fill their parent or the viewport: `AppLayout` and `Screen` (`min-height: 100vh`; Screen `fill="block"` fills its container), `Rail` (its own width, `height: 100%`), `ToolWindows` and `FlowCanvas` (`height: 100%`). They set no margin. FlowCanvas's maximized mode (`.rootMaximized`) places itself as a viewport layer (below).
- Viewport layers: fixed to the viewport with insets and a global tier token, never a raw number. Toast's `.stack` (`--z-toast`), ChatLauncher (`--z-chat-launcher`), Lightbox (`--lightbox-z`), Modal's and Drawer's `.overlay` and Drawer's edge-fixed `.content` (`--modal-overlay-z` / `--drawer-overlay-z`), FlowCanvas maximized (`--flow-canvas-maximized-z`). Portaled floating overlays (Popover, Tooltip, DropdownMenu, Select, date pickers) are placed by their positioning library's inline styles and take their z-index from `--z-popover`, `--z-overlay-floating` or their own `--<name>-z` token.

**Tap targets: `@include touch-hit-area`** (`src/styles/mixins.scss`, DS-35). Inside `@media (pointer: coarse)` it sets a zero-specificity `position: relative` on the host (`:where()`, so a consumer `className` position wins) and an absolutely positioned `::before` sized by `--size-touch`, so a small control inside a compact part (a chip's remove button) keeps its compact visual while its tap target reaches 44px. Enlarge a tap target only through the mixin (or `touch-dense-group` for library dense groups); `structure.test.ts` fails on a hand-rolled `--size-touch` pseudo-element.

### 5. Export discipline

Every public component is re-exported from `src/index.ts` with both its component and its types:

```ts
export { Button } from './components/Button';
export type { ButtonProps, ButtonVariant, ButtonSize } from './components/Button';
```

Forgetting this = the CRM cannot import it. Tests will pass; consumer imports will fail at install/typecheck time.

### 6. forwardRef + spread HTML attrs

Every component must:

- Use `forwardRef` so consumers can attach refs
- Accept the relevant `HTMLAttributes<...>` interface and spread `{...props}`
- Default `type="button"` for `<button>` so consumers don't accidentally submit forms

### 7. Every exported prop, variant type, and component has JSDoc

This library's main consumer is AI coding agents building the EOCRM. They read `docs/components/<Name>.md` and TypeScript types. Per-prop JSDoc feeds that file's generated props table (`npm run build:docs`), so every exported member must carry JSDoc:

- **Component function** — one-line summary + `@see docs/components/<Name>.md`; examples and anti-patterns live in that file.
- **Each prop in `*Props`** — what it does, when to use each option, default value. For variants like `tone`/`variant`/`size`/`gap`, list every option with one-line guidance.
- **Each exported union type** (`ButtonVariant`, `BadgeTone`, etc.) — short summary; details live on the prop that uses it.

Skipping JSDoc means the agent has to guess from the literal string union. They guess wrong about half the time. Don't make them guess.

**Spread order — pick deliberately:**

```tsx
// Pattern A — props last (consumer wins):
<button ref={ref} type="button" className={...} {...props} />

// Pattern B — props first (component wins):
<span {...props} ref={ref} role="img" aria-label={name} />
```

- Use **A (props last)** for components where the consumer should be able to override anything: Button, Card, Stack, Cluster, Badge.
- Use **B (props first)** for components whose semantic ARIA contract MUST be preserved no matter what the consumer passes: Avatar (role/aria-label), Tabs (role/aria-orientation/onKeyDown), Input (className composition).
- Whatever you pick, write a brief comment in the JSX (`// {...props} first so X wins`) so the next reader understands the choice.

### 8. Pre-push review-fix cycle (library changes only)

Before completing a pull request that touches `packages/design-system/**`, you MUST run the review-fix loop — invoke the **`pre-push-review`** skill (variant A) and follow it exactly. Run baseline gates, open the PR as a draft, then autonomously review, fix, verify, commit, and push until a clean review round (per the tier below) allows the PR to be marked ready. This is not optional, including for one-line SCSS tweaks. The library is consumed by AI agents who pattern-match against whatever we ship — a missing JSDoc, broken ARIA, or token slip propagates to every page they generate.

**When this rule applies**: any change inside `packages/design-system/` — component code, tests, tokens, SCSS, `package.json`, `AI-PRIMER.md`, `docs/`, `README.md`, or this `CLAUDE.md`.

**When this rule does NOT apply**: changes scoped to `packages/playground/**`, root `README.md`, root `CLAUDE.md`, GitHub workflows, the Makefile, or other non-library files. Push those normally.

The skill holds the gates, the reviewer brief, the exit criteria, and the trivial-change escape hatch. Review effort is tiered: **Light** changes (docs, copy or JSDoc wording that does not change meaning; never prop-doc or `docs/components/**` semantics, documented a11y/token/API guidance, component behaviour, tokens or public API) get one fresh reviewer on Sonnet; **Standard** changes (everything else) get at least two fresh reviewers per round inheriting the session model. Fable only with dpws's explicit direction or approval. The skill defines the tiers and report-length caps. The first round reviews the complete branch diff. Later rounds review only commits since the previously reviewed head, together with the findings those commits are meant to fix.

### 9. Every user-facing string goes through i18n

Library components must NEVER inline an English string for any user-visible surface. This includes:

- `aria-label="…"` on interactive elements
- `placeholder="…"` on inputs and selects
- Visible `>Text<` inside JSX (button labels, empty-state copy, headings)
- Default messages for "loading" / "empty" / "no matches" states

Each becomes a key in `src/i18n/messages.ts` with values in both `src/i18n/en.ts` AND `src/i18n/ru.ts`, consumed via `useTranslation()`.

**Documented exception:** `Button` takes its `loading` announcement as a caller-translated `loadingLabel` prop, because importing `useTranslation` would pull the whole catalogue into every Button-only bundle.

```tsx
// ❌ Wrong
<Button aria-label="Close dialog" onClick={onClose}>
  ×
</Button>;

// ✅ Right
const t = useTranslation();
<Button aria-label={t('modal.close')} onClick={onClose}>
  ×
</Button>;
```

Dynamic per-render strings that mix translation + data are fine to interpolate at the call site:

```tsx
// ✅ OK — the dynamic name comes from props, not i18n.
<Button aria-label={`${t('tenant.actionsFor')} ${tenant.name}`}>⋯</Button>
```

But if the WHOLE string is a fixed English phrase, it goes through `t()`.

The `labels?: Foo` / `cancelLabel?: string` per-component prop pattern is DELETED. The provider is the single override surface — don't reintroduce per-component label props on new components. If a new component needs translation, add to `Messages` instead.

See `docs/i18n.md` for the consumer-facing API and how to add a new string.

### 10. Transient state must reach assistive tech — and the mechanism is not a coin flip

A component with a transient or async state (`loading`, `busy`, `pending`, an async failure) must expose it to screen readers, **or document why it doesn't**. The mechanism depends on one question: is it a property the user arrives at (fold into the accessible name), or a change while their attention is elsewhere (component-owned live region)?

`aria-busy` is never sufficient on its own. Render the live region unconditionally.

Before building or changing transient state UI, read `.claude/skills/transient-state-a11y/SKILL.md`.

## What does NOT belong here

- Pages, layouts (`AppShell`, etc.), mock data — playground only
- App-specific business logic — CRM code
- `react-router`, `prismjs`, `@types/prismjs` — playground-only deps. **Never import them from a library file**, even casually. They're not in this package's `dependencies` and will fail in the consumer. (`prism-react-renderer` is the exception (e), used only by CodeBlock's tokenizer.)

## Shipping compiled output

The package ships `dist/` (`types: ./dist/index.d.ts`). Consumers type-check the emitted `.d.ts`, so `@types/*` belong in `dependencies` only when an emitted `.d.ts` references them (otherwise consumer `tsc` fails with TS7016); today none do (`@types/d3-*` are `devDependencies`). Check with `grep -r "d3-" dist --include='*.d.ts'` after a build whenever a public type starts exposing a third-party type.

## Changing shared tokens

Tokens are CSS custom properties (NOT SCSS variables), so they're theme-able at runtime. Naming: `--<category>-<name>(-<modifier>)`. Examples: `--color-accent-hover`, `--space-3`, `--radius-md`, `--shadow-lg`.

Add shared tokens to `packages/design-tokens/src/tokens.json`, including their
web and/or Compose outputs. Then run `npm run tokens:generate` and
`npm run tokens:check`, and commit the generated outputs. Do not edit
`src/styles/tokens.scss`, `packages/design-tokens/generated/**`, or generated
Kotlin files directly.

## File layout for a new component

```
src/components/<Name>/
  <Name>.tsx              ← forwardRef + spread HTMLAttributes + full JSDoc (rule 7)
  <Name>.module.scss      ← tokens only, no layout
  <Name>.test.tsx         ← unit tests (rule 1)
  index.ts                ← export { Name } + export type { NameProps, ... }
```

Then:

- Update `src/index.ts` (rule 5)
- Add the playground demo (rule 2)
- Add `docs/components/<Name>.md` (TL;DR, canonical snippet, "when NOT to use" / anti-patterns) and its index line in `AI-PRIMER.md`; component JSDoc is a one-line summary + `@see docs/components/<Name>.md`; run `npm run build:docs` (the H1 must be `# \`<Name>\` — <summary>`; the summary feeds `docs/components/index.json`)

## Dependency policy & component gaps

The CRM should NOT roll its own version of a design-system component. If something is missing, use a placeholder + token-correct native HTML, or request the component.

**Dependency policy:** No UI / component libraries. Five narrow exceptions: (a) `@floating-ui/react-dom` for collision-aware positioning (DropdownMenu and any future popover-shaped component), (b) `@dnd-kit/core` + `@dnd-kit/sortable` + `@dnd-kit/utilities` for drag-and-drop sortable behavior (used by DataTable's column reorder and by Sortable), (c) `qrcode-generator` for QR symbol encoding (used by QrCode), (d) `d3-scale` + `d3-shape` for chart math (used by Chart), and (e) `prism-react-renderer` for syntax tokenizing (used by CodeBlock; tokenizer only — it returns token arrays, while markup, colours, ARIA and copy are ours). The last three are _algorithm_ dependencies, not UI ones: qrcode-generator returns a boolean module matrix and nothing else; d3-scale/d3-shape only compute scales, stacking and path strings — the SVG, the tokens, the ARIA and the interaction are all ours. Hand-rolling QR encoding would mean owning ~500 lines of Galois-field arithmetic, Reed–Solomon block interleaving and mask-penalty scoring, whose failure mode is a code that renders correctly and does not scan. Everything else — ARIA, focus, keyboard, dismissal — is hand-rolled per WAI-ARIA APG patterns. When CSS anchor positioning has acceptable browser support, Floating UI can be removed without changing public APIs.

See `AI-PRIMER.md` for the full component roster.

Genuinely still-missing:

- A standalone `IconButton` is **not** planned — use `<Button iconOnly aria-label="…">` for icon-only buttons, or `<TopBar.IconButton>` inside the top bar. Only extract a dedicated component if a third, distinct context appears.
