import { useMemo } from 'react';
import { useLocale } from '../i18n/useLocale';
import { getDateOps } from './dateOps';
import { formatMonth, formatWeekdayShort } from './formatters';
import { getFirstDayOfWeek, getWeekendDays } from './weekInfo';
import type { Day, MonthGrid, Week } from './types';

/** Options for {@link useMonth}. */
export interface UseMonthOptions {
  /** Override the active locale. Defaults to `useLocale()`. */
  locale?: string;
  /** Override the first day of the week. Defaults to `getFirstDayOfWeek(locale)`. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /**
   * IANA time zone (e.g. `'Europe/London'`). Day `Date`s become zone-midnight
   * instants and labels read the zone's wall clock. Defaults to the browser zone.
   */
  timeZone?: string;
}

/**
 * Returns the month grid containing `anchor`, with leading/trailing days from
 * adjacent months so every week has exactly 7 days. Locale-aware month label,
 * weekday header labels, and first-day-of-week.
 *
 * The result is `useMemo`-stable across re-renders for the same
 * `(anchor.getTime(), locale, weekStartsOn)`.
 */
export function useMonth(anchor: Date, options: UseMonthOptions = {}): MonthGrid {
  const contextLocale = useLocale();
  const locale = options.locale ?? contextLocale;
  const weekStartsOn = options.weekStartsOn ?? getFirstDayOfWeek(locale);
  const { timeZone } = options;

  return useMemo(() => {
    const ops = getDateOps(timeZone);
    const zone = ops.timeZone;
    const anchorMonth = ops.startOfMonth(anchor);
    const gridStart = ops.startOfWeek(anchorMonth, weekStartsOn);
    const now = ops.now();
    const weekendDays = getWeekendDays(locale);

    const weeks: Week[] = [];
    let cursor = gridStart;
    const anchorEnd = ops.endOfMonth(anchor);
    for (let w = 0; w < 6; w++) {
      // Stop if the next week would start entirely after the anchor month.
      if (w > 0 && cursor > anchorEnd) {
        break;
      }
      const week: Day[] = [];
      for (let d = 0; d < 7; d++) {
        const date = new Date(cursor);
        const { day, weekday } = ops.wall(date);
        week.push({
          date,
          dayOfMonth: day,
          isCurrentMonth: ops.isSameMonth(date, anchor),
          isToday: ops.isSameDay(date, now),
          isWeekend: (weekendDays as readonly number[]).includes(weekday),
          weekday: d,
          key: ops.toDateKey(date),
        });
        cursor = ops.addDays(cursor, 1);
      }
      weeks.push(week as unknown as Week);
    }

    const weekdayLabels: string[] = [];
    for (let d = 0; d < 7; d++) {
      weekdayLabels.push(formatWeekdayShort(ops.addDays(gridStart, d), locale, zone));
    }

    const { year, month } = ops.wall(anchor);
    return {
      year,
      month,
      monthLabel: formatMonth(anchor, locale, zone),
      weekdayLabels,
      weeks,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor.getTime(), locale, weekStartsOn, timeZone]);
}
