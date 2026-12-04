import { getDateOps } from './dateOps';

const cache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions,
  requestedZone?: string,
): Intl.DateTimeFormat {
  // An unknown zone falls back to the browser zone (with getDateOps' one-time
  // dev error) instead of letting Intl throw RangeError.
  const timeZone = getDateOps(requestedZone).timeZone;
  const key = `${locale}|${timeZone ?? ''}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(
      locale,
      timeZone === undefined ? options : { ...options, timeZone },
    );
    cache.set(key, f);
  }
  return f;
}

/**
 * "May 2026" / "Май 2026" — capitalized standalone month name + numeric year,
 * without the locale's era suffix.
 *
 * `Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' })` in some
 * locales (notably `ru-RU`) yields "май 2026 г." — lowercase genitive month
 * with an era marker. For calendar headers we want a nominative-cased
 * standalone month, so we format month and year separately and uppercase the
 * first character of the month with locale-aware casing.
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatMonth(date: Date, locale: string, timeZone?: string): string {
  const month = getFormatter(locale, { month: 'long' }, timeZone).format(date);
  const year = getDateOps(timeZone).wall(date).year;
  const capitalized = month.charAt(0).toLocaleUpperCase(locale) + month.slice(1);
  return `${capitalized} ${year}`;
}

/**
 * "Mon" (Intl 'short' weekday).
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatWeekdayShort(date: Date, locale: string, timeZone?: string): string {
  return getFormatter(locale, { weekday: 'short' }, timeZone).format(date);
}

/**
 * "M" (Intl 'narrow' weekday — for tight column headers).
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatWeekdayNarrow(date: Date, locale: string, timeZone?: string): string {
  return getFormatter(locale, { weekday: 'narrow' }, timeZone).format(date);
}

/**
 * "Wed 20"
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatDayShort(date: Date, locale: string, timeZone?: string): string {
  return getFormatter(locale, { weekday: 'short', day: 'numeric' }, timeZone).format(date);
}

/**
 * "Wednesday, May 20"
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatDayLong(date: Date, locale: string, timeZone?: string): string {
  return getFormatter(locale, { weekday: 'long', month: 'long', day: 'numeric' }, timeZone).format(
    date,
  );
}

/**
 * "May 18 – 24, 2026" via Intl.DateTimeFormat#formatRange.
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatRange(from: Date, to: Date, locale: string, timeZone?: string): string {
  return getFormatter(
    locale,
    { year: 'numeric', month: 'long', day: 'numeric' },
    timeZone,
  ).formatRange(from, to);
}

/**
 * "9 AM" / "09:00" — hour only, 12/24-hour determined by locale default.
 *
 * Never takes a zone: the labels are plain clock hours, not instants.
 */
export function formatHour(hour: number, locale: string): string {
  const date = new Date(2000, 0, 1, hour);
  return getFormatter(locale, { hour: 'numeric' }).format(date);
}

/**
 * "9:00 AM" / "09:00" — hour + minute, suitable for event start times.
 * 12/24-hour determined by locale default.
 *
 * `timeZone` is an optional IANA zone name; an invalid one falls back to the browser zone.
 */
export function formatTime(date: Date, locale: string, timeZone?: string): string {
  return getFormatter(locale, { hour: 'numeric', minute: '2-digit' }, timeZone).format(date);
}

/** Test-only helper. Resets the formatter cache between tests. */
export function _resetFormatterCacheForTests(): void {
  cache.clear();
}
