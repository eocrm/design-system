# ToolWindows — JetBrains-style tool window frame (DS-117)

## Intent

The Virtual Planner (VP) shows side panels (Каталог, Свойства) around its 3D
view. Today each collapses to a hand-styled rail (`SidePanel` in
`apps/planner-ui/src/screens/planner/PlannerScreen.tsx`, ~130 lines of SCSS,
marked `ponytail:`). More panels are planned and the DS has nothing for this:
`Rail` is app navigation, vertical `Tabs` are master–detail, `Split` has no
resizing. dpws wants it to work **like JetBrains IDEs, New UI layout**.

Success: VP deletes `SidePanel` and its CSS and gets resizable, persisted,
keyboard-operable tool windows.

## Goals

- A frame component, **`ToolWindows`**, wrapping a main area (`children`).
  "Tool strip" names the button rail inside it.
- **Strips** on the start and end edges. Each strip has a **top group** and a
  **bottom group** of toggle buttons (icon + label written along the strip,
  `writing-mode: vertical-rl`), separated by a divider.
- **Four panel areas (New UI model):**
  - start strip, top group → `start` side panel (beside main);
  - start strip, bottom group → `bottomStart` area (under main);
  - end strip, top group → `end` side panel;
  - end strip, bottom group → `bottomEnd` area.
- **One open tool per area.** Clicking a closed tool opens it (replacing the
  area's current tool); clicking the open tool, or its panel's Hide button,
  closes it. An open tool's button shows a selected state.
- **Bottom area** spans the full width between the two strips (under the side
  panels and main). With both `bottomStart` and `bottomEnd` open they sit side
  by side with a splitter between them; with one open it takes the full width.
- **Resizing:** a splitter between each side panel and main (width), between
  the top row and the bottom area (height), and between `bottomStart` and
  `bottomEnd` (split). Pointer drag and keyboard. Sizes are controlled or
  uncontrolled with `onSizeChange`, so VP can persist them.
- **Collapsed:** with every tool of a side closed, only the strip remains
  (strip width `--space-10`).
- **Narrow screens:** see below.
- RTL via logical properties; dark theme via tokens.

## Non-goals (v1)

- Dragging a tool to another group/side, floating/undocked/window modes,
  maximise, a top strip, more than one open tool per area.
- Built-in shortcuts (Alt+1 …). Controlled `open` lets the app wire them.
- Persistence itself (the app stores what `onSizeChange`/`onOpenChange` give).
- Migrating VP — a separate change in the VP repo after release.

## Anti-goals

- Main area remounting or reflowing when a tool opens/closes beyond the width
  change (VP's WebGL canvas must survive).
- Strip buttons as links/navigation — this is not `Rail`.
- Making a generic `Splitter` public API now (one consumer; internal module,
  extract when a second appears).

## Approaches considered

- **A. One frame, tools as an array (chosen by dpws).** One component owns
  strips, panels, splitters and the main slot; tools passed as data. Least
  wiring for VP; matches `Tabs`' `items` style; strip order, selected state,
  `aria-controls` and focus stay in sync for free.
- B. Compound children (`<ToolWindows.Tool>`): same behaviour, needs a
  registration context and has ordering edge cases. Rejected.
- C. Public building blocks (`ToolStrip` + `Splitter`), app lays out the grid:
  VP keeps the layout CSS this task exists to delete. Rejected.

## API (decided shape; names final unless the builder finds a clash)

```ts
type ToolWindowArea = 'start' | 'end' | 'bottomStart' | 'bottomEnd';

interface ToolWindow {
  id: string; // unique; used in open state and DOM ids
  label: string; // button label and panel title (caller-translated)
  icon: ReactNode; // decorative; button is named by label
  side: 'start' | 'end';
  group?: 'top' | 'bottom'; // default 'top'; 'bottom' opens in the bottom area
  content: ReactNode; // panel body
  actions?: ReactNode; // extra controls in the panel header, before Hide
}

type ToolWindowsOpen = Record<ToolWindowArea, string | null>;

interface ToolWindowSizes {
  start: number; // px, side panel width
  end: number; // px
  bottom: number; // px, bottom area height
  bottomSplit: number; // 0..1, bottomStart's share when both bottom areas are open
}

interface ToolWindowsProps extends HTMLAttributes<HTMLDivElement> {
  tools: ToolWindow[];
  open?: Partial<ToolWindowsOpen>;
  defaultOpen?: Partial<ToolWindowsOpen>;
  onOpenChange?: (open: ToolWindowsOpen) => void;
  sizes?: Partial<ToolWindowSizes>;
  defaultSizes?: Partial<ToolWindowSizes>;
  onSizeChange?: (sizes: ToolWindowSizes) => void;
  collapseBelow?: 'sm' | 'md' | 'lg'; // narrow mode, container width (same scale as Split)
  children: ReactNode; // main area
}
```

- `forwardRef` to the root `div`; native props spread. Like `Split` /
  `AppLayout`, it owns its internal grid (documented layout exception) and
  fills its parent (`height: 100%` of a parent that has a height).
- An `open` value naming an unknown id, or a tool whose side/group doesn't
  belong to that area, is treated as `null`.

## Behaviour

**Strips.** Each strip is a `role="toolbar"`, `aria-orientation="vertical"`,
with a distinct i18n name per side. One Tab stop per strip (roving tabindex
across both groups); Up/Down move, Home/End jump to first/last. Enter/Space
toggles. Buttons are `<button type="button" aria-expanded aria-controls>`
(`aria-controls` only while the panel is mounted). Label shown along the strip;
icon `aria-hidden`.

**Panels.** A `section` labelled by its header title. Header: title, the
tool's `actions`, then an icon-only Hide button (i18n). Body scrolls
(`overflow: auto`), `min-height: 0`.

**Focus (dpws's call: like JetBrains "activating" a tool window).**

- Opening a tool (click or keyboard) moves focus into its panel: first
  focusable element in the body, else the panel itself (`tabIndex=-1`).
- Escape inside a panel returns focus to that tool's strip button; the panel
  stays open. It must not fire when an inner control or overlay already handled
  Escape (`defaultPrevented`, overlay stack).
- Closing via the strip button keeps focus on it; closing via Hide moves focus
  to the strip button.

**Mounting (my call).** A panel's content mounts on first open and stays
mounted (hidden) after closing, so search text, scroll and form state survive
a toggle, as in JetBrains. Main is never remounted.

**Splitters.** Internal module. `role="separator"`, `aria-orientation`,
`aria-valuenow/min/max` (px; split in %), `aria-controls` the panel, named
`"<Resize> <label>"` via i18n. Pointer drag with pointer capture; keyboard:
arrows ±16px (±5% for the split), Shift+arrows ±64px, Home = min, End = max.
Hit area wider than the visible 1px line (token). `onSizeChange` fires on each
committed change (keyboard step, pointer up — builder may throttle during
drag but must report the final value).

**Limits (my call).** Side panels and bottom area: min 160px / 120px; max
leaves main at least 240px wide / 160px tall; the split stays within
0.2–0.8. Incoming `sizes` are clamped at render, not echoed back.

**Narrow mode (dpws: overlay sheet).** When `collapseBelow` is set and the
frame's own width is below it (container measurement, same as `Split`'s
`onCollapsedChange`; root carries `data-collapsed`):

- Strips stay on their edges. The open panel is the **same panel element**,
  restyled as a non-modal sheet over the main area from its edge (side tools
  from the strip's side, bottom-group tools from the bottom), with a token
  shadow. **Not `Drawer`**: Drawer is modal, portaled and unmounts its content
  on close, which would lose panel state; here content stays mounted, so state
  survives toggles and crossing the breakpoint.
- Main stays interactive (not inert). Escape, Hide, the strip button, or a
  pointer-down outside the sheet and its strip button close it; closing via
  Escape/outside returns focus to the strip button only if focus was inside the
  sheet.
- No splitters while narrow; the sheet uses the stored side size, capped to
  the frame (token-defined max share).
- **State (my call):** crossing the breakpoint never changes `open` and never
  fires `onOpenChange`; narrow mode _shows_ only the most recently opened tool
  among the open ones, and widening shows the full stored layout again.
  Opening a tool while narrow is a user action: it opens that tool and closes
  the other areas (fires `onOpenChange`).
- Without `collapseBelow` the layout never changes.

**Programmatic changes (my call).** Only the component's own interactions
(strip button click/keys, Hide) move focus. A change to `open` from props
(restoring a saved layout on mount, an app shortcut) never takes focus; an
app shortcut that wants focus in the panel focuses it itself.

**Over-constrained frame (my call).** When the frame is too small for every
minimum, panels keep their minimum sizes and main shrinks below its 240px /
160px minimum (down to 0). Each splitter's max is
`max(min, available − mainMin)`, so `aria-valuemin ≤ aria-valuemax` always.
Small screens are expected to use `collapseBelow`.

**Minor (my calls).** A strip renders only the groups that have tools, and
the divider only when both do; a side with no tools renders no strip. Each key
of `open` and `sizes` is independently controlled (passed) or uncontrolled.

## Constraints

- Hard rules in `packages/design-system/CLAUDE.md` and the root Core
  invariant: tests, playground demo (one side with 2 tools, both groups,
  resizing, RTL, dark theme), `index.ts` exports, `docs/components/ToolWindows.md`
  - AI-PRIMER line, CLUSTERS entry in both manifest maps.
- Tokens only (`ToolWindows.tokens.scss`); i18n keys in en + ru for strip names,
  Hide, Resize.
- No new dependencies.

## Left to the builder

- Grid implementation details, token names, exact i18n wording.
- Whether the pointer-drag code shares anything with DataTable's column resize.
- Test split between jsdom and Playwright (geometry of the bottom area and
  splitters likely needs Playwright).
