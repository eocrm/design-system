# `<Sticky>` — sticky-positioning primitive

Pins its box to the top of the scroll container while the page scrolls past — for a record/detail-page sidebar (owner, tags, linked records) that stays in view while the wide main column scrolls. Sets `align-self: start` so it also works as a grid/flex item. Positions its OWN box only (put a `Stack`/`Cluster` inside to arrange the pinned content).

```tsx
// Detail page: main column scrolls, sidebar pins. align="stretch" gives the
// aside track full height so the Sticky has a tall containing block to pin within.
<Split
  side="end"
  asideWidth="320px"
  align="stretch"
  aside={
    <Sticky top="md">
      <Stack gap="md">{sidebarCards}</Stack>
    </Sticky>
  }
>
  <Stack gap="lg">{fields}</Stack>
</Split>
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `top` | `'none' \| 'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| 'topbar'` | no | Offset from the top of the scroll container at which the content pins. Defaults to `'none'` (`top: 0`, flush). Use `'topbar'` inside an AppLayout with pinned TopBar; spacing steps add breathing room without chrome clearance. |
| `scroll` | `boolean` | no | Cap the pinned box at the viewport height and scroll its content internally, so a column TALLER than the screen stays fully reachable (the overflow scrolls within the box instead of below the fold). Sets `max-height` to `calc(100dvh - top offset - bottom gap)`, `overflow-y: auto`, and `overscroll-behavior: contain` (page scroll doesn't chain from the box). The bottom gap defaults to the selected rhythm offset; `top="topbar"` instead defaults it to the standard content gap so chrome height is not subtracted twice. Set `--sticky-bottom-gap` on this element to override either default. Default `false`. Pair with a non-`none` `top` to leave breathing room. The cap is viewport-relative (`dvh`), so this assumes the page (or a viewport-tall ancestor) is the scroll context — not a short fixed-height scroll container. |
| `layer` | `boolean` | no | Raise the pinned box above positioned/stacked page content (e.g. DashboardCanvas cells) so a page-level sticky bar is not painted over or click-blocked by them. Sets `z-index` just below the TopBar. Default `false`. Caveat: `z-index` on a sticky box creates a stacking context, so don't use it on a Split aside that hosts inline (non-portaled) popovers, which would be trapped inside it. |
| `surface` | `boolean` | no | Paint the box with the page background always; while pinned, also a bottom divider and a strip over the gap above it (the `top` offset), so content scrolling underneath doesn't show through. Pinned state is tracked with an IntersectionObserver (`data-pinned`). For page-level bars. Default `false`. |
| `children` | `ReactNode` | yes | The content to pin. Required — a `Sticky` with nothing inside pins nothing. |
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

- Sticky defaults are emitted by the global token entry, so a consumer override loaded after `@eocrm/design-system/styles/tokens.css` wins predictably. Write it on `:root, [data-theme='light'], [data-theme='dark']`, or pass it to `<AppProvider tokens>`, so it also applies inside themed subtrees (see `docs/theming.md`). Override `--sticky-top-topbar` to match custom application chrome.
- Inside a `<Split>` aside, pair with `align="stretch"` (else the content-height aside track gives nowhere to pin).
- In print it is plain content: no pin, no `scroll` cap, no `surface` paint.
- As a `<Split collapseBelow>` aside, it automatically becomes a plain block (no pin, no `scroll` cap/inner scroll) while the Split is stacked — no consumer shim needed. Applies only when the `Sticky` is the `aside` itself.

When NOT to use: arranging children → `<Stack>`/`<Cluster>`; a fixed overlay above content → `position: fixed` chrome (`Popover`/`Modal`/app bar); the split itself → `<Split>`. Note: `position: sticky` breaks if a clipping ancestor (`overflow: hidden/auto`) isn't the intended scroll container.

```tsx
// A standalone sticky filter rail next to a long list:
<Sticky top="lg">
  <FilterPanel />
</Sticky>

// Clear AppLayout's pinned TopBar with the standard content gap:
<Sticky top="topbar" scroll>
  <FilterPanel />
</Sticky>

// A page-level edit toolbar that stays above positioned content (DashboardCanvas cells):
<Sticky top="topbar" layer surface>
  <EditToolbar />
</Sticky>

// A tall pinned sidebar that scrolls within itself when it exceeds the screen:
<Sticky top="lg" scroll>
  <Stack gap="md">{manyCards}</Stack>
</Sticky>
```

- `position: sticky` pins to the nearest scrolling ancestor, so an `overflow: hidden/auto` ancestor that isn't the intended scroll container breaks it.
- ❌ `margin` / `padding` on it for spacing: it carries sticky position only; spacing comes from the parent layout primitive.
- ℹ️ `surface` is for page-level bars: it always paints the page background; once pinned (`data-pinned`, via IntersectionObserver) it also shows the bottom divider and covers the gap above the bar when `top` is set.
- ❌ `layer` on a `Split` aside that hosts inline (non-portaled) popovers: `z-index` on a sticky box creates a stacking context that traps them. `layer` and `surface` are both opt-in (default `false`).
