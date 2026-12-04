import { useMemo } from 'react';
import { useLocale } from '../i18n/useLocale';
import { getDateOps } from './dateOps';
import { formatRange, formatWeekdayShort } from './formatters';
import { getFirstDayOfWeek, getWeekendDays } from './weekInfo';
import type { Day, Week } from './types';

/** Options for {@link useWeek}. */
export interface UseWeekOptions {
  /** Override the active locale. */
  locale?: string;
  /** Override the first day of the week. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /**
   * IANA time zone (e.g. `'Europe/London'`). Day `Date`s become zone-midnight
   * instants and labels read the zone's wall clock. Defaults to the browser zone.
   */
  timeZone?: string;
}

/** Result shape returned by {@link useWeek}. */
export interface WeekResult {
  /** Localized range label, e.g., "May 18 – 24, 2026". */
  weekLabel: string;
  /** Seven days starting from the locale-determined (or overridden) week start. */
  days: Week;
  /** Length 7, display order. */
  weekdayLabels: readonly string[];
}

/**
 * Returns the 7-day week containing `anchor`, starting from the locale's
 * first-day-of-week. Useful for the future `<WeekView>` (7 columns × 24 hours).
 */
export function useWeek(anchor: Date, options: UseWeekOptions = {}): WeekResult {
  const contextLocale = useLocale();
  const locale = options.locale ?? contextLocale;
  const weekStartsOn = options.weekStartsOn ?? getFirstDayOfWeek(locale);
  const { timeZone } = options;

  return useMemo(() => {
    const ops = getDateOps(timeZone);
    const zone = ops.timeZone;
    const start = ops.startOfWeek(anchor, weekStartsOn);
    const now = ops.now();
    const weekendDays = getWeekendDays(locale);

    const days: Day[] = [];
    for (let i = 0; i < 7; i++) {
      const date = ops.addDays(start, i);
      const { day, weekday } = ops.wall(date);
      days.push({
        date,
        dayOfMonth: day,
        isCurrentMonth: ops.isSameMonth(date, anchor),
        isToday: ops.isSameDay(date, now),
        isWeekend: (weekendDays as readonly number[]).includes(weekday),
        weekday: i,
        key: ops.toDateKey(date),
      });
    }

    const weekdayLabels = days.map((d) => formatWeekdayShort(d.date, locale, zone));

    return {
      weekLabel: formatRange(start, days[6].date, locale, zone),
      days: days as unknown as Week,
      weekdayLabels,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor.getTime(), locale, weekStartsOn, timeZone]);
}
