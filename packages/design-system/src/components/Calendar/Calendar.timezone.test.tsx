/**
 * `<Calendar timeZone>` wiring. `process.env.TZ` is pinned to New York before
 * any `Date` is built, and the prop names other zones, so a view that kept
 * reading local getters would land on different rows / days and fail.
 */
process.env.TZ = 'America/New_York';

import { fireEvent, render, screen, within } from '@testing-library/react';
import { Calendar, type CalendarProps } from './Calendar';
import type { CalendarEvent } from './types';
import hourGridStyles from './HourGrid.module.scss';

const ROW = 48;

function renderCal(props: Partial<CalendarProps>) {
  return render(
    <Calendar
      locale="en-GB"
      hourRange={[0, 24]}
      hourRowHeight={ROW}
      timeZone="Europe/London"
      {...props}
    />,
  );
}

function ev(id: string, startsAt: string, endsAt: string): CalendarEvent {
  return { id, title: id, startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
}

/** The timed block's button and the header text of the column it sits in. */
function placed(container: HTMLElement, title: string) {
  const block = screen.getByRole('button', { name: new RegExp(title) });
  const columns = [...container.querySelectorAll(`.${hourGridStyles.dayColumn}`)];
  const index = columns.findIndex((c) => c.contains(block));
  const header = screen.getAllByRole('columnheader')[index];
  return { block, header: header.textContent };
}

afterEach(() => vi.useRealTimers());

describe('Calendar timeZone — week view', () => {
  it('places an event at its zone wall-clock row and labels it in the zone', () => {
    const { container } = renderCal({
      view: 'week',
      value: new Date('2026-12-04T12:00:00Z'),
      events: [ev('Standup', '2026-12-04T09:00:00Z', '2026-12-04T10:00:00Z')],
    });
    const { block, header } = placed(container, 'Standup');
    expect(header).toContain('Fri 4');
    expect(block.style.top).toBe(`${9 * ROW}px`);
    expect(block).toHaveTextContent(/\b0?9:00/);
  });

  it('places an event crossing zone midnight (not browser midnight) on the zone day', () => {
    const { container } = renderCal({
      view: 'week',
      value: new Date('2026-12-04T12:00:00Z'),
      events: [
        ev('Late', '2026-12-04T23:30:00Z', '2026-12-05T01:00:00Z'),
        ev('Early', '2026-12-05T04:30:00Z', '2026-12-05T06:00:00Z'),
      ],
    });
    const late = placed(container, 'Late');
    expect(late.header).toContain('Fri 4');
    expect(late.block.style.top).toBe(`${23.5 * ROW}px`);
    const early = placed(container, 'Early');
    expect(early.header).toContain('Sat 5');
    expect(early.block.style.top).toBe(`${4.5 * ROW}px`);
  });

  it.each([
    ['spring forward', '2026-03-29T12:00:00Z', '2026-03-29T09:00:00Z', 'Mon 23', 'Sun 29'],
    ['fall back', '2026-10-25T12:00:00Z', '2026-10-25T10:00:00Z', 'Mon 19', 'Sun 25'],
  ])('renders the %s week as seven zone days with the 10:00 row', (_, value, at, first, last) => {
    const { container } = renderCal({
      view: 'week',
      value: new Date(value),
      events: [ev('Brunch', at, at)],
    });
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toHaveLength(7);
    expect(headers[0]).toContain(first);
    expect(headers[6]).toContain(last);
    const { block, header } = placed(container, 'Brunch');
    expect(header).toContain(last);
    expect(block.style.top).toBe(`${10 * ROW}px`);
  });

  it('highlights the zone today and draws the now line at the zone time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 22:30 Fri 4 Dec in New York; 03:30 Sat 5 Dec in London.
    vi.setSystemTime(new Date('2026-12-05T03:30:00Z'));
    const { container } = renderCal({ view: 'week' });
    const today = screen
      .getAllByRole('columnheader')
      .filter((h) => h.className.includes(hourGridStyles.todayHeader));
    expect(today.map((h) => h.textContent)).toEqual([expect.stringContaining('Sat 5')]);
    const line = container.querySelector<HTMLElement>(`.${hourGridStyles.nowLine}`)!;
    expect(line.style.top).toBe(`${3.5 * ROW}px`);
    const columns = [...container.querySelectorAll(`.${hourGridStyles.dayColumn}`)];
    expect(columns.findIndex((c) => c.contains(line))).toBe(5);
  });

  it('emits zone-midnight instants from day clicks', () => {
    const onDayClick = vi.fn();
    const { container } = renderCal({
      view: 'week',
      value: new Date('2026-12-04T12:00:00Z'),
      onDayClick,
    });
    fireEvent.click(container.querySelectorAll(`.${hourGridStyles.dayColumn}`)[4]);
    expect(onDayClick.mock.calls[0][0].toISOString()).toBe('2026-12-04T00:00:00.000Z');
  });
});

describe('Calendar timeZone — month view', () => {
  it('emits zone midnight from a day cell, the day action and navigation', () => {
    const onDayClick = vi.fn();
    const onChange = vi.fn();
    const onActivate = vi.fn();
    const { container } = renderCal({
      view: 'month',
      defaultValue: new Date('2026-12-04T12:00:00Z'),
      onDayClick,
      onChange,
      dayAction: { label: () => 'Add', onActivate },
    });
    const cell = container.querySelector<HTMLElement>('[data-date-key="2026-12-04"]')!;
    fireEvent.click(cell);
    expect(onDayClick.mock.calls[0][0].toISOString()).toBe('2026-12-04T00:00:00.000Z');
    fireEvent.click(within(cell).getByRole('button', { name: 'Add' }));
    expect(onActivate.mock.calls[0][0].toISOString()).toBe('2026-12-04T00:00:00.000Z');
    fireEvent.click(screen.getByRole('button', { name: /next month/i }));
    expect(onChange.mock.calls[0][0].toISOString()).toBe('2027-01-04T00:00:00.000Z');
  });

  it('emits zone midnight from Enter / Space on a day and from the "+N more" chip', () => {
    const onDayClick = vi.fn();
    const { container } = renderCal({
      view: 'month',
      defaultValue: new Date('2026-12-04T12:00:00Z'),
      maxLanesPerWeek: 1,
      events: [
        ev('a', '2026-12-04T09:00:00Z', '2026-12-04T10:00:00Z'),
        ev('b', '2026-12-04T11:00:00Z', '2026-12-04T12:00:00Z'),
      ],
      onDayClick,
    });
    const cell = container.querySelector<HTMLElement>('[data-date-key="2026-12-04"]')!;
    fireEvent.keyDown(cell, { key: 'Enter' });
    fireEvent.keyDown(cell, { key: ' ' });
    fireEvent.click(screen.getByRole('button', { name: /more/i }));
    expect(onDayClick.mock.calls.map(([d]) => d.toISOString())).toEqual([
      '2026-12-04T00:00:00.000Z',
      '2026-12-04T00:00:00.000Z',
      '2026-12-04T00:00:00.000Z',
    ]);
  });

  it('takes the month label from the zone and spans an event over its zone days', () => {
    // 21:00 31 Dec in New York; 02:00 1 Jan in London.
    const { container } = renderCal({
      view: 'month',
      value: new Date('2027-01-01T02:00:00Z'),
      events: [ev('Party', '2027-01-08T23:30:00Z', '2027-01-09T01:00:00Z')],
    });
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('January 2027');
    // Fri 8 – Sat 9 Jan: columns 5–6 of a Monday-first week.
    const slot = screen
      .getByRole('button', { name: /Party/ })
      .closest<HTMLElement>('[role="presentation"]')!;
    expect(slot.style.gridColumn).toBe('5 / 7');
    expect(container.querySelector('[data-date-key="2027-01-09"]')).not.toBeNull();
  });
});

describe('Calendar timeZone — day and agenda views', () => {
  it('places a Kolkata event at 09:00 (half-hour offset)', () => {
    const { container } = renderCal({
      view: 'day',
      timeZone: 'Asia/Kolkata',
      value: new Date('2026-12-04T06:00:00Z'),
      events: [ev('Call', '2026-12-04T03:30:00Z', '2026-12-04T04:30:00Z')],
    });
    const { block } = placed(container, 'Call');
    expect(block.style.top).toBe(`${9 * ROW}px`);
    expect(block).toHaveTextContent(/\b0?9:00 – 10:00/);
  });

  it('groups agenda rows by zone day', () => {
    renderCal({
      view: 'agenda',
      value: new Date('2026-12-04T12:00:00Z'),
      events: [ev('Night', '2026-12-05T02:00:00Z', '2026-12-05T03:00:00Z')],
    });
    const group = screen.getByRole('listitem');
    expect(within(group).getByRole('heading')).toHaveTextContent('Saturday 5 December');
    expect(group).toHaveTextContent(/0?2:00 – 0?3:00/);
  });
});

describe('Calendar timeZone — invalid zone', () => {
  it('logs once and renders like an unset zone', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = {
      view: 'week' as const,
      value: new Date('2026-12-04T12:00:00Z'),
      events: [ev('Standup', '2026-12-04T09:00:00Z', '2026-12-04T10:00:00Z')],
    };
    const { container, rerender } = renderCal({ ...props, timeZone: 'Not/AZone' });
    rerender(
      <Calendar
        locale="en-GB"
        hourRange={[0, 24]}
        hourRowHeight={ROW}
        {...props}
        timeZone="Not/AZone"
      />,
    );
    expect(error).toHaveBeenCalledTimes(1);
    // 09:00Z is 04:00 in New York, on Fri 4.
    const { block, header } = placed(container, 'Standup');
    expect(header).toContain('Fri 4');
    expect(block.style.top).toBe(`${4 * ROW}px`);
    error.mockRestore();
  });
});
