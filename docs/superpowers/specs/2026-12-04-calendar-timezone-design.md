# Calendar `timeZone` — design (DS-116)

## Intent

eocrm web (EO-331) renders every time in one _display time zone_ (the
workspace's zone or the viewer's device zone, chosen per workspace/member).
`Calendar` lays out its grid and positions events in the **browser's** zone and
has no way to follow that, so a member in New York whose display zone is
Europe/London sees London times in lists and New York wall-clock times (and New
York midnights) in the calendar. eocrm works around it with an adapter that
shifts instants to fake local times (a `DS-TODO.md` shim). Success: eocrm passes
`timeZone={displayZone}` and deletes the shim.

## Goals

- `timeZone?: string` (IANA, e.g. `'Europe/London'`) on `Calendar`. When set,
  everything date-shaped follows that zone:
  - day, week and month boundaries (a day runs from zone midnight to zone
    midnight — 23 or 25 real hours on a DST transition day);
  - "today" highlighting, the default cursor and the Today button;
  - the "now" indicator line;
  - timed-event placement, all-day bars, background intervals, agenda grouping;
  - every displayed time and date (event chips, header ranges, hour labels,
    agenda), via `Intl.DateTimeFormat`'s `timeZone` option;
  - drag/resize proposals (`onEventMove` / `onEventResize` / drop candidates)
    computed against the zone's wall clock.
- Unset: today's behaviour, byte-for-byte the current local-time code path.
- The calendar hooks `useMonth` / `useWeek` / `useDay` / `useAgenda` get the
  same optional `timeZone` option (Calendar uses them; exposing it is free).

## Decided with dpws

- **Approach: zone-aware date math via `Intl`** — the only approach that can
  draw the chosen zone's DST days correctly. Rejected: shifting instants to fake
  local wall-clock `Date`s (eocrm's current shim) — a shifted time can land in
  the _browser's_ DST gap (e.g. London 01:30 does not exist on New York's
  spring-forward day) and the grid would keep the browser's day lengths.
  Rejected: Temporal / a timezone library — not universally available / no new
  dependencies.
- **Day-valued `Date`s are zone-midnight instants.** With `timeZone` set,
  `value` / `defaultValue` are read as "the zone date containing this instant",
  and `onChange`, `onDayClick`, day actions (`CalendarDayAction.label` /
  `onActivate`) and any other day-valued output receive the instant of 00:00 in
  that zone (4 Dec in London = `2026-12-04T00:00:00Z`). Callers must read them
  with the same zone (local getters like `getDate()` in a different browser
  zone can show the previous day) — the docs say so.
- **Hour grid keeps 24 wall-clock rows**, exactly as Calendar does today for
  the browser zone: rows are labelled by the zone's clock, events sit at their
  zone wall-clock time, the skipped spring-forward hour is an empty row, the
  repeated fall-back hour shares one row; drag/resize keep the event's elapsed
  duration (existing `dst.test.tsx` semantics, now also in the chosen zone).

## Non-goals

- Per-event time zones, showing two zones side by side, a zone picker UI.
- Changing behaviour when `timeZone` is unset.
- Converting the public date helpers re-exported from `src/calendar/index.ts`
  beyond adding an optional zone parameter where the hooks need it.

## Anti-goals

- Any new dependency (dependency policy).
- Fake-local-`Date` shifting anywhere in the implementation.
- A noticeable render slowdown: `Intl.DateTimeFormat` instances are cached per
  (zone, options); zone-part lookups are cheap enough for the event counts the
  existing perf tests use.

## Constraints

- `packages/design-system/CLAUDE.md` Hard rules (tests, JSDoc on the new prop
  and hook options, docs page `docs/components/Calendar.md` updated, i18n
  unchanged), test placement: pure zone math in Node `.test.ts`.
- Tests pin `process.env.TZ` to one zone and `timeZone` to another with
  different DST dates (e.g. TZ `America/New_York`, prop `Europe/London`, and the
  reverse), covering both transition days, so they cannot pass by accident.

## Design

- A pure internal module `src/calendar/zone.ts`:
  - `zonedParts(instant, tz)` → `{ year, month, day, hour, minute, weekday }`
    from a cached `Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', … })`
    `formatToParts`;
  - `zonedMidnight(year, month, day, tz)` → the instant of 00:00 that day in
    the zone (offset found from `zonedParts`, corrected once for transitions;
    if 00:00 doesn't exist in that zone, the first instant of the day);
  - zone versions of the dateMath operations Calendar needs (start of
    day/week/month, add days/months by calendar date, same-day, date key,
    minutes-into-day on the wall clock, wall-clock time → instant for drag).
- `dateMath` / hooks / `Calendar` utils take an optional `timeZone`; `undefined`
  routes to the current local implementations, so the unset path is untouched.
- `timeZone` is validated once (`Intl.DateTimeFormat` throws `RangeError` on an
  unknown zone): an invalid value logs a dev-mode `console.error` and falls back
  to the browser zone.
- Formatters that format an **instant** (event times, day/week/month labels,
  ranges) accept `timeZone` and pass it to `Intl.DateTimeFormat`; labels must
  use the zone's year/month (e.g. `formatMonth` must not read local
  `getFullYear()`). **Exception:** hour-row labels (`formatHour`) are plain
  wall-clock hour numbers and must NOT get the zone (it formats a synthetic
  local date; passing the zone would shift the labels by the browser↔zone
  offset).
- **All-day events (my call, mirrors the day-valued rule):** with `timeZone`
  set, an all-day event's `startsAt` / `endsAt` are read as "the zone date
  containing the instant" (callers pass zone-midnight instants; `endsAt` stays
  inclusive as today). A date-only string parsed as UTC midnight lands on the
  previous day west of UTC — the docs say so. eocrm's appointments calendar
  passes no all-day events today.
- **DST edge cases for drag/resize (my call):** a proposal landing in the
  repeated fall-back hour takes the earlier instant; one landing in the skipped
  spring-forward hour moves forward (what JS `Date` does today). The existing
  `dst.test.tsx` cases (no zero-length booking, no no-op resize, no inflation)
  run in both TZ/prop pairings.
- When `timeZone` names the browser's own zone it still takes the zone path.
- Hook/type docs that say "local midnight" (`Day.date`, `isToday`) say "zone
  midnight when `timeZone` is set".

## Left to the builder

- Exact helper signatures and where the zone threads through each view.
- Whether `isToday` etc. gain a parameter or get zone twins.
- The perf check: extend the existing growth-ratio perf test to the zone path
  if it covers layout.
