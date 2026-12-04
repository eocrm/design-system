/**
 * Layout functions on a zone's wall clock. `process.env.TZ` is pinned to New
 * York before any `Date` is built, so a layout that silently used local getters
 * would land on different rows / days and fail.
 */
process.env.TZ = 'America/New_York';

import { localOps, zoneOps, type DateOps } from '../../calendar/dateOps';
import type { Day, Week } from '../../calendar/types';
import type { CalendarEvent } from './types';
import { buildDayGroups } from './AgendaView';
import {
  formatEventDuration,
  layoutBackgroundIntervals,
  layoutEventsForHourGrid,
  layoutEventsForMonth,
  needsUnassignedColumn,
} from './utils';

const london = zoneOps('Europe/London');
const kolkata = zoneOps('Asia/Kolkata');
// 2026-09-06 00:00 does not exist in Santiago: clocks jump 00:00 → 01:00.
const santiago = zoneOps('America/Santiago');

const FULL_DAY: [number, number] = [0, 24];

function days(ops: DateOps, fromKey: string, count: number): Day[] {
  const start = ops.fromDateKey(fromKey);
  return Array.from({ length: count }, (_, i) => {
    const date = ops.addDays(start, i);
    const { day, weekday } = ops.wall(date);
    return {
      date,
      dayOfMonth: day,
      isCurrentMonth: true,
      isToday: false,
      isWeekend: weekday === 0 || weekday === 6,
      weekday: i % 7,
      key: ops.toDateKey(date),
    };
  });
}

function timed(id: string, startsAt: string, endsAt: string): CalendarEvent {
  return { id, title: id, startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
}

describe('layoutEventsForHourGrid in a zone', () => {
  it('places an event at its zone wall-clock minutes in the zone day column', () => {
    // Mon 30 Nov – Sun 6 Dec. 09:00Z is 09:00 in London (04:00 in New York).
    const cols = days(london, '2026-11-30', 7);
    const { timedBlocks } = layoutEventsForHourGrid(
      [timed('a', '2026-12-04T09:00:00Z', '2026-12-04T10:00:00Z')],
      cols,
      FULL_DAY,
      london,
    );
    expect(timedBlocks).toMatchObject([{ dayIndex: 4, startMinutes: 540, endMinutes: 600 }]);
  });

  it('splits by zone midnight, not browser midnight', () => {
    const cols = days(london, '2026-11-30', 7);
    const { timedBlocks } = layoutEventsForHourGrid(
      [
        // London Fri 23:30 → Sat 01:00 (New York: all on Fri evening).
        timed('cross-zone', '2026-12-04T23:30:00Z', '2026-12-05T01:00:00Z'),
        // London Sat 04:30–06:00 (New York: Fri 23:30 → Sat 01:00).
        timed('cross-local', '2026-12-05T04:30:00Z', '2026-12-05T06:00:00Z'),
      ],
      cols,
      FULL_DAY,
      london,
    );
    const byId = Object.fromEntries(timedBlocks.map((b) => [b.event.id, b]));
    expect(byId['cross-zone']).toMatchObject({ dayIndex: 4, startMinutes: 1410, endMinutes: 1440 });
    expect(byId['cross-local']).toMatchObject({ dayIndex: 5, startMinutes: 270, endMinutes: 360 });
  });

  it('keeps wall-clock rows across both London transitions', () => {
    // Mon 23 – Sun 29 Mar (spring forward Sun 29) and Mon 19 – Sun 25 Oct (fall back Sun 25).
    const spring = layoutEventsForHourGrid(
      [timed('s', '2026-03-29T09:00:00Z', '2026-03-29T10:00:00Z')],
      days(london, '2026-03-23', 7),
      FULL_DAY,
      london,
    );
    expect(spring.timedBlocks).toMatchObject([{ dayIndex: 6, startMinutes: 600 }]);
    const autumn = layoutEventsForHourGrid(
      [timed('f', '2026-10-25T10:00:00Z', '2026-10-25T11:00:00Z')],
      days(london, '2026-10-19', 7),
      FULL_DAY,
      london,
    );
    expect(autumn.timedBlocks).toMatchObject([{ dayIndex: 6, startMinutes: 600 }]);
  });

  it('keeps an event in the 25th hour of a fall-back day when that day is the last column', () => {
    // Sun 25 Oct is 25 hours long in London; 23:30 GMT is its last half hour.
    const { timedBlocks } = layoutEventsForHourGrid(
      [timed('late', '2026-10-25T23:30:00Z', '2026-10-25T23:45:00Z')],
      days(london, '2026-10-19', 7),
      FULL_DAY,
      london,
    );
    expect(timedBlocks).toMatchObject([{ dayIndex: 6, startMinutes: 1410 }]);
  });

  it('uses half-hour offsets (Kolkata 03:30Z → 09:00)', () => {
    const { timedBlocks } = layoutEventsForHourGrid(
      [timed('k', '2026-12-04T03:30:00Z', '2026-12-04T04:30:00Z')],
      days(kolkata, '2026-12-04', 1),
      FULL_DAY,
      kolkata,
    );
    expect(timedBlocks).toMatchObject([{ dayIndex: 0, startMinutes: 540, endMinutes: 600 }]);
  });

  it('puts 01:00 on a skipped-midnight day on the 01:00 row', () => {
    // 01:00 -03 on 6 Sep is 04:00Z.
    const { timedBlocks } = layoutEventsForHourGrid(
      [timed('cl', '2026-09-06T04:00:00Z', '2026-09-06T05:00:00Z')],
      days(santiago, '2026-09-06', 1),
      FULL_DAY,
      santiago,
    );
    expect(timedBlocks).toMatchObject([{ dayIndex: 0, startMinutes: 60, endMinutes: 120 }]);
  });

  it('reads all-day events as the zone date containing the instant', () => {
    // Zone midnight of 4 Dec in London is 3 Dec 19:00 in New York.
    const { allDayBars } = layoutEventsForHourGrid(
      [
        {
          id: 'ad',
          title: 'ad',
          startsAt: new Date('2026-12-04T00:00:00Z'),
          endsAt: new Date('2026-12-05T00:00:00Z'),
          allDay: true,
        },
      ],
      days(london, '2026-11-30', 7),
      FULL_DAY,
      london,
    );
    expect(allDayBars).toMatchObject([{ startCol: 4, endCol: 5 }]);
  });
});

describe('layoutEventsForMonth in a zone', () => {
  it('spans the zone days an event covers', () => {
    const grid = days(london, '2026-11-30', 7);
    const { bars } = layoutEventsForMonth(
      [timed('x', '2026-12-04T23:30:00Z', '2026-12-05T01:00:00Z')],
      [grid as unknown as Week],
      3,
      london,
    );
    expect(bars).toMatchObject([{ startCol: 5, endCol: 6 }]);
  });

  it('keys hidden counts by zone date', () => {
    const grid = days(london, '2026-11-30', 7);
    const { hiddenCounts } = layoutEventsForMonth(
      [timed('a', '2026-12-05T01:00:00Z', '2026-12-05T02:00:00Z')],
      [grid as unknown as Week],
      0,
      london,
    );
    expect([...hiddenCounts]).toEqual([['2026-12-05', 1]]);
  });
});

describe('timed events ending at zone midnight (DS-119)', () => {
  // London Fri 4 Dec 23:30 → Sat 00:00 (New York: Fri 18:30–19:00, one day either way).
  const late = timed('late', '2026-12-04T23:30:00Z', '2026-12-05T00:00:00Z');
  // New York Fri 23:30 → Sat 00:00 is 04:30Z–05:00Z: London Sat, a single day too.
  const lateLocal = timed('ny', '2026-12-05T04:30:00Z', '2026-12-05T05:00:00Z');

  it('agenda: a timed row on its zone start day only', () => {
    const grid = days(london, '2026-11-30', 7);
    const groups = buildDayGroups(grid, [late], london);
    expect(groups.map((g) => g.day.key)).toEqual(['2026-12-04']);
    expect(groups[0].rows).toMatchObject([{ isAllDay: false, duration: '30m' }]);
  });

  it('month: one zone day, no spill', () => {
    const grid = days(london, '2026-11-30', 7);
    const { bars } = layoutEventsForMonth([late], [grid as unknown as Week], 3, london);
    expect(bars).toMatchObject([{ startCol: 5, endCol: 5, continuesRight: false }]);
  });

  it('local clock (no timeZone): browser-midnight end stays on its start day', () => {
    const grid = days(localOps, '2026-11-30', 7);
    const groups = buildDayGroups(grid, [lateLocal], localOps);
    expect(groups.map((g) => g.day.key)).toEqual(['2026-12-04']);
    expect(groups[0].rows).toMatchObject([{ isAllDay: false }]);
    const { bars } = layoutEventsForMonth([lateLocal], [grid as unknown as Week], 3, localOps);
    expect(bars).toMatchObject([{ startCol: 5, endCol: 5 }]);
  });
});

describe('layoutBackgroundIntervals in a zone', () => {
  it('clips to zone days and measures wall-clock minutes', () => {
    const blocks = layoutBackgroundIntervals(
      [{ startsAt: new Date('2026-12-04T22:00:00Z'), endsAt: new Date('2026-12-05T02:00:00Z') }],
      days(london, '2026-12-04', 2),
      FULL_DAY,
      london,
    );
    expect(blocks).toMatchObject([
      { dayIndex: 0, startMinutes: 1320, endMinutes: 1440 },
      { dayIndex: 1, startMinutes: 0, endMinutes: 120 },
    ]);
  });

  it('starts a skipped-midnight day at its first real minute (01:00)', () => {
    const cols = days(santiago, '2026-09-06', 1);
    const blocks = layoutBackgroundIntervals(
      [{ startsAt: new Date('2026-09-05T12:00:00Z'), endsAt: new Date('2026-09-07T12:00:00Z') }],
      cols,
      FULL_DAY,
      santiago,
    );
    expect(blocks).toMatchObject([{ dayIndex: 0, startMinutes: 60, endMinutes: 1440 }]);
  });
});

describe('needsUnassignedColumn / formatEventDuration in a zone', () => {
  it('matches a timed event to its zone start day', () => {
    const fri = london.fromDateKey('2026-12-04');
    // Noon Fri in London; Fri 4 Dec's zone midnight is Thu 3 Dec in New York.
    const noon = [timed('n', '2026-12-04T12:00:00Z', '2026-12-04T13:00:00Z')];
    expect(needsUnassignedColumn(noon, fri, new Set(), london)).toBe(true);
    expect(needsUnassignedColumn(noon, london.addDays(fri, 1), new Set(), london)).toBe(false);
  });

  it('counts all-day spans in zone days', () => {
    // 03:00Z–22:00Z is all 4 Dec in London, but 3 Dec 22:00 → 4 Dec 17:00 in New York.
    expect(
      formatEventDuration(
        new Date('2026-12-04T03:00:00Z'),
        new Date('2026-12-04T22:00:00Z'),
        true,
        london,
      ),
    ).toBe('1d');
  });
});

describe('zone layouts skip events outside the view cheaply', () => {
  // Growth, not wall-clock (see RichText fromHtml.test.ts): 4× the events must
  // cost well under 16× the time. Best of 3 per size; a slow runner gets 30 s.
  const SLOW_RUNNER_MS = 30_000;
  const best = (f: () => unknown): number => {
    let ms = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      f();
      ms = Math.min(ms, performance.now() - t0);
    }
    return ms;
  };
  const scalesLinearly = (make: (n: number) => () => unknown) => {
    make(2000)(); // warm-up (JIT)
    const small = best(make(5000));
    const large = best(make(20000));
    expect(large / Math.max(small, 1)).toBeLessThan(8);
  };

  // 20 events in Dec 2026, the rest spread over 2020–2025 (outside the view).
  const viewStart = Date.parse('2026-11-30T00:00:00Z');
  const events = (n: number): CalendarEvent[] =>
    Array.from({ length: n }, (_, i) => {
      const t =
        i < 20
          ? viewStart + i * 3_600_000 * 30
          : Date.parse('2020-01-01T00:00:00Z') + i * 9_000_000;
      return {
        id: `e${i}`,
        title: 'e',
        startsAt: new Date(t),
        endsAt: new Date(t + 3_600_000),
        allDay: i % 3 === 0,
      };
    });
  const grid = days(london, '2026-11-30', 42);
  const weeks = Array.from({ length: 6 }, (_, w) =>
    grid.slice(w * 7, w * 7 + 7),
  ) as unknown as Week[];

  it(
    'month layout',
    () => {
      scalesLinearly((n) => {
        const evs = events(n);
        return () => layoutEventsForMonth(evs, weeks, 3, london);
      });
      // Only the in-view events are normalized: zone `startOfDay` calls don't grow with n.
      let calls = 0;
      const counted: DateOps = { ...london, startOfDay: (d) => (calls++, london.startOfDay(d)) };
      layoutEventsForMonth(events(20000), weeks, 3, counted);
      expect(calls).toBeLessThan(200);
    },
    SLOW_RUNNER_MS,
  );

  it(
    'agenda grouping',
    () => {
      scalesLinearly((n) => {
        const evs = events(n);
        return () => buildDayGroups(grid, evs, london);
      });
      let calls = 0;
      const counted: DateOps = { ...london, startOfDay: (d) => (calls++, london.startOfDay(d)) };
      buildDayGroups(grid, events(20000), counted);
      expect(calls).toBeLessThan(200);
    },
    SLOW_RUNNER_MS,
  );
});
