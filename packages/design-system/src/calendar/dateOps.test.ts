/**
 * Zone ops are asserted in UTC (`toISOString`) so they hold on any machine.
 * `process.env.TZ` is pinned to New York — a zone whose DST dates differ from
 * London's — before any `Date` is built, so the local path is deterministic
 * and the London cases cannot pass by borrowing the machine's transitions.
 */
process.env.TZ = 'America/New_York';

import * as dm from './dateMath';
import { getDateOps, localOps, zoneOps } from './dateOps';

const iso = (d: Date) => d.toISOString();
const HOUR = 3_600_000;

describe('zoneOps(Europe/London)', () => {
  const ops = zoneOps('Europe/London');

  it('starts the spring-forward day at zone midnight; the day is 23h long', () => {
    const start = ops.startOfDay(new Date('2026-03-29T12:00:00Z'));
    expect(iso(start)).toBe('2026-03-29T00:00:00.000Z');
    expect(ops.addDays(start, 1).getTime() - start.getTime()).toBe(23 * HOUR);
  });

  it('makes the fall-back day 25h long', () => {
    const start = ops.startOfDay(new Date('2026-10-25T12:00:00Z'));
    expect(iso(start)).toBe('2026-10-24T23:00:00.000Z');
    expect(ops.addDays(start, 1).getTime() - start.getTime()).toBe(25 * HOUR);
  });

  it('moves a skipped wall time forward (01:30 → 02:30 BST)', () => {
    const d = ops.fromWall({ year: 2026, month: 2, day: 29, hour: 1, minute: 30 });
    expect(iso(d)).toBe('2026-03-29T01:30:00.000Z');
  });

  it('takes the earlier instant of a repeated wall time', () => {
    const d = ops.fromWall({ year: 2026, month: 9, day: 25, hour: 1, minute: 30 });
    expect(iso(d)).toBe('2026-10-25T00:30:00.000Z');
  });

  it('round-trips date keys across both transitions', () => {
    for (const key of ['2026-03-28', '2026-03-29', '2026-03-30', '2026-10-25', '2026-10-26']) {
      const d = ops.fromDateKey(key);
      expect(ops.toDateKey(d)).toBe(key);
      expect(ops.minutesIntoDay(d)).toBe(0);
    }
    expect(iso(ops.fromDateKey('2026-12-04'))).toBe('2026-12-04T00:00:00.000Z');
  });

  it('clamps addMonths onto a shorter month', () => {
    const jan31 = ops.fromDateKey('2026-01-31');
    expect(ops.toDateKey(ops.addMonths(jan31, 1))).toBe('2026-02-28');
  });

  it('keeps wall time and seconds across a transition in addDays', () => {
    const d = new Date('2026-03-28T10:15:42.500Z'); // 10:15:42.5 GMT
    expect(iso(ops.addDays(d, 1))).toBe('2026-03-29T09:15:42.500Z'); // 10:15:42.5 BST
  });

  it('starts weeks on Monday in the zone', () => {
    // Sunday 29 Mar 2026, 23:30 London = 22:30Z (still Sunday in New York too).
    const start = ops.startOfWeek(new Date('2026-03-29T22:30:00Z'), 1);
    expect(iso(start)).toBe('2026-03-23T00:00:00.000Z');
    expect(ops.wall(start).weekday).toBe(1);
  });

  it('reads the zone date, not the browser date', () => {
    // 02:00Z on 4 Dec = 21:00 on 3 Dec in New York.
    const d = new Date('2026-12-04T02:00:00Z');
    expect(ops.toDateKey(d)).toBe('2026-12-04');
    expect(localOps.toDateKey(d)).toBe('2026-12-03');
    expect(ops.isSameDay(d, new Date('2026-12-04T23:59:00Z'))).toBe(true);
    expect(
      ops.daysBetween(new Date('2026-03-28T12:00:00Z'), new Date('2026-03-30T12:00:00Z')),
    ).toBe(2);
    expect(iso(ops.startOfMonth(d))).toBe('2026-12-01T00:00:00.000Z');
    expect(iso(ops.endOfMonth(d))).toBe('2026-12-31T00:00:00.000Z');
  });

  it('counts the 25h fall-back day as one calendar day', () => {
    const oct25 = ops.fromDateKey('2026-10-25');
    expect(ops.daysBetween(oct25, ops.fromDateKey('2026-10-26'))).toBe(1);
  });
});

describe('zoneOps(America/Santiago) — midnight skipped', () => {
  const ops = zoneOps('America/Santiago');

  it('starts 6 Sep 2026 at its first instant (01:00 -03)', () => {
    const start = ops.startOfDay(new Date('2026-09-06T15:00:00Z'));
    expect(iso(start)).toBe('2026-09-06T04:00:00.000Z');
    expect(ops.fromDateKey('2026-09-06')).toEqual(start);
  });
});

describe('zoneOps(America/New_York) on its own transitions', () => {
  const ops = zoneOps('America/New_York');

  it('has a 23h 8 Mar and a 25h 1 Nov', () => {
    const mar = ops.fromDateKey('2026-03-08');
    const nov = ops.fromDateKey('2026-11-01');
    expect(ops.addDays(mar, 1).getTime() - mar.getTime()).toBe(23 * HOUR);
    expect(ops.addDays(nov, 1).getTime() - nov.getTime()).toBe(25 * HOUR);
  });
});

describe('zoneOps(Asia/Kolkata)', () => {
  const ops = zoneOps('Asia/Kolkata');

  it('handles the +05:30 offset', () => {
    expect(ops.minutesIntoDay(new Date('2026-12-04T00:00:00Z'))).toBe(330);
    expect(iso(ops.startOfDay(new Date('2026-12-04T00:00:00Z')))).toBe('2026-12-03T18:30:00.000Z');
  });
});

describe('zoneOps(Australia/Lord_Howe) — half-hour DST', () => {
  // +10:30 standard, +11:00 summer; 2026 transitions 5 Apr 02:00 → 01:30 and 4 Oct 02:00 → 02:30.
  const ops = zoneOps('Australia/Lord_Howe');
  const wall = (month: number, day: number, hour: number, minute: number) =>
    ops.fromWall({ year: 2026, month, day, hour, minute });

  it('moves a time in the 30-minute gap forward by the gap (02:15 → 02:45)', () => {
    const t = wall(9, 4, 2, 15);
    expect(iso(t)).toBe('2026-10-03T15:45:00.000Z');
    expect(ops.wall(t)).toMatchObject({ hour: 2, minute: 45 });
  });

  it('takes the earlier instant in the 30-minute overlap', () => {
    expect(iso(wall(3, 5, 1, 45))).toBe('2026-04-04T14:45:00.000Z');
  });

  it('makes the spring-forward day 23.5h and the fall-back day 24.5h long', () => {
    const oct = ops.fromDateKey('2026-10-04');
    const apr = ops.fromDateKey('2026-04-05');
    expect(ops.addDays(oct, 1).getTime() - oct.getTime()).toBe(23.5 * HOUR);
    expect(ops.addDays(apr, 1).getTime() - apr.getTime()).toBe(24.5 * HOUR);
  });
});

describe('zoneOps cache', () => {
  it('returns the same ops per zone', () => {
    expect(zoneOps('Europe/London')).toBe(zoneOps('Europe/London'));
  });
});

describe('getDateOps', () => {
  it('returns localOps when no zone is given', () => {
    expect(getDateOps()).toBe(localOps);
    expect(getDateOps('Europe/London').timeZone).toBe('Europe/London');
  });

  it('falls back to localOps and logs once per invalid zone', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(getDateOps('Not/AZone')).toBe(localOps);
    expect(getDateOps('Not/AZone')).toBe(localOps);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain('Not/AZone');
    spy.mockRestore();
  });
});

describe('localOps', () => {
  it('matches dateMath', () => {
    const samples = [
      new Date(2026, 0, 31, 9, 15),
      new Date(2026, 2, 8, 1, 30), // New York spring-forward day
      new Date(2026, 10, 1, 1, 30), // New York fall-back day
      new Date(2026, 11, 4, 23, 59),
    ];
    for (const d of samples) {
      expect(localOps.startOfDay(d)).toEqual(dm.startOfDay(d));
      expect(localOps.addDays(d, 3)).toEqual(dm.addDays(d, 3));
      expect(localOps.addMonths(d, 1)).toEqual(dm.addMonths(d, 1));
      expect(localOps.addWeeks(d, -2)).toEqual(dm.addWeeks(d, -2));
      expect(localOps.startOfWeek(d, 1)).toEqual(dm.startOfWeek(d, 1));
      expect(localOps.startOfMonth(d)).toEqual(dm.startOfMonth(d));
      expect(localOps.endOfMonth(d)).toEqual(dm.endOfMonth(d));
      expect(localOps.toDateKey(d)).toBe(dm.toDateKey(d));
      expect(localOps.fromDateKey(dm.toDateKey(d))).toEqual(dm.fromDateKey(dm.toDateKey(d)));
      expect(localOps.daysBetween(samples[0], d)).toBe(dm.daysBetween(samples[0], d));
      expect(localOps.isSameDay(d, samples[3])).toBe(dm.isSameDay(d, samples[3]));
      expect(localOps.isSameMonth(d, samples[0])).toBe(dm.isSameMonth(d, samples[0]));
      expect(localOps.minutesIntoDay(d)).toBe(d.getHours() * 60 + d.getMinutes());
      expect(localOps.fromWall(localOps.wall(d))).toEqual(d);
    }
  });
});
