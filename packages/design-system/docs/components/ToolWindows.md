# `ToolWindows` — JetBrains-style tool window frame

TL;DR: a frame around a main area (`children`) with a tool strip on each edge. Each strip button toggles a panel: a strip's **top** group opens a side panel beside main (`start` / `end`), its **bottom** group opens in the bottom area under main (`bottomStart` / `bottomEnd`), which spans the width between the strips. One open tool per area. Panels are resizable (splitters, pointer and keyboard), sizes are controlled or uncontrolled, and the frame turns into a one-sheet overlay below `collapseBelow`. Like JetBrains IDEs' New UI.

```tsx
import { ToolWindows, type ToolWindow } from '@eocrm/design-system';
import { FolderTree, List, SlidersHorizontal } from 'lucide-react';

const tools: ToolWindow[] = [
  {
    id: 'catalog',
    label: 'Каталог',
    icon: <FolderTree size={16} />,
    side: 'start',
    content: <Catalog />,
  },
  {
    id: 'props',
    label: 'Свойства',
    icon: <SlidersHorizontal size={16} />,
    side: 'end',
    content: <Properties />,
  },
  {
    id: 'list',
    label: 'Список',
    icon: <List size={16} />,
    side: 'start',
    group: 'bottom',
    content: <ItemList />,
  },
];

// The frame fills its parent (height: 100%), so give the parent a definite
// height with a class from your own stylesheet (Workspace.module.scss).
<div className={styles.workspace}>
  <ToolWindows tools={tools} defaultOpen={{ start: 'catalog' }} collapseBelow="md">
    <Viewport3D />
  </ToolWindows>
</div>;
```

Never give the frame or its parent a raw inline `style` height.

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `tools` | `ToolWindow[]` | yes | The tools, in strip order per side and group. |
| `open` | `Partial<ToolWindowsOpen>` | no | Open tool per area. Each key is controlled independently: a key you pass (including `null`) is controlled, a key you leave out is uncontrolled. An id that is unknown or belongs to another area counts as `null`. |
| `defaultOpen` | `Partial<ToolWindowsOpen>` | no | Initially open tools for uncontrolled keys. Default: all closed. |
| `onOpenChange` | `((open: ToolWindowsOpen) => void)` | no | Fires on every user change with the full normalized open record: strip buttons and Hide, and in narrow mode also Escape and a pointer-down outside the sheet. Never for `open` / `tools` prop changes or crossing the breakpoint. |
| `sizes` | `Partial<ToolWindowSizes>` | no | Panel sizes in px (`bottomSplit` 0..1). Each key independently controlled. Rendered clamped to the frame (side min 160px, bottom min 120px, main keeps 240px × 160px, split 0.2–0.8; when both sides don't fit, `start` wins); the clamped value is not reported back until the next committed resize, whose `onSizeChange` record holds every key's rendered value. A non-finite value falls back to the default. While the user drags, the panel follows the pointer even for a controlled key; after release your value applies again, so update it from `onSizeChange`. |
| `defaultSizes` | `Partial<ToolWindowSizes>` | no | Initial sizes for uncontrolled keys. Default: 280 / 280 / 240 / 0.5. |
| `onSizeChange` | `((sizes: ToolWindowSizes) => void)` | no | Fires on each committed resize (keyboard step, pointer release) with the full record: the rendered (clamped) value of every key, not only the one resized. Not during a drag, and not when incoming `sizes` are clamped. |
| `collapseBelow` | `'sm' \| 'md' \| 'lg'` | no | Frame width (container, not viewport) at or below which the frame turns narrow: `sm` 480px / `md` 640px / `lg` 768px, the same scale as `Split`. Narrow shows only the most recently opened open tool, as a non-modal sheet over main from its edge (stored size, capped to a share of the frame); main stays interactive (Tab can reach main's controls under the sheet), and there are no splitters. Escape, Hide, its strip button or a pointer-down outside the sheet closes it. Opening a tool while narrow closes every other area (one `onOpenChange`); crossing the breakpoint never changes `open`, and widening shows the full layout again. The root carries `data-collapsed="true" \| "false"` when set. Default: never collapses. |
| `splitterHitArea` | `'sm' \| 'md' \| 'lg'` | no | Grab area on EACH side of a splitter's 1px line. The area overlays the neighbouring panels and takes no layout space. - `sm` — 4px (`--space-1`): the default look; the line stays precise. - `md` — 8px (`--space-2`): easier to grab with a mouse. - `lg` — 12px (`--space-3`): for touch-heavy or accessibility-first screens. Sets `--tool-windows-splitter-hit` on the root, so it wins over a token override on an ancestor. Leave it unset to keep a theme or consumer override of `--tool-windows-splitter-hit`; with neither, the grab area is `sm`. Default: `'sm'`. |
| `headingLevel` | `1 \| 2 \| 3 \| 4 \| 5 \| 6` | no | Makes every panel title a heading of this level, so panels can be found by heading with a screen reader. Pick the level below the heading of the page or section around the frame. Default: plain text. |
| `children` | `ReactNode` | yes | The main area. Never remounted when tools open or close. |
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

## Behaviour

- **`ToolWindow`** fields: `id` (unique; the value in `open`), `label` (caller-translated button label and panel title), `icon` (decorative), `side` (`'start' | 'end'`), `group` (`'top'` default | `'bottom'`), `content` (panel body), `actions` (extra header controls, before Hide), `count` (number on the strip button), `titleId` (DOM id of the panel title).
- **Headings.** `headingLevel` turns every panel title into a heading of that level, so a screen reader finds panels by heading; pick the level below the heading around the frame. Unset, titles are plain text. Don't add a hidden heading to `content` as well.
- **Count.** `count` shows on the strip button and joins its name ("Checks 3"); the panel, its Hide button and its splitter keep the plain `label`, so never put the number in `label`. Above 99 it reads `99+`; `0` shows, so leave `count` out for none.
- **Areas.** `side` picks the strip; `group: 'top'` (default) → side panel, `group: 'bottom'` → bottom area. Opening a tool replaces the area's current one; clicking the open tool or its panel's Hide button closes it. With both `bottomStart` and `bottomEnd` open they sit side by side with a splitter between them; with one, it takes the full width. A side with no tools renders no strip.
- **`open` / `sizes` are per-key controlled.** A key you pass (including `null` for `open`) is controlled, a key you leave out is uncontrolled (`defaultOpen` / `defaultSizes`). An `open` id that is unknown or belongs to another area counts as `null`. `onOpenChange` fires on every user change with the full record: strip buttons and Hide, and in narrow mode also Escape and a pointer-down outside the sheet — never for `open` / `tools` prop changes or crossing the breakpoint.
- **Splitters.** Between each side panel and main, above the bottom area, and between the two bottom panels. Each takes only its 1px line in the layout; its grab area overlays the neighbours by `--tool-windows-splitter-hit` on each side. `splitterHitArea` picks it: `sm` 4px (default), `md` 8px, `lg` 12px. A set prop wins over a `--tool-windows-splitter-hit` override on an ancestor (it re-sets the token on the root); leave the prop unset to keep such an override. The grab area overlays the edges of the adjacent panels, including a few px of a panel's scrollbar beside the line (an accepted trade-off, as in VS Code and JetBrains), but a panel header's controls (Hide and `actions`) stay above it, so they always take the click; over the header's title the grab area still works. Pointer drag; keyboard arrows ±16px (Shift ±64px), the bottom split ±5% (Shift ±20%), Home = min, End = max. Limits: side min 160px, bottom min 120px, main keeps 240px × 160px, split 0.2–0.8; when both sides don't fit, `start` wins.
- **`onSizeChange`** fires only on a committed resize (keyboard step, pointer release), never during a drag, with every key's **rendered (clamped)** value. While dragging, a controlled panel follows the pointer; on release your `sizes` apply again, so update them from `onSizeChange`. Incoming `sizes` are clamped at render and not echoed back.
- **Mounting.** A panel's content mounts on first open and stays mounted (hidden) after closing, so search text, scroll and form state survive a toggle. Main is never remounted.
- **Focus.** Focus moves **into** a panel only when the user opens it from its strip button: to the first focusable in the panel body (else the panel). An `open` change from props never takes focus into a panel — an app shortcut that wants focus there focuses it itself (see "Opening a panel from the app"). Focus returns **to the strip button** on Hide, on Escape in a panel (wide mode: the panel stays open; narrow: the sheet closes), and on closing the sheet by an outside pointer-down while focus was inside it. When a panel holding focus closes or hides any other way (an `open` prop change, its tool removed, the frame going narrow and showing another tool), focus is rescued to its strip button (for a removed tool, the Tab stop of the strip on its side) instead of dropping to `body`.
- **Strips** are vertical toolbars with one Tab stop each (arrows, Home/End inside); buttons carry `aria-expanded` / `aria-controls`. Labels are caller-translated; the icon is decorative. On coarse pointers a strip drops its inline padding and is `--size-touch` plus its border wide (45px), so every button is 44px wide and at least 44px tall. Each panel's Hide button is named after its tool (`toolWindows.hide` message: "Hide Catalog" / "Скрыть «Каталог»").
- **Inside a Modal, Drawer or Lightbox.** An Escape the frame acts on (wide: focus back to the strip; narrow: close the sheet) does not also close the host; the next Escape, with focus on the strip, does. An overlay opened from a panel (menu, Select, Popover) still takes Escape first, and so does a control in the panel that handles Escape itself (e.g. `FlowCanvas` clearing its selection).
- **Motion.** Opening or closing an area animates: a side panel's width and the bottom area's height grow from 0 (main resizes with them) while the panel's content keeps its full size and is revealed from the main side; in narrow mode the sheet slides in from its edge and fades. `aria-expanded` flips at once, and a closing panel stays visible (still mounted, but inert: out of the tab order and the accessibility tree, and focus inside it moves to its strip button) until its transition ends, then hides; reopening mid-close reverses it. Nothing animates on mount, when switching tools within an open area, when the two bottom panels split or join (the split changes instantly), during a splitter drag or keyboard resize, when crossing `collapseBelow`, or under `prefers-reduced-motion: reduce`. Timing is the `--tool-windows-motion` token (a `transition` time + easing, default `--transition-base`); set it to `0s` to turn motion off.

## Narrow mode (`collapseBelow`)

At or below the frame's own width (`sm` 480 / `md` 640 / `lg` 768px, container measurement like `Split`), the root gets `data-collapsed="true"` and the open panel becomes a **non-modal sheet over main** from its edge: one tool at a time (the most recently opened), no splitters, main stays interactive. Escape, Hide, its strip button or a pointer-down outside the sheet closes it — and dismissing closes **every** area, so no hidden tool reappears. Opening a tool while narrow closes the other areas (one `onOpenChange`). Crossing the breakpoint never changes `open`; widening shows the full stored layout again.

The sheet is **non-modal**: focus is not trapped, so Tab from the sheet continues into main's controls underneath it, some of which it may cover. Pick a `collapseBelow` and a stored panel size that leave main's important controls uncovered, or have keyboard users close the sheet (Escape) before moving on to main.

## Opening a panel from the app

Give the tool a `titleId` and focus that title once the panel is open, so a screen reader announces it:

```tsx
import { flushSync } from 'react-dom';

const tools: ToolWindow[] = [
  { id: 'check', label: 'To check', titleId: 'check-title', count: warnings.length || undefined /* … */ },
];

function showWarnings() {
  flushSync(() => setOpen((prev) => ({ ...prev, end: 'check' })));
  document.getElementById('check-title')?.focus();
}

<ToolWindows tools={tools} headingLevel={2} open={open} onOpenChange={setOpen}>
```

`titleId` must be unique on the page. Without it the title takes no focus.

With `collapseBelow`, narrow mode shows one open tool, and a tool that is open but hidden can't take focus. Open yours alone there: `setOpen({ start: null, end: 'check', bottomStart: null, bottomEnd: null })`.

## Persisting sizes and open tools

```tsx
// Stored JSON can be missing, corrupt or from an older shape: fall back to {}.
function readStored<T extends object>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Partial<T>)
      : {};
  } catch {
    return {};
  }
}

const [sizes, setSizes] = useState(() => readStored<ToolWindowSizes>('vp.toolWindows.sizes'));
const [open, setOpen] = useState(() => readStored<ToolWindowsOpen>('vp.toolWindows.open'));

<ToolWindows
  tools={tools}
  sizes={sizes}
  onSizeChange={(next) => {
    setSizes(next);
    localStorage.setItem('vp.toolWindows.sizes', JSON.stringify(next));
  }}
  open={open}
  onOpenChange={(next) => {
    setOpen(next);
    localStorage.setItem('vp.toolWindows.open', JSON.stringify(next));
  }}
>
  <Viewport3D />
</ToolWindows>;
```

A non-finite stored size falls back to the default (280 / 280 / 240 / 0.5); an unknown stored `open` id counts as `null`.

## Layout exception

ToolWindows fills its parent (`height: 100%`) — a layout frame named in Hard rule 4, like `AppLayout` and `Rail`; its internal grid is ordinary internal layout. ❌ Putting it in a parent without a height (it collapses to its content). Main's scrolling is the content's job.

## When NOT to use

- ❌ App navigation (screens, sections) → `Rail` / `AppLayout`. Strip buttons toggle panels; they are not links.
- ❌ Master–detail inside a page → `Split` + vertical `Tabs`.
- ❌ Modal side content (an edit form that blocks the page) → `Drawer`.
- ❌ Built-in shortcuts (Alt+1 …): none ship; control `open` and wire them in the app.
