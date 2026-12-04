import { useMemo } from 'react';
import { useLocale } from '../i18n/useLocale';
import { getDateOps } from './dateOps';
import { formatRange } from './formatters';
import { getFirstDayOfWeek, getWeekendDays } from './weekInfo';
import type { Day } from './types';

/** Options for {@link useAgenda}. */
export interface UseAgendaOptions {
  /** Override the active locale. */
  locale?: string;
  /** Override the first day of the week. Defaults to `getFirstDayOfWeek(locale)`. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /**
   * IANA time zone (e.g. `'Europe/London'`). Day `Date`s become zone-midnight
   * instants and labels read the zone's wall clock. Defaults to the browser zone.
   */
  timeZone?: string;
}

/** Result shape returned by {@link useAgenda}. */
export interface AgendaResult {
  /** One `Day` per calendar day in `[from, to]`, inclusive at both ends. */
  days: readonly Day[];
  /** Localized range label spanning `from` to `to`. */
  rangeLabel: string;
}

/**
 * Returns one `Day` entry per calendar day in `[from, to]` (inclusive at both
 * ends). When `from > to` the result is a single-day agenda for `from` — pass
 * `from <= to` to the hook to get the intended range.
 *
 * Used by `<AgendaView>` (via the `<Calendar>` shell) to group events by day.
 */
export function useAgenda(from: Date, to: Date, options: UseAgendaOptions = {}): AgendaResult {
  const contextLocale = useLocale();
  const locale = options.locale ?? contextLocale;
  const weekStartsOn = options.weekStartsOn ?? getFirstDayOfWeek(locale);
  const { timeZone } = options;

  return useMemo(() => {
    const ops = getDateOps(timeZone);
    const zone = ops.timeZone;
    const start = ops.startOfDay(from);
    const end = ops.startOfDay(to);
    const count = Math.max(0, ops.daysBetween(start, end)) + 1;
    const now = ops.now();
    const weekendDays = getWeekendDays(locale);

    const days: Day[] = [];
    for (let i = 0; i < count; i++) {
      const date = ops.addDays(start, i);
      const { day, weekday } = ops.wall(date);
      days.push({
        date,
        dayOfMonth: day,
        isCurrentMonth: ops.isSameMonth(date, start),
        isToday: ops.isSameDay(date, now),
        isWeekend: (weekendDays as readonly number[]).includes(weekday),
        weekday: (weekday - weekStartsOn + 7) % 7,
        key: ops.toDateKey(date),
      });
    }

    return {
      days,
      rangeLabel: formatRange(start, end, locale, zone),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from.getTime(), to.getTime(), locale, weekStartsOn, timeZone]);
}
