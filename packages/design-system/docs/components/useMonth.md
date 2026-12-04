# Calendar primitives — `useMonth`, `useWeek`, `useDay`, `useAgenda`

```tsx
const grid = useMonth(cursorDate);
// → { year, month, monthLabel, weekdayLabels, weeks }

const week = useWeek(cursorDate);
// → { weekLabel, days, weekdayLabels }

const { day, dayLabel, dayShortLabel } = useDay(date);

const { days, rangeLabel } = useAgenda(rangeStart, rangeEnd);
```

- Headless. These hooks return data shapes — no rendering. The Calendar UI components (Month/Week/Day/Agenda views) consume them.
- Each hook accepts an optional `options.locale` to override the Context value. `useMonth`, `useWeek`, and `useAgenda` accept `options.weekStartsOn` to override the locale-derived first day (used by `useAgenda` to compute the locale-aware column index for each `Day.weekday`).
- Every hook accepts an optional `options.timeZone` (IANA, e.g. `'Europe/London'`) — pass the same zone you give `<Calendar timeZone>`. Without it, everything follows the browser zone. An unknown zone logs a dev-mode error once and falls back to the browser zone.
- `Day.key` is `'YYYY-MM-DD'` in local time, or in `timeZone` when set — safe React key, comparison handle, and event-lookup index.
- `Day.date` is local midnight, or **zone midnight** when `timeZone` is set (4 Dec in London = `2026-12-04T00:00:00Z`). Read it with the same zone (`Intl.DateTimeFormat` with `timeZone`, or `Day.key` / `Day.dayOfMonth`); local getters like `getDate()` in a browser west of the zone show the previous day. `Day.isToday` and `isCurrentMonth` already follow the zone.
- Pure date math + `Intl` formatters live alongside as utility exports: `addDays`, `startOfWeek`, `formatMonth`, `getFirstDayOfWeek`, etc. Use them if you need to derive labels or do date math outside a component.
- The formatters (`formatMonth`, `formatWeekdayShort`, `formatWeekdayNarrow`, `formatDayShort`, `formatDayLong`, `formatRange`, `formatTime`) take an optional last `timeZone` argument; pass it when formatting zone-built days or event instants. `formatHour(hour, locale)` never takes a zone — it labels plain clock hours, not instants.

## Anti-patterns

- **Don't run the exported date-math helpers on zone-built days.** `addDays`, `startOfDay`, `startOfWeek`, `startOfMonth`, `endOfMonth`, `isSameDay`, `isSameMonth`, `isToday`, `isWeekend`, `daysBetween`, `toDateKey` and `fromDateKey` are **browser-zone only**. On a `Day.date` from a hook called with `timeZone` they read the wrong calendar day near midnight and on DST days. Use the hook's own fields (`key`, `isToday`, `isWeekend`, `dayOfMonth`) instead.
