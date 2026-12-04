# Calendar `timeZone` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `Calendar` (and the calendar hooks) render days, events, "now" and labels in a given IANA `timeZone` (DS-116).

**Architecture:** One internal date-operations object, `DateOps`, with two implementations: `localOps` (wraps today's `dateMath` functions — the unset path stays byte-for-byte the same) and `zoneOps(tz)` (built on `Intl.DateTimeFormat.formatToParts`). `Calendar` builds the ops once from its `timeZone` prop and threads them (context or props) to views, layout utils, HourGrid, drag and formatters. The hooks take an optional `timeZone` option and use the same ops.

**Tech Stack:** TypeScript, React, `Intl`, Vitest (Node `unit` for pure zone math; jsdom with `process.env.TZ` pinned for components).

**Spec:** `docs/superpowers/specs/2026-12-04-calendar-timezone-design.md` (authority).

## Global Constraints

- No new dependencies. No fake-local `Date` shifting anywhere.
- `timeZone` unset ⇒ existing code paths and outputs unchanged (all existing Calendar/calendar tests pass untouched).
- With `timeZone` set: day-valued `Date`s in and out are zone-midnight instants; all-day event `startsAt`/`endsAt` read as the zone date containing the instant (`endsAt` inclusive); hour grid keeps 24 wall-clock rows; drag keeps elapsed duration; repeated fall-back hour → earlier instant; skipped spring-forward hour → moves forward.
- Hour-row labels (`formatHour`) never get the zone; every instant formatter does, and labels use the zone's year/month.
- Invalid `timeZone` ⇒ dev-mode `console.error` (same `process.env.NODE_ENV` guard as other components) + browser-zone fallback.
- Tests that exercise zones pin `process.env.TZ` (first statement of the file, before any Date — see `src/components/Calendar/dst.test.tsx`) to a zone different from the prop, and cover both DST transitions of the prop's zone. Pairings: TZ `America/New_York` + prop `Europe/London`, and TZ `Europe/London` + prop `America/New_York` (2026 transitions: London 29 Mar / 25 Oct, New York 8 Mar / 1 Nov). Also one far-offset zone (`Asia/Kolkata`, +05:30, no DST) for half-hour offsets.
- Hard rules: JSDoc on every new/changed public prop/option; docs `docs/components/Calendar.md` updated, `npm run build:docs`. Commits plain, no trailers.

## Review Focus

1. Event crossing zone midnight but not browser midnight (and vice versa) → split/placed by zone days. (Task 3 test.)
2. Week view spanning a DST transition of the prop zone → seven columns, correct dates, events on the right column. (Task 3.)
3. "Now" line and today highlight when the zone's date differs from the browser's date (e.g. 23:30 NY = 04:30 London next day). (Task 3.)
4. Drag onto the skipped / repeated hour in the prop zone while the browser zone has no transition that day. (Task 4.)
5. Half-hour offset zone (`Asia/Kolkata`) event minutes and day boundaries. (Tasks 1, 3.)

---

### Task 1: `DateOps` — local and zone implementations

**Files:** Create `packages/design-system/src/calendar/dateOps.ts`, `dateOps.test.ts` (Node).

**Produces:**

```ts
export interface WallTime {
  year: number;
  month: number /*0-11*/;
  day: number;
  hour: number;
  minute: number;
}
export interface DateOps {
  readonly timeZone: string | undefined; // undefined = browser zone (local)
  wall(instant: Date): WallTime & { weekday: number /*0=Sun*/ };
  fromWall(w: WallTime): Date; // gap → forward, overlap → earlier
  startOfDay(d: Date): Date;
  addDays(d: Date, n: number): Date; // by calendar date, keeps wall time
  addMonths(d: Date, n: number): Date;
  addWeeks(d: Date, n: number): Date;
  startOfWeek(d: Date, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6): Date;
  startOfMonth(d: Date): Date;
  endOfMonth(d: Date): Date;
  isSameDay(a: Date, b: Date): boolean;
  isSameMonth(a: Date, b: Date): boolean;
  daysBetween(a: Date, b: Date): number; // calendar days
  toDateKey(d: Date): string; // 'YYYY-MM-DD' in the zone
  fromDateKey(key: string): Date; // zone midnight
  minutesIntoDay(d: Date): number; // wall-clock minutes
  now(): Date;
}
export const localOps: DateOps; // delegates to ./dateMath (unchanged behaviour)
export function zoneOps(timeZone: string): DateOps; // cached per zone
export function getDateOps(timeZone?: string): DateOps; // undefined → localOps; invalid → console.error (dev) + localOps
```

`zoneOps` caches one `Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year, month, day, hour, minute, weekday: 'short' })` per zone. `fromWall`: guess = `Date.UTC(...)` − offset(guess); recompute offset at the result; if the wall time doesn't round-trip (gap) move forward to the first valid minute; on overlap choose the earlier instant.

- [ ] Step 1: failing Node tests — `zoneOps('Europe/London').startOfDay` on 29 Mar 2026 12:00Z is `2026-03-29T00:00Z` and next day is 23h later; 25 Oct day length 25h; `fromWall` of London 01:30 on 29 Mar returns 02:30 BST (`2026-03-29T01:30Z`); London 01:30 on 25 Oct returns the earlier `2026-10-25T00:30Z`; Kolkata `minutesIntoDay(2026-12-04T00:00Z)` = 330; `toDateKey`/`fromDateKey` round-trip across transitions; `addMonths` clamps 31 Jan → 28 Feb; `startOfWeek` Monday; `getDateOps('Not/AZone')` returns `localOps` and logs once; `localOps` results equal the existing `dateMath` functions for a sample of dates.
- [ ] Step 2–4: FAIL → implement → PASS (`npx vitest run src/calendar/dateOps.test.ts`).
- [ ] Step 5: commit `feat(calendar): zone-aware date operations (DS-116)`.

### Task 2: Formatters and hooks take the zone

**Files:** Modify `src/calendar/formatters.ts`, `useMonth.ts`, `useWeek.ts`, `useDay.ts`, `useAgenda.ts`, `types.ts` (JSDoc), tests beside them.

**Consumes:** Task 1 `getDateOps`. **Produces:** each `Use*Options` gains `timeZone?: string` (JSDoc: IANA zone; day `Date`s become zone-midnight instants; default browser zone). Formatters for instants gain an optional trailing `timeZone?: string` passed to `Intl.DateTimeFormat` (cache key includes it); `formatHour` unchanged; `formatMonth` takes year/month from the zone.

- [ ] Step 1: failing tests (TZ pinned `America/New_York`): `useWeek(anchor, { timeZone: 'Europe/London' })` days are London midnights, `isToday` uses London's date; `formatTime(2026-12-04T23:30Z, 'en-GB', 'Asia/Kolkata')` = `05:00`; `formatMonth` at `2026-01-01T02:00Z` with `'Asia/Kolkata'` reads January while New York local reads December; unset options produce exactly today's values (existing tests untouched).
- [ ] Step 2–4: FAIL → implement → PASS (`npx vitest run src/calendar`).
- [ ] Step 5: commit `feat(calendar): timeZone option on calendar hooks and formatters (DS-116)`.

### Task 3: `Calendar` renders in the zone

**Files:** Modify `src/components/Calendar/Calendar.tsx` (prop + JSDoc + ops creation + Today/default cursor), `utils.ts` (layout functions take `ops`), `MonthView.tsx`, `WeekView.tsx`, `DayView.tsx`, `HourGrid.tsx` (now line, column dates), `AllDayBand.tsx`, `AgendaView.tsx`, `DayCell.tsx`, `EventChip.tsx`, `TimedEvent.tsx`, `DayActionButton.tsx`, `types.ts` (JSDoc on day-valued fields). Test: `Calendar.timezone.test.tsx` (TZ pinned `America/New_York`), utils tests for the ops-taking layout functions.

- `timeZone?: string` on `CalendarProps`; ops via `getDateOps(timeZone)` memoised on the prop; thread ops through a small internal context (`CalendarDateOpsContext`, default `localOps`) or explicit props — implementer's choice, but layout functions in `utils.ts` take `ops` explicitly (pure, Node-testable).
- Every day-valued output (`onChange`, `onDayClick`, day actions, "+N more") emits `ops.startOfDay(...)` instants; `value`/`defaultValue` read via `ops`.
- [ ] Step 1: failing tests: week view with `timeZone='Europe/London'` while TZ is New York places a `2026-12-04T09:00Z` event at the 09:00 row of Fri 4 Dec and its chip reads 09:00; an event `2026-12-04T23:30Z–2026-12-05T01:00Z` spans London's two days (Review Focus 1); week containing 29 Mar renders 7 correct columns and an event on Sun 29 Mar 10:00 BST (`09:00Z`) sits at row 10 (Review Focus 2); with a mocked now `2026-12-05T03:30Z` (NY 22:30 on the 4th) the today highlight is Sat 5 Dec and the now line is at 03:30 (Review Focus 3); `onDayClick` on 4 Dec emits `2026-12-04T00:00Z`; Kolkata day view places `2026-12-04T03:30Z` at 09:00 (Review Focus 5); invalid zone logs once and renders like unset; month view month label/year from the zone; agenda groups by zone day.
- [ ] Step 2–4: FAIL → implement → PASS (`npx vitest run src/components/Calendar`).
- [ ] Step 5: commit `feat(Calendar): timeZone prop (DS-116)`.

### Task 4: Drag and resize in the zone

**Files:** Modify `src/components/Calendar/useEventDrag.ts` (and callers) to compute proposals with `ops.fromWall` / `ops.wall`; extend `dst.test.tsx` pattern in a new `dst.timezone.test.tsx` (TZ pinned `America/New_York`, prop `Europe/London`) and its mirror (`TZ=Europe/London`, prop `America/New_York`) as a second file.

- [ ] Step 1: failing tests mirroring every case in `dst.test.tsx` against the prop zone's transitions on days when the browser zone has none (Review Focus 4): elapsed duration preserved across spring-forward; no zero-length booking on the skipped hour; no no-op resize; no inflation onto the transition; repeated hour → earlier instant; plus a plain move on a normal day producing the right instant in London.
- [ ] Step 2–4: FAIL → implement → PASS.
- [ ] Step 5: commit `feat(Calendar): zone-aware drag and resize (DS-116)`.

### Task 5: Docs and demo

**Files:** `packages/design-system/docs/components/Calendar.md` (a `timeZone` section: semantics of day-valued Dates and all-day inputs as zone-midnight instants, wall-clock rows on DST days, `formatHour` labels, invalid zone fallback, eocrm-style example `timeZone={displayZone}`), `npm run build:docs`; `packages/playground/src/pages/components/CalendarDemo.tsx` — a zone `Select` (Browser, Europe/London, America/New_York, Asia/Kolkata) applied to the main example with a line showing the browser zone; size budgets only if `npm run size` fails after a fresh build (minimal raise, state amounts).

- [ ] Step 1: `make test && make build-lib && make lint && npm run format:check` from repo root all exit 0.
- [ ] Step 2: commit `docs(Calendar): timeZone docs and demo (DS-116)`.
