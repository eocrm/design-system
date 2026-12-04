/**
 * Hour-grid layout in the browser zone on a fall-back day. `process.env.TZ` is
 * set before any `Date` is built; see `dst.test.tsx`.
 */
process.env.TZ = 'Europe/London';

import type { Day } from '../../calendar/types';
import { layoutEventsForHourGrid } from './utils';

describe('layoutEventsForHourGrid — fall-back day in the browser zone', () => {
  it('keeps an event in the 25th hour when that day is the last column', () => {
    // Mon 19 – Sun 25 Oct 2026; Sunday is 25 hours long.
    const cols: Day[] = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(2026, 9, 19 + i);
      return {
        date,
        dayOfMonth: date.getDate(),
        isCurrentMonth: true,
        isToday: false,
        isWeekend: i >= 5,
        weekday: i,
        key: `2026-10-${19 + i}`,
      };
    });
    const { timedBlocks } = layoutEventsForHourGrid(
      [
        {
          id: 'late',
          title: 'late',
          startsAt: new Date('2026-10-25T23:30:00Z'),
          endsAt: new Date('2026-10-25T23:45:00Z'),
        },
      ],
      cols,
      [0, 24],
    );
    expect(timedBlocks).toMatchObject([{ dayIndex: 6, startMinutes: 1410 }]);
  });
});
