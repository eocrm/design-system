# `<Rail>` — collapsible left-side navigation

Vertical nav anchored to one side of a page. Switches between a wide labelled mode (240px) and a narrow icon-only mode (56px) via a CSS width transition. Sections of items, parent groups with subitems, and a hover-popover that surfaces a collapsed group's subitems without expanding the rail.

```tsx
import { Rail } from '@eocrm/design-system';
import { NavLink } from 'react-router-dom';
import { Home, Users, Settings } from 'lucide-react';

<Rail defaultCollapsed={false} aria-label="Main navigation">
  <Rail.Header>
    <BrandLogo />
  </Rail.Header>

  <Rail.Section title="Main">
    <Rail.Item icon={<Home />} as={NavLink} to="/" end>
      Dashboard
    </Rail.Item>
    <Rail.Item icon={<Users />} as={NavLink} to="/contacts" badge="12">
      Contacts
    </Rail.Item>
  </Rail.Section>

  <Rail.Section title="Operations">
    <Rail.Group icon={<Settings />} label="Settings">
      <Rail.Item as={NavLink} to="/settings/general">
        General
      </Rail.Item>
      <Rail.Item as={NavLink} to="/settings/security">
        Security
      </Rail.Item>
    </Rail.Group>
  </Rail.Section>

  <Rail.Footer>
    <Rail.CollapseToggle />
  </Rail.Footer>
</Rail>;
```

<!-- props:start -->

## Props

### `RailProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `collapsed` | `boolean` | no | Controlled collapsed flag. Provide alongside `onCollapsedChange` to drive the rail's narrow/wide state externally (e.g. persisted to localStorage or URL). Omit both `collapsed` and `defaultCollapsed` to let the rail stay expanded. |
| `defaultCollapsed` | `boolean` | no | Initial collapsed state for the uncontrolled case. Has no effect when `collapsed` is provided. Defaults to `false` — the rail mounts expanded. |
| `onCollapsedChange` | `((collapsed: boolean) => void)` | no | Fires whenever the rail toggles, both controlled and uncontrolled. Useful for persisting the state to localStorage or the URL. |
| `collapseBelow` | `'sm' \| 'md' \| 'lg'` | no | Force the icon-only collapsed mode while the **viewport** is at or below a width threshold: `'sm'` 480px / `'md'` 640px / `'lg'` 768px. Omit for no responsive behavior (the default) — `collapsed` alone governs. Below the threshold the rail renders collapsed regardless of `collapsed` / `defaultCollapsed`; above it, the consumer's value governs again, untouched. It is a **presentation override, not a user choice**, so `onCollapsedChange` does NOT fire when the viewport crosses the threshold in either direction — a narrow window can't silently rewrite a persisted preference. `<Rail.CollapseToggle>` hides itself while the override is active, since it could not change anything. Unlike `<Grid collapseBelow>` / `<Split collapseBelow>`, which measure their own width with a container query, this measures the viewport: the rail's own width is exactly what collapsing changes, so a container query would be circular. Same token scale, different basis. ⚠️ **Your shell's column track must follow.** The override shrinks the rail but is invisible to the layout around it — a shell that sizes its rail track from its OWN `collapsed` state will keep a 240px track around a 56px rail and leave a dead gap on every screen. Key the track off the viewport or off the rail instead, both of which work precisely because the basis here is the viewport rather than a container: (example below) |
| `aria-label` | `string` | no | Accessible label for the wrapping `<nav>` landmark. Defaults to `t('rail.navigation')` when omitted OR empty — an empty string is not an explicit name — so screen readers always announce a name for the region. Override when the page has multiple navigation rails. |
| `children` | `ReactNode` | yes | Rail children — typically a sequence of `<Rail.Header>`, `<Rail.Section>`, `<Rail.Group>`, `<Rail.Spacer>`, `<Rail.Footer>`. Order matters: a leading `<Rail.Header>` is pinned above the scroll box, and the first `<Rail.Footer>` is the split point — everything before it goes in the scroll box, the Footer and anything after it stay outside and pinned to the bottom. A `<Rail.Spacer>` is not needed for that; use it to push a trailing *section* (settings, help) down inside the scrolling area. |
| …native | | | plus native HTML attributes |

**`collapseBelow`** example:

<!-- prettier-ignore -->
```scss
// Either mirror the breakpoint: a (max-width: 768px) media query setting
// .shell { grid-template-columns: 56px 1fr; }…
// …or follow the rail's own state attribute, no breakpoint duplication:
.shell:has(nav[data-collapsed]) { grid-template-columns: 56px 1fr; }
```

### `RailCollapseToggleProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `aria-label` | `string` | no | Override the auto-generated aria-label (defaults to `t('rail.expand')` / `t('rail.collapse')` depending on the current state, when omitted OR empty — an empty string is not an explicit name). |
| …native | | | plus native `<button>` attributes |

### `RailFooterProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| …native | | | plus native `<div>` attributes |

### `RailGroupProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `icon` | `ReactNode` | yes | Required leading icon — the only thing visible when the rail is collapsed. Groups always have an icon; subitems don't need one. |
| `label` | `string` | yes | Group label — visible next to the icon when the rail is expanded, and rendered as the flyout's header when collapsed. |
| `open` | `boolean` | no | Controlled inline-expand state (only meaningful when the rail itself is expanded — collapsed-mode uses hover-driven popover state instead). Provide alongside `onOpenChange` to drive open state externally. |
| `defaultOpen` | `boolean` | no | Initial open state for the uncontrolled case. Default `false`. |
| `onOpenChange` | `((open: boolean) => void)` | no | Fires whenever the inline-expand toggles. |
| `children` | `ReactNode` | yes | Subitems — `<Rail.Item>`s without icons, optionally split into titled chunks with `<Rail.Section>`. |
| `as` | `ElementType` | no |  |
| …native | | | plus native attributes of the `as` element (default `<div>`) |

### `RailHeaderProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| …native | | | plus native `<div>` attributes |

### `RailItemProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `icon` | `ReactNode` | no | Leading icon — required for top-level items (the only thing visible when the rail is collapsed); optional for items nested inside a `<Rail.Group>` (Jira renders subitems without icons). |
| `badge` | `ReactNode` | no | Optional trailing badge — typically a `<Badge>` or a small numeric pill. Right-aligned when the rail is expanded; when collapsed the badge is visually hidden and a small dot on the icon signals it (the badge content stays in the accessible name either way). |
| `children` | `ReactNode` | no | The label text — visible when expanded, used as the tooltip when collapsed. Optional at the type level only to satisfy the polymorphic `forwardRef` generic; in practice every item has a label. |
| `as` | `ElementType` | no |  |
| …native | | | plus native attributes of the `as` element (default `<a>`) |

### `RailSectionProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `title` | `string` | no | Section heading rendered as-written (no uppercasing) with a trailing hairline above the section's items. Hidden when the rail is collapsed (a small visual gap remains between sections via the rail's `gap`) — except a section nested in a `Rail.Group`, whose title shows in the collapsed flyout. When provided, doubles as `aria-label` for the section's `role="group"` so screen readers can navigate by group. |
| `children` | `ReactNode` | yes | Items and/or groups belonging to this section — or, nested in a `Rail.Group`, a titled chunk of its subitems. |
| …native | | | plus native `<div>` attributes |

### `RailSpacerProps`

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

- **Compound API** — `Rail.Header` / `Rail.Section` / `Rail.Item` / `Rail.Group` / `Rail.Spacer` / `Rail.Footer` / `Rail.CollapseToggle`.
- **`Rail.Header` brand area (default)** — a brand block with a header→nav divider out of the box, sized to line up with `<TopBar>`: a **leading** `<Rail.Header>` is pinned above the scrolling item list and runs the **full rail width**, at least `--rail-header-height` tall (default `var(--topbar-height)`) with its content **vertically centred**, so in an `AppLayout` its divider continues the TopBar's bottom border as one line — expanded, collapsed, with `sidebarPinned`, and wherever `--topbar-height` is retuned (the defaults resolve on the header element, so a retune on a theme wrapper or the AppLayout carries through). Tokens: `--rail-header-height` (set `auto` for a content-height header), `--rail-header-padding` (default `var(--rail-header-divider-width) calc(var(--rail-padding-x) + var(--rail-item-padding-x)) 0` — the inline inset puts the brand mark on the same x as the item icons; the divider-width top inset centres the brand in the full bar height, window edge to the bottom of the divider, so a 32px mark and its wordmark land on whole pixels and stay level with each other) and `--rail-header-divider-width` (default `var(--border-width)`, color `--rail-border-color`). No prop and no raw CSS needed. For a bare header, override the padding/divider tokens to `0` and `--rail-header-height` to `auto` (otherwise it keeps the 56px floor). **Pinning needs `<Rail.Header>` as the rail's literal first child** (directly or inside a Fragment): Rail recognises it by element type, so a header placed later, or rendered from your own wrapper component (`<MyBrand/>` that returns a `<Rail.Header>`), stays inside the scroll box — it scrolls away, the divider stops short of the rail edges, and the brand sits 8px right of the icon column. Write `<Rail.Header><MyBrand/></Rail.Header>` instead. Children render inside an inner block box, so their own flow is unchanged: inline content (`<img/> Acme`) stays on one line, block children stack. When the rail is **collapsed** the header centers its content in the 56px track — render a mark-only brand there (read the state with `useRail()`). A brand too wide for the track is clipped; the centering is `safe`, so it aligns to the start edge in that case and you lose the trailing end rather than both sides. The header's **inline padding is zeroed** while collapsed — not just the default but whatever you set `--rail-header-padding` to (there is no collapsed-only token). _Migration:_ (a) the header no longer scrolls with the item list, and a tall header (org switcher, search) now permanently takes that height from the list; (b) every rail header is now at least `--topbar-height` (56px) tall, also without a TopBar (e.g. in AppLayout's overlay drawer) — set `--rail-header-height: auto` to get the old content height; (c) the rail's top/inline padding moved from the `<nav>` onto the scroll body and footer wrapper — `--rail-padding-x/y` still apply there, but no longer surround the header; (d) a custom `--rail-header-padding` written for the old in-padding header needs `--rail-padding-x` added to its inline value, and its block padding now shifts the centred brand rather than spacing it from the divider; (e) remove any app-side shim that sized the header to the top bar; (f) a header rendered through a wrapper component must become a literal `<Rail.Header>` (see above); (g) children now sit in an inner box, so styles that treated the header element itself as their layout container (a `className` with `display: flex; gap`, or a `.myHeader > img` selector) no longer reach them — put that layout on your own brand element inside the header.
- **Layout frame (named in Hard rule 4, like `<AppLayout>` / `<ToolWindows>`)** — the rail owns its own width and fills its parent's height (`height: 100%`) because that IS its job. Place the rail inside whatever container shape your page needs (sticky aside, fixed sidebar, in-flow column).
- **Collapse state**: controlled (`collapsed` + `onCollapsedChange`) or uncontrolled (`defaultCollapsed`). The `<Rail.CollapseToggle>` button reads context and flips the state without prop drilling.
- **`useRail()`** reports the EFFECTIVE `collapsed` plus `collapsedByViewport` (true while `collapseBelow` forces the collapse) for custom chrome that needs to tell the two apart.
- ⚠️ **Make your shell's rail track follow the override.** It shrinks the rail but is invisible to the layout around it, so a shell sizing its rail column from its OWN `collapsed` state keeps a 240px track around a 56px rail — a dead gap on every screen. Key the track off the viewport (`@media (max-width: 768px) { .shell { grid-template-columns: 56px 1fr } }`) or off the rail itself (`.shell:has(nav[data-collapsed]) { grid-template-columns: 56px 1fr }`, no breakpoint duplication). Both work only because this basis is the viewport, not a container.
- **`Rail.Item` is polymorphic** — `as={NavLink}` (or any router primitive) sets `aria-current="page"` on the rendered anchor; Rail's CSS applies the active accent via `[aria-current="page"]` and `:has([aria-current="page"])` selectors. No router dependency in the library.
- **`Rail.Group`** — renders inline-expanding subitems when the rail is expanded, and a hover-popover (`right-start` placement, 80ms open delay, 200ms close grace) when collapsed — portaled to `document.body` at `--z-popover` and auto-elevating above Modal/Drawer like other floating surfaces. Auto-opens on mount when the group's own link or any subitem is the active route (one-shot, uncontrolled-only — a manual close sticks).
- **`Rail.Group` can be a link AND a toggle** — pass `as` (same polymorphic contract as `Rail.Item`) and the row splits into two hit-targets: icon + label navigate and carry `aria-current="page"` (so the row highlights like any item), while a separate chevron `<button>` owns `aria-expanded` + `aria-controls` with an `Expand <label>` / `Collapse <label>` accessible name. Keyboard order is link, then chevron. **Omitting `as` is byte-for-byte today's toggle-only shape** (one `<button>` spanning the row) — the feature is purely additive. Note the spread target moves with `as`: without it the remaining props land on the wrapping `<div>` (unchanged); with it they land on the rendered link, since that is what `to` / `end` / `replace` are for — **except `className` and `ref`, which stay on the wrapper `<div>` in both shapes**. Your `onPointerEnter` / `onPointerLeave` / `onFocus` / `onBlur` / `onClick` are _composed_ with the group's own handlers (yours runs first) rather than replacing them: those five open the collapsed-mode flyout, and overriding them would leave the subitems unreachable while the rail is collapsed. Pass **`end`** if you don't want the group counted as current on child routes — `to="/deals"` without it also matches `/deals/01K7…`, so opening one record auto-opens the saved-view list. **Collapsed, a linkable group has no chevron** — the single 56px target navigates on click and opens the flyout on hover/focus, and the flyout's header is a link to the same destination so the parent page stays reachable from inside the panel.

  ```tsx
  <Rail.Group as={NavLink} to="/deals" icon={<Handshake />} label="Deals">
    <Rail.Item as={NavLink} to="/deals?view=open">
      My open USD
    </Rail.Item>
  </Rail.Group>
  ```

- **`Rail.Spacer`** — `flex-grow: 1` filler that pushes trailing _sections_ (Settings, Help) to the bottom of the scrolling body. Not needed to pin the footer.
- **Scrolling** — everything before the first `Rail.Footer` renders in one scroll box; the Footer is extracted out of it and stays pinned on its own, no Spacer required. The box scrolls vertically only — the X axis is clipped, since the rail is fixed-width and labels are meant to clip as it collapses. **Collapsed, the scrollbar is hidden entirely** (`scrollbar-width: none`): a gutter is a quarter of the 56px rail's inner width and shifts every item pill off-center. Wheel/trackpad and scroll-into-view on Tab still scroll it; the bar returns when the rail expands.
- **i18n**: `rail.expand` / `rail.collapse` (toggle aria-label), `rail.navigation` (default `<nav>` aria-label), `rail.expandGroup` / `rail.collapseGroup` (prefix for a linkable group's chevron, interpolated with the group label).

#### When NOT to use

- ❌ Top-bar / horizontal nav — use a `<Cluster>` + `<Link>` row.
- ❌ A value picker (status, country) — use `<Select>`.
- ❌ A focus-locked dialog navigation — use `<Modal>` / `<Drawer>`.

#### Anti-patterns

- ❌ Forking width via inline style — rebind the `--rail-width-*` tokens in a parent stylesheet.
- ❌ Hand-rolling active-state styling. Set `aria-current="page"` on the rendered element (NavLink does this for you) and the CSS handles it.
- ❌ Multi-level group nesting (groups inside groups). v1 supports one level only.
- ❌ Adding a synthetic "All deals" first subitem so the parent list stays reachable — that's what `Rail.Group`'s `as` prop is for. Make the group itself the link.
- ❌ Putting an icon-less top-level item directly inside a section — when the rail collapses there's nothing visible. Items without icons belong inside a `<Rail.Group>`.

- **`Rail.Item`** defaults to `<a href>`. Expanded it shows icon + label + optional `badge` on one row; collapsed (top-level) it shows the icon only, wrapped in a `<Tooltip>` so the label stays discoverable (only when the children are a string and the item is a direct rail child — group subitems show their labels in the flyout). Collapsed, a `badge` is visually hidden (still in the accessible name) and a small dot appears on the icon.
- **`Rail.Section title="…"`** renders `<div role="group">` with the title as `aria-label`; visually the title is a quiet, as-written (not uppercased) label followed by a hairline to the right edge, faded out (height 0, opacity 0) when collapsed. The title colour (`--rail-section-title-fg`, `--color-fg-subtle`) meets AA only on `--color-bg` / `--color-bg-subtle`; that holds in both themes. If you rebind `--rail-bg` or `--rail-flyout-bg` to a muted/tinted surface, rebind `--rail-section-title-fg` to `--color-fg-muted` too.
- **`Rail.Section` inside `Rail.Group`** splits the subitems into titled chunks (e.g. a "Задачи" group with "Saved views" and "Spaces" sections of items). Same title style as a top-level section, indented to line up with the subitem labels in the inline list and in the collapsed flyout. Still one level: a group's section holds only `Rail.Item`s.
- **`Rail.CollapseToggle`** is a ghost icon-only button whose `aria-label` flips between expand / collapse; its chevron rotates 180° when collapsed so it always points outward. Drop it in `<Rail.Footer>` or anywhere inside the rail. `Rail.Footer` typically holds a user chip, theme switcher or the toggle.
- **`Rail.Spacer`:** when the item list overflows, the body scrolls and the spacer collapses to nothing, so items after it scroll WITH the content; only `Rail.Footer` stays outside the scroll box. Use the Footer for anything that must stay visible on a tall scroll.
- **Group auto-open and timing:** the active-route auto-open is one-shot; pass a controlled `open` for exact sync. Re-entering the trigger or the flyout cancels the pending close.

Controlled, persisted to localStorage (add `collapseBelow="sm"` for a forced collapse on phone-width viewports):

```tsx
const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rail') === '1');
<Rail
  collapsed={collapsed}
  onCollapsedChange={(c) => {
    setCollapsed(c);
    localStorage.setItem('rail', c ? '1' : '0');
  }}
>
  …
</Rail>;
```

- ❌ Wrapping subcomponents in extra `<div>`s — the `[data-collapsed]` cascade is brittle to extra wrappers and the active-state CSS (`:has([aria-current="page"])`) won't reach where you expect.
- ❌ Putting anything other than `<Rail.Item>` or a `<Rail.Section>` of `<Rail.Item>`s inside a `<Rail.Group>` — subitems should match the item shape so the active-state cascade reaches them.
- ❌ Nesting a `Rail.Group` inside a group's `Rail.Section` — subitems are still one level deep.
