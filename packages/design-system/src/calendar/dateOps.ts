import * as dm from './dateMath';

/** A wall-clock reading in some zone, to the minute. `month` is 0-11. */
export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/**
 * Calendar date operations bound to one time zone. `localOps` is the browser
 * zone (delegates to `./dateMath`); `zoneOps(tz)` computes the same operations
 * on `tz`'s wall clock via `Intl`, without shifting instants.
 */
export interface DateOps {
  /** IANA zone, or `undefined` for the browser zone. */
  readonly timeZone: string | undefined;
  /** Wall-clock reading of `instant`; `weekday` is 0 = Sunday. */
  wall(instant: Date): WallTime & { weekday: number };
  /** Instant of a wall time. Skipped (gap) times move forward; repeated (overlap) times take the earlier instant. */
  fromWall(w: WallTime): Date;
  startOfDay(d: Date): Date;
  /** Adds calendar days, keeping the wall time. */
  addDays(d: Date, n: number): Date;
  /** Adds calendar months, clamping the day (31 Jan + 1 → 28/29 Feb). */
  addMonths(d: Date, n: number): Date;
  addWeeks(d: Date, n: number): Date;
  startOfWeek(d: Date, weekStartsOn: 0 | 1 | 2 | 3 | 4 | 5 | 6): Date;
  startOfMonth(d: Date): Date;
  /** Midnight of the month's last day. */
  endOfMonth(d: Date): Date;
  isSameDay(a: Date, b: Date): boolean;
  isSameMonth(a: Date, b: Date): boolean;
  /** Calendar-day difference, positive when `b` is after `a`. */
  daysBetween(a: Date, b: Date): number;
  /** `'YYYY-MM-DD'` in the zone. */
  toDateKey(d: Date): string;
  /** Zone midnight of a `'YYYY-MM-DD'` key. */
  fromDateKey(key: string): Date;
  /** Wall-clock minutes since the day's 00:00 reading. */
  minutesIntoDay(d: Date): number;
  now(): Date;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** Milliseconds below the minute, so minute-level wall math keeps seconds. */
function subMinute(d: Date): number {
  return ((d.getTime() % MS_PER_MINUTE) + MS_PER_MINUTE) % MS_PER_MINUTE;
}

export const localOps: DateOps = {
  timeZone: undefined,
  wall: (d) => ({
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    weekday: d.getDay(),
  }),
  fromWall: (w) => new Date(w.year, w.month, w.day, w.hour, w.minute),
  startOfDay: dm.startOfDay,
  addDays: dm.addDays,
  addMonths: dm.addMonths,
  addWeeks: dm.addWeeks,
  startOfWeek: dm.startOfWeek,
  startOfMonth: dm.startOfMonth,
  endOfMonth: dm.endOfMonth,
  isSameDay: dm.isSameDay,
  isSameMonth: dm.isSameMonth,
  daysBetween: dm.daysBetween,
  toDateKey: dm.toDateKey,
  fromDateKey: dm.fromDateKey,
  minutesIntoDay: (d) => d.getHours() * 60 + d.getMinutes(),
  now: () => new Date(),
};

function createZoneOps(timeZone: string): DateOps {
  // Throws RangeError for an unknown zone — getDateOps relies on that.
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  });

  function wallTime(instant: Date | number): WallTime {
    const p: Record<string, number> = {};
    for (const part of fmt.formatToParts(instant)) {
      if (part.type !== 'literal') p[part.type] = Number(part.value);
    }
    return { year: p.year, month: p.month - 1, day: p.day, hour: p.hour, minute: p.minute };
  }

  // ponytail: historical limits — Date.UTC maps years 0-99 to 1900-1999 (same
  // as dateMath's `new Date(y, …)`), and Intl wall time is minute-precision, so
  // pre-standard-time LMT offsets with seconds come out up to 59 s off. Upgrade
  // path: setUTCFullYear for small years, and add `second` to the formatter if
  // pre-1900 instants ever matter (or move to Temporal when it ships).
  const wallAsUtc = (w: WallTime) => Date.UTC(w.year, w.month, w.day, w.hour, w.minute);

  /** Zone offset (ms, east positive) in effect at `t`. */
  function offsetAt(t: number): number {
    return wallAsUtc(wallTime(t)) - Math.floor(t / MS_PER_MINUTE) * MS_PER_MINUTE;
  }

  function fromWall(w: WallTime): Date {
    const target = wallAsUtc(w);
    // The offsets either side of any transition near the target.
    const before = target - offsetAt(target - MS_PER_DAY);
    const after = target - offsetAt(target + MS_PER_DAY);
    const valid = [before, after].filter((t) => wallAsUtc(wallTime(t)) === target);
    // Overlap → earlier instant. Gap → neither round-trips; the pre-transition
    // offset lands past the gap by its length (01:30 → 02:30), as JS Date does.
    return new Date(valid.length > 0 ? Math.min(...valid) : before);
  }

  function wall(instant: Date): WallTime & { weekday: number } {
    const w = wallTime(instant);
    return { ...w, weekday: new Date(Date.UTC(w.year, w.month, w.day)).getUTCDay() };
  }

  const midnight = (year: number, month: number, day: number) =>
    fromWall({ year, month, day, hour: 0, minute: 0 });

  function addDays(d: Date, n: number): Date {
    const w = wallTime(d);
    return new Date(fromWall({ ...w, day: w.day + n }).getTime() + subMinute(d));
  }

  return {
    timeZone,
    wall,
    fromWall,
    startOfDay: (d) => {
      const w = wallTime(d);
      return midnight(w.year, w.month, w.day);
    },
    addDays,
    addMonths: (d, n) => {
      const w = wallTime(d);
      const first = new Date(Date.UTC(w.year, w.month + n, 1));
      const year = first.getUTCFullYear();
      const month = first.getUTCMonth();
      const day = Math.min(w.day, daysInMonth(year, month));
      return new Date(fromWall({ ...w, year, month, day }).getTime() + subMinute(d));
    },
    addWeeks: (d, n) => addDays(d, n * 7),
    startOfWeek: (d, weekStartsOn) => {
      const w = wall(d);
      return midnight(w.year, w.month, w.day - ((w.weekday - weekStartsOn + 7) % 7));
    },
    startOfMonth: (d) => {
      const w = wallTime(d);
      return midnight(w.year, w.month, 1);
    },
    endOfMonth: (d) => {
      const w = wallTime(d);
      return midnight(w.year, w.month + 1, 0);
    },
    isSameDay: (a, b) => {
      const x = wallTime(a);
      const y = wallTime(b);
      return x.year === y.year && x.month === y.month && x.day === y.day;
    },
    isSameMonth: (a, b) => {
      const x = wallTime(a);
      const y = wallTime(b);
      return x.year === y.year && x.month === y.month;
    },
    daysBetween: (a, b) => {
      const x = wallTime(a);
      const y = wallTime(b);
      return (Date.UTC(y.year, y.month, y.day) - Date.UTC(x.year, x.month, x.day)) / MS_PER_DAY;
    },
    toDateKey: (d) => {
      const w = wallTime(d);
      return `${pad(w.year, 4)}-${pad(w.month + 1)}-${pad(w.day)}`;
    },
    fromDateKey: (key) => {
      const [yyyy, mm, dd] = key.split('-').map(Number);
      return midnight(yyyy, mm - 1, dd);
    },
    minutesIntoDay: (d) => {
      const w = wallTime(d);
      return w.hour * 60 + w.minute;
    },
    now: () => new Date(),
  };
}

const zoneCache = new Map<string, DateOps>();

/** Date operations on `timeZone`'s wall clock. Cached per zone; throws `RangeError` for an unknown zone. */
export function zoneOps(timeZone: string): DateOps {
  let ops = zoneCache.get(timeZone);
  if (!ops) {
    ops = createZoneOps(timeZone);
    zoneCache.set(timeZone, ops);
  }
  return ops;
}

/** Zone strings already known to be invalid, so the fallback isn't rebuilt (and caught) per call. */
const invalidZones = new Set<string>();

/**
 * Ops for an optional zone: `undefined` → `localOps`. An unknown zone falls
 * back to `localOps` and logs a dev-mode `console.error` once per zone string.
 */
export function getDateOps(timeZone?: string): DateOps {
  if (timeZone === undefined || invalidZones.has(timeZone)) return localOps;
  try {
    return zoneOps(timeZone);
  } catch {
    invalidZones.add(timeZone);
    if (process.env.NODE_ENV !== 'production') {
      console.error(
        `Calendar: unknown timeZone "${timeZone}"; falling back to the browser time zone.`,
      );
    }
    return localOps;
  }
}
