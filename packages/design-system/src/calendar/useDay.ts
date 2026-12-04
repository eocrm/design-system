import { useMemo } from 'react';
import { useLocale } from '../i18n/useLocale';
import { getDateOps } from './dateOps';
import { formatDayLong, formatDayShort } from './formatters';
import { getFirstDayOfWeek, getWeekendDays } from './weekInfo';
import type { Day } from './types';

/** Options for {@link useDay}. */
export interface UseDayOptions {
  /** Override the active locale. */
  locale?: string;
  /**
   * IANA time zone (e.g. `'Europe/London'`). Day `Date`s become zone-midnight
   * instants and labels read the zone's wall clock. Defaults to the browser zone.
   */
  timeZone?: string;
}

/** Result shape returned by {@link useDay}. */
export interface DayResult {
  day: Day;
  /** "Wednesday, May 20" */
  dayLabel: string;
  /** "Wed 20" */
  dayShortLabel: string;
}

/**
 * Returns the canonical `Day` for `date` plus localized labels. Used by
 * the future `<DayView>` (1 column × 24 hours).
 */
export function useDay(date: Date, options: UseDayOptions = {}): DayResult {
  const contextLocale = useLocale();
  const locale = options.locale ?? contextLocale;
  const { timeZone } = options;

  return useMemo(() => {
    const ops = getDateOps(timeZone);
    const zone = ops.timeZone;
    const normalized = ops.startOfDay(date);
    const wallDay = ops.wall(normalized);
    const weekendDays = getWeekendDays(locale);
    const weekStartsOn = getFirstDayOfWeek(locale);
    const day: Day = {
      date: normalized,
      dayOfMonth: wallDay.day,
      isCurrentMonth: true,
      isToday: ops.isSameDay(normalized, ops.now()),
      isWeekend: (weekendDays as readonly number[]).includes(wallDay.weekday),
      weekday: (wallDay.weekday - weekStartsOn + 7) % 7,
      key: ops.toDateKey(normalized),
    };
    return {
      day,
      dayLabel: formatDayLong(normalized, locale, zone),
      dayShortLabel: formatDayShort(normalized, locale, zone),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date.getTime(), locale, timeZone]);
}
