# ToolWindows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `ToolWindows`, a JetBrains New-UI-style tool window frame (strips, four panel areas, resizable splitters, narrow overlay sheet) in `@eocrm/design-system` (DS-117).

**Architecture:** A pure layout engine (`layout.ts`, Node-tested) owns size clamping, limits and narrow-mode visibility. An internal `Splitter` renders `role="separator"` with pointer + keyboard resizing. `ToolWindows.tsx` is the forwardRef frame: CSS grid, two `ToolStrip` toolbars, `ToolPanel` sections that mount lazily and stay mounted, controlled/uncontrolled `open` and `sizes` via `useControllableState`, container-width narrow mode as in `Split`.

**Tech Stack:** React 19 + TypeScript, SCSS modules + tokens, Vitest (`unit` Node / `dom` jsdom), Playwright focus-geometry sweep.

**Spec:** `docs/superpowers/specs/2026-12-04-toolwindows-design.md` (read it; it is the authority).

## Global Constraints

- Hard rules in `packages/design-system/CLAUDE.md` (tests, demo, exports, JSDoc, tokens only, no layout props except the documented frame exception like `Split`/`AppLayout`, forwardRef + spread, i18n en + ru) and the root `CLAUDE.md` Core invariant (demo wiring in `App.tsx`, `navItems.ts`, `ComponentsIndex.tsx`, `overviewSchematics.tsx`, `registry.ts` `ComponentName`; `docs/components/ToolWindows.md` + AI-PRIMER line; CLUSTERS `ToolWindows: 'Layout'` in both `src/_meta/manifest.ts` and `scripts/generate-manifest.mjs`, then `npm run build:manifest`).
- No new dependencies. No public `Splitter` export.
- Areas: `'start' | 'end' | 'bottomStart' | 'bottomEnd'`. Default sizes: start 280, end 280, bottom 240 (px), bottomSplit 0.5.
- Limits: side min 160px, bottom min 120px; main keeps 240px wide / 160px tall unless over-constrained, then main yields; max = `max(min, available − mainMin)`; bottomSplit within 0.2–0.8.
- Keys on splitters: Arrow ±16px, Shift+Arrow ±64px, split ±5% (Shift ±20%); Home = min, End = max. Arrow direction follows the visual axis and is mirrored in RTL for width splitters on the end side so "toward main" is consistent — see Task 2.
- Strip width `--space-10`. Narrow breakpoint scale from `src/components/_internal/collapse.ts` (`COLLAPSE_BREAKPOINT_PX`, inclusive).
- i18n keys (namespace `toolWindows`): `startStrip` ("Start tool windows" / ru "Панели инструментов слева"… builder picks wording, distinct per side), `endStrip`, `hide` ("Hide"/"Скрыть"), `resize` ("Resize"/"Изменить размер"), `resizeSplit` (bottom split separator name).
- Commit messages: plain, no Co-Authored-By trailer, no "Generated with" footer.

## Review Focus

1. `open` naming an id that is unknown or belongs to another area → treated as null, no crash, no `aria-controls` to a missing id. (Task 3 test `ignores open ids that don't belong to the area`.)
2. Tool removed from `tools` while open → its panel unmounts, focus inside it goes to the strip (or the frame) not `body`. (Task 3 test `removing an open tool drops its panel`.)
3. Escape inside a panel when an inner Select/Menu/Dialog handled it → focus does not jump. (Task 3 test `escape already handled is ignored`.)
4. Frame narrower than all minimums → `aria-valuemin <= aria-valuemax` and no negative sizes. (Task 1 tests.)
5. Crossing the narrow breakpoint with two areas open → `onOpenChange` not called; widening restores both. (Task 5 test.)

---

### Task 1: Layout engine

**Files:**

- Create: `packages/design-system/src/components/ToolWindows/layout.ts`
- Test: `packages/design-system/src/components/ToolWindows/layout.test.ts`

**Interfaces — Produces:**

```ts
export type ToolWindowArea = 'start' | 'end' | 'bottomStart' | 'bottomEnd';
export interface ToolWindowSizes {
  start: number;
  end: number;
  bottom: number;
  bottomSplit: number;
}
export type ToolWindowsOpen = Record<ToolWindowArea, string | null>;
export const DEFAULT_SIZES: ToolWindowSizes; // 280, 280, 240, 0.5
export const LIMITS: {
  sideMin: 160;
  bottomMin: 120;
  mainMinW: 240;
  mainMinH: 160;
  splitMin: 0.2;
  splitMax: 0.8;
};
export function areaOf(tool: { side: 'start' | 'end'; group?: 'top' | 'bottom' }): ToolWindowArea;
export function normalizeOpen(
  open: Partial<ToolWindowsOpen>,
  tools: readonly { id: string; side: 'start' | 'end'; group?: 'top' | 'bottom' }[],
): ToolWindowsOpen; // invalid ids → null
export interface Range {
  min: number;
  max: number;
}
export function sizeRanges(
  frame: { width: number; height: number; stripW: number },
  open: ToolWindowsOpen,
  sizes: ToolWindowSizes,
): { start: Range; end: Range; bottom: Range; bottomSplit: Range };
export function clampSizes(
  sizes: ToolWindowSizes,
  ranges: ReturnType<typeof sizeRanges>,
): ToolWindowSizes;
export function narrowVisible(open: ToolWindowsOpen, lastOpened: readonly string[]): string | null; // most recent id in lastOpened that is open
```

- [ ] **Step 1: Write failing tests** (`layout.test.ts`, Node):
  - `areaOf` maps start/top→start, start/bottom→bottomStart, end/top→end, end/bottom→bottomEnd; group defaults to top.
  - `normalizeOpen` fills missing keys with null and nulls an id that is unknown or whose tool maps to a different area.
  - `sizeRanges` for a 1200×800 frame (stripW 40) with start+end open: start.max = 1200 − 80 − 280(end) − 240 = 600, start.min = 160.
  - Over-constrained: 500×300 frame, start+end open → every `min <= max`, side max === 160.
  - bottom: 800 tall frame, bottom open → bottom.max = 800 − 160 = 640; bottomSplit range is {0.2, 0.8}.
  - `clampSizes` pulls 9999 down to max and 10 up to min; leaves in-range values alone.
  - `narrowVisible` returns the last entry of `lastOpened` that is currently open, else any open id in area order start, end, bottomStart, bottomEnd, else null.
- [ ] **Step 2:** `npx vitest run src/components/ToolWindows/layout.test.ts` (from `packages/design-system`) → FAIL (module missing).
- [ ] **Step 3:** Implement. Side max subtracts both strips, the other side's _current_ size when open, and `mainMinW`, then `max(min, …)`.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Commit `feat(ToolWindows): layout engine (DS-117)`.

### Task 2: Internal Splitter

**Files:**

- Create: `packages/design-system/src/components/ToolWindows/Splitter.tsx`, `Splitter.module.scss`
- Test: `packages/design-system/src/components/ToolWindows/Splitter.test.tsx`

**Interfaces — Produces:**

```ts
interface SplitterProps {
  orientation: 'vertical' | 'horizontal'; // vertical = between columns (resizes width)
  value: number;
  min: number;
  max: number;
  step: number;
  bigStep: number;
  /** +1 when moving the pointer/arrow toward increasing screen x (or y) grows the value, −1 when it shrinks it. */
  direction: 1 | -1;
  /** px per unit for pointer drags (1 for px values; the container size for fraction values). */
  pxPerUnit: number;
  label: string;
  controls?: string;
  valueText?: string; // e.g. "45%" for the split
  onChange: (value: number) => void; // every step / drag move, already clamped
  onCommit: (value: number) => void; // keyboard step and pointerup
}
export function Splitter(props: SplitterProps): JSX.Element;
```

`aria-valuenow` is the rounded value; `aria-orientation` is the separator's own orientation (`vertical` for a column splitter). Keyboard uses the arrows on the splitter's axis only (Left/Right for vertical, Up/Down for horizontal), applying `direction`; in RTL (`getComputedStyle(el).direction === 'rtl'`) Left/Right and pointer x are inverted. Pointer: `setPointerCapture`, delta from pointerdown origin, `onChange` on move, `onCommit` on up/cancel. Visible 1px line from `--tool-windows-splitter-*` tokens, wider hit area via padding (no positioned pseudo-element beyond the touch mixin rules).

- [ ] **Step 1: Failing tests** (jsdom): role/aria values; ArrowRight with direction 1 → onChange(value+step) and onCommit; Shift → bigStep; Home → min, End → max; clamps at bounds (no call when already at max and ArrowRight); horizontal ignores Left/Right; RTL inverts (stub `getComputedStyle`); pointer drag 30px with pxPerUnit 1 → onChange(value+30·direction) then onCommit on pointerup.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(ToolWindows): internal splitter (DS-117)`.

### Task 3: ToolWindows frame — strips, panels, open state, focus

**Files:**

- Create: `ToolWindows.tsx`, `ToolStrip.tsx`, `ToolPanel.tsx`, `ToolWindows.module.scss`, `ToolWindows.tokens.scss`, `index.ts` in `packages/design-system/src/components/ToolWindows/`
- Modify: `src/i18n/messages.ts`, `src/i18n/en.ts`, `src/i18n/ru.ts` (namespace `toolWindows`)
- Test: `ToolWindows.test.tsx`

**Interfaces — Consumes:** Task 1 (`areaOf`, `normalizeOpen`, types). **Produces** (public, exported from `index.ts`): `ToolWindows`, `ToolWindowsProps`, `ToolWindow`, `ToolWindowArea`, `ToolWindowsOpen`, `ToolWindowSizes` with the exact shapes in the spec's API section.

- Grid: columns `[strip] [start panel] [main] [end panel] [strip]`, rows `[top] [bottom]`; bottom spans the panel and main columns; splitter cells added in Task 4. A side with no tools renders no strip. Main cell `min-width: 0; min-height: 0`; the main element is never re-parented (same React position in every state).
- Strip: `role="toolbar"`, `aria-orientation="vertical"`, `aria-label` from i18n per side; groups rendered only when non-empty, divider only when both. Roving tabindex across both groups: Up/Down, Home/End; Enter/Space are native button activation. Button: `<button type="button" aria-expanded aria-controls={mounted ? panelId : undefined}>` with `aria-hidden` icon and the label in a `writing-mode: vertical-rl` span; selected state style when open.
- Panel: `<section aria-labelledby={titleId}>` with header (title text, `actions`, `<Button iconOnly variant="ghost" aria-label={t('toolWindows.hide')}>`), body scrolls. Mounts on first open, then `hidden` when closed.
- Focus: strip toggle that opens → after commit focus first focusable in body (use `FOCUSABLE_SELECTOR` from `_internal/overlay/useFocusTrap`) else the section (`tabIndex=-1`). Escape keydown on the section, skipped when `event.defaultPrevented` or when `overlayStack` has an open overlay above (check `_internal/overlay/useOverlayStack` for the existing guard used by other components) → focus the tool's strip button, panel stays open. Hide → close + focus strip button. Prop-driven `open` changes never move focus (track a "pending focus" ref set only by internal handlers).
- State: `useControllableState` per key of `open` (spec: each key independently controlled); `onOpenChange` receives the full normalized record.

- [ ] **Step 1: Failing tests** (jsdom), at least: renders strips with toolbar names and only non-empty groups; clicking a tool opens its panel (`aria-expanded=true`, `aria-controls` → section labelled by the tool's label) and calls `onOpenChange` with the full record; opening another tool of the same area replaces it; tools of different areas open together; clicking the open tool closes it and keeps focus on the button; Up/Down/Home/End roving, one `tabIndex=0` per strip; opening moves focus to the first focusable in the panel, or to the section; Escape in panel → strip button focused, panel still open; `escape already handled is ignored` (a child calling `preventDefault` on Escape); Hide closes and focuses the button; closed panel content stays mounted (an input keeps its value after close/reopen); content never mounted before first open; controlled `open` change from props does not move focus; `ignores open ids that don't belong to the area`; `removing an open tool drops its panel`; ref forwarded to root; className merged; native props spread.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS (`npx vitest run src/components/ToolWindows`).
- [ ] **Step 5:** `npm run lint:css` from repo root passes. Commit `feat(ToolWindows): strips, panels, open state and focus (DS-117)`.

### Task 4: Resizing

**Files:** Modify `ToolWindows.tsx`, `ToolWindows.module.scss`; test `ToolWindows.resize.test.tsx`.

**Interfaces — Consumes:** Task 1 `sizeRanges`/`clampSizes`/`DEFAULT_SIZES`, Task 2 `Splitter`.

- Splitters: between start panel and main (`direction` +1 in LTR), between main and end panel (−1), between top row and bottom area (horizontal, −1: dragging up grows the bottom), between bottomStart and bottomEnd when both are open (vertical, value = bottomSplit fraction, `pxPerUnit` = bottom area width, `valueText` = percentage). Labels `${t('toolWindows.resize')} ${tool.label}` (split: `t('toolWindows.resizeSplit')`). Only rendered for open areas, never in narrow mode.
- Sizes: per-key controllable (`sizes`/`defaultSizes`), measured frame via `useSize` (`_internal/useSize.ts`) feeding `sizeRanges`; render with clamped sizes (CSS custom properties on the root, e.g. `--tw-start`), don't echo clamping back through `onSizeChange`. `onSizeChange(fullSizes)` on every Splitter `onCommit`; `onChange` updates internal/visual state during drag (controlled consumers see live values only through commit — document it).
- [ ] **Step 1: Failing tests:** keyboard on start splitter grows width by 16 and calls `onSizeChange` with `{start: 296, end: 280, bottom: 240, bottomSplit: 0.5}`; controlled `sizes={{start: 9999}}` renders the clamped max as `aria-valuenow`; split splitter appears only with both bottom areas open; no splitters for closed areas.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(ToolWindows): resizable panels (DS-117)`.

### Task 5: Narrow mode (overlay sheet)

**Files:** Modify `ToolWindows.tsx`, `ToolWindows.module.scss`; test `ToolWindows.narrow.test.tsx`.

- `collapseBelow?: 'sm' | 'md' | 'lg'`; measure the frame's content width exactly like `Split` (`useLayoutEffect` + `ResizeObserver`, inclusive `<=` `COLLAPSE_BREAKPOINT_PX`); root `data-collapsed="true"|"false"` when the prop is set.
- While narrow: show only `narrowVisible(open, lastOpened)` (track `lastOpened` ids in a ref, updated on internal opens and on prop changes in order received); the panel element is restyled as an overlay sheet from its edge (side areas from their side, bottom areas from the bottom) with token shadow and a max share token; no splitters; main stays interactive.
- Opening a tool while narrow → that tool's area set, every other area null, one `onOpenChange`. Crossing the breakpoint → no `onOpenChange`.
- Close on pointerdown outside the visible sheet and its strip button (document listener while narrow and open); Escape/outside close returns focus to the strip button only if focus was inside the sheet.
- [ ] **Step 1: Failing tests** (stub ResizeObserver/size like `Split.test.tsx` does): crossing to narrow with start+bottomStart open calls no `onOpenChange` and shows only the most recently opened; widening shows both; opening a tool while narrow closes the others with one `onOpenChange`; outside pointerdown closes; pointerdown on main inside the sheet doesn't; no `role="separator"` while narrow; Escape closes in narrow mode (sheet) — spec: Escape returns focus and in narrow mode closes the sheet.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(ToolWindows): narrow overlay sheet (DS-117)`.

> Note for the implementer: the spec says Escape in wide mode keeps the panel open; in narrow mode Escape closes the sheet (it covers main). Both return focus to the strip button.

### Task 6: Ship surface — exports, docs, demo, manifest

**Files:**

- Modify: `packages/design-system/src/index.ts`, `src/_meta/manifest.ts`, `scripts/generate-manifest.mjs` (CLUSTERS `ToolWindows: 'Layout'`), `AI-PRIMER.md`, `size-budgets.json` (only if `npm run size` fails after a fresh build)
- Create: `packages/design-system/docs/components/ToolWindows.md` (H1 ``# `ToolWindows` — JetBrains-style tool window frame``; TL;DR snippet using VP-like tools Каталог/Свойства/Список; when NOT to use: app navigation → `Rail`, master–detail → `Split` + `Tabs`, modal side content → `Drawer`; documented layout exception; controlled sizes persistence example), then `npm run build:docs`
- Create: `packages/playground/src/pages/components/ToolWindowsDemo.tsx` (stories: one side with 2 tools; both groups/bottom area; resizing with persisted sizes shown; `collapseBelow` narrow; RTL; dark theme toggle as other demos do) and wire `App.tsx`, `src/layout/AppShell/navItems.ts`, `ComponentsIndex.tsx`, `overviewSchematics.tsx`, `src/pages/mockups/registry.ts` `ComponentName`.
- Check the Playwright focus-geometry sweep config (`playwright.config.*` at repo root, `npm run test:focus-geometry`): if it enumerates demo routes, add the ToolWindows demo and make sure strip buttons, Hide and splitters pass.
- [ ] **Step 1:** `publicApi.test.ts` and manifest drift tests fail until exports/manifest are added — add them, `npm run build:manifest`, `npm run build:docs`.
- [ ] **Step 2:** From repo root: `make test && make build-lib && make lint && npm run format:check` all exit 0; `npm run test:focus-geometry` passes if the demo is in the sweep.
- [ ] **Step 3:** Commit `feat(ToolWindows): docs, demo, exports, manifest (DS-117)`.
