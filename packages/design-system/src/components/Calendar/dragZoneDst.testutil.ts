import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { Calendar, type CalendarProps } from './Calendar';
import type { CalendarEvent } from './types';
import timedEventStyles from './TimedEvent.module.scss';

const ROW = 48;
const H = 3_600_000;
const M = 60_000;

/** The prop zone's 2026 transitions, as instants written out by hand (not derived from `dateOps`). */
export interface ZoneDstCase {
  timeZone: string;
  /** Zone midnight of the spring-forward day. */
  springMidnight: string;
  /** Wall hour that does not exist on the spring-forward day. */
  gapHour: number;
  /** Zone midnight of the fall-back day; its 01:00 hour repeats. */
  fallMidnight: string;
  /** Zone midnight of an ordinary day. */
  normalMidnight: string;
}

/**
 * The `dst.test.tsx` cases against the prop zone's transitions, on days when
 * the pinned browser zone (`process.env.TZ`, set by the caller) has none.
 * Same semantics: a proposal keeps the event's ELAPSED duration.
 */
export function describeZoneDragDst(c: ZoneDstCase) {
  const at = (midnight: string, ms: number) => new Date(new Date(midnight).getTime() + ms);
  const ev = (startsAt: Date, endsAt: Date): CalendarEvent => ({
    id: 'e',
    title: 'Booking',
    startsAt,
    endsAt,
  });

  function renderCal(props: Partial<CalendarProps>) {
    return render(
      createElement(Calendar, {
        locale: 'en-GB',
        view: 'day',
        hourRange: [0, 23],
        hourRowHeight: ROW,
        timeZone: c.timeZone,
        ...props,
      }),
    );
  }

  function drag(target: Element, rows: number) {
    fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 100, clientY: 100 + rows * ROW });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 100, clientY: 100 + rows * ROW });
  }

  function move(midnight: string, event: CalendarEvent, rows: number) {
    const onEventMove = vi.fn();
    renderCal({ value: new Date(midnight), events: [event], onEventMove });
    drag(screen.getByRole('button', { name: /Booking/ }), rows);
    expect(onEventMove).toHaveBeenCalledTimes(1);
    const { startsAt, endsAt } = onEventMove.mock.calls[0][1];
    return { start: startsAt.getTime() as number, end: endsAt.getTime() as number };
  }

  const spring = (ms: number) => at(c.springMidnight, ms);
  const fall = (ms: number) => at(c.fallMidnight, ms);
  const normal = (ms: number) => at(c.normalMidnight, ms);

  describe(`Calendar drag — ${c.timeZone} daylight saving, browser zone ${process.env.TZ}`, () => {
    it('moves to the right instant on an ordinary day', () => {
      const p = move(c.normalMidnight, ev(normal(9 * H), normal(10 * H)), 2);
      expect(p.start).toBe(normal(11 * H).getTime());
      expect(p.end).toBe(normal(12 * H).getTime());
    });

    it('preserves elapsed duration across a spring-forward move', () => {
      // (gap-1):00 → (gap+3):00 wall: four rows, three hours elapsed.
      const p = move(
        c.springMidnight,
        ev(spring((c.gapHour - 1) * H), spring((c.gapHour + 2) * H)),
        5,
      );
      // Dragged 5 rows from (gap-1):00 wall, the start lands on (gap+4):00 wall,
      // which is (gap+3) hours after midnight elapsed.
      expect(p.start).toBe(spring((c.gapHour + 3) * H).getTime());
      expect(p.end - p.start).toBe(3 * H);
    });

    it('moves a drop on the skipped hour forward, never to a zero-length booking', () => {
      const p = move(c.springMidnight, ev(spring(0), spring(H)), c.gapHour);
      // gap:00 does not exist; it lands on (gap+1):00, which is gap hours elapsed.
      expect(p.start).toBe(spring(c.gapHour * H).getTime());
      expect(p.end - p.start).toBe(H);
    });

    it("does not fire a resize whose projection lands back on the event's own end", () => {
      // 00:00 → (gap+1):00. One row up asks for gap:00 — the same instant.
      const onEventResize = vi.fn();
      const { container } = renderCal({
        value: new Date(c.springMidnight),
        events: [ev(spring(0), spring(c.gapHour * H))],
        onEventResize,
      });
      drag(container.querySelector(`.${timedEventStyles.resizeHandle}`)!, -1);
      expect(onEventResize).not.toHaveBeenCalled();
    });

    it('does not inflate a booking dragged onto the transition', () => {
      const p = move(c.springMidnight, ev(spring(0), spring(H)), c.gapHour - 0.25);
      expect(p.start).toBe(spring((c.gapHour - 0.25) * H).getTime());
      expect(p.end - p.start).toBe(H);
    });

    it('takes the earlier instant for a drop in the repeated hour', () => {
      const p = move(c.fallMidnight, ev(fall(0), fall(30 * M)), 1);
      expect(p.start).toBe(fall(H).getTime());
      expect(p.end - p.start).toBe(30 * M);
    });

    it('keeps the wall time when a keyboard move crosses onto the spring-forward day', async () => {
      // Saturday 09:00 → Sunday 09:00 is 23 hours elapsed: Sunday lost an hour.
      const onEventMove = vi.fn();
      renderCal({
        view: 'week',
        weekStartsOn: 1,
        value: spring(-24 * H),
        events: [ev(spring(-15 * H), spring(-14 * H))],
        onEventMove,
      });
      fireEvent.keyDown(screen.getByRole('button', { name: /Booking/ }), {
        key: 'ArrowRight',
        altKey: true,
      });
      const { startsAt, endsAt } = onEventMove.mock.calls[0][1];
      expect(startsAt.getTime()).toBe(spring(8 * H).getTime());
      expect(endsAt.getTime() - startsAt.getTime()).toBe(H);
    });
  });
}

/**
 * Santiago springs forward at 00:00 on 2026-09-06, so that day's first wall
 * time is 01:00. A move to 01:00 must propose the 01:00 instant (04:00Z), not
 * 02:00 — which is what "midnight + 60 minutes" gives.
 */
export function describeSkippedMidnightDrag(timeZone?: string) {
  describe(`Calendar drag — skipped midnight, Santiago, prop zone ${timeZone ?? 'none'}`, () => {
    it('proposes the 01:00 wall instant, not 02:00', () => {
      const onEventMove = vi.fn();
      render(
        createElement(Calendar, {
          locale: 'en-GB',
          view: 'day',
          hourRange: [0, 23],
          hourRowHeight: ROW,
          timeZone,
          value: new Date('2026-09-06T05:00:00Z'),
          events: [
            {
              id: 'e',
              title: 'Booking',
              startsAt: new Date('2026-09-06T04:15:00Z'), // 01:15 wall
              endsAt: new Date('2026-09-06T05:15:00Z'),
            },
          ],
          onEventMove,
        }),
      );
      fireEvent.keyDown(screen.getByRole('button', { name: /Booking/ }), {
        key: 'ArrowUp',
        altKey: true,
      });
      expect(onEventMove).toHaveBeenCalledTimes(1);
      expect(onEventMove.mock.calls[0][1].startsAt.toISOString()).toBe('2026-09-06T04:00:00.000Z');
    });
  });
}
