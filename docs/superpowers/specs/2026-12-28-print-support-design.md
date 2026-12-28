# Print support (DS-129)

**Why:** Designer prints a cutting list (a header and a few tables) and carries its own print CSS because the library has none.

**Goal:** a page built from the library prints readably with no setup. **Non-goals:** paper size and margins (`@page` is the app's), expanding boxes the consumer made scroll (`ScrollArea`, `Constrain`).

## Approaches for leaving something out of print

1. **`<ScreenOnly>` wrapper — chosen.** Type-checked, in the component list, no box on screen (`display: contents`), so Cluster/Stack gaps still work.
2. `data-print="hidden"` attribute: less code, but a typo silently prints the element and agents can't discover it.
3. A prop on every component: touches the whole library for one CSS rule.

## Design

- **Light in print:** the dark palette is wrapped in `@media screen`, so print falls back to the light tokens with nothing duplicated. Same for `AppProvider`'s dark scopes and FunnelChart's dark ramp.
- **Table / DataTable:** head repeats, rows stay whole, footer prints once, no scroll wrapper, sticky cells in flow. `Card` stops clipping so a wide table inside it can be scaled to the sheet.
- **Accordion:** open items unclipped, closed ones as their header. **Textarea:** sized to its text by `field-sizing` where supported, since the inline height was measured at screen width.
- **Sticky:** in flow, full height, no surface paint.
- **Hidden:** `Rail`, `TopBar`, and `Toast` / `ChatLauncher` (fixed boxes repeat on every sheet).
- **AppLayout:** the task says "left out of print"; taken literally that would hide the page itself. Only the sidebar, top bar and banners are hidden; the main content prints without padding or canvas.
