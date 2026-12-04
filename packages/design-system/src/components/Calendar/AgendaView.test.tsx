import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { LocaleProvider } from '../../i18n/LocaleProvider';
import { AgendaView } from './AgendaView';
import type { CalendarEvent } from './types';
import type { Day } from '../../calendar/types';
import { toDateKey } from '../../calendar/dateMath';

function wrap(locale = 'en-US') {
  return ({ children }: { children: ReactNode }) => (
    <LocaleProvider locale={locale}>{children}</LocaleProvider>
  );
}

function makeDay(year: number, monthIndex: number, dayOfMonth: number): Day {
  const date = new Date(year, monthIndex, dayOfMonth);
  return {
    date,
    dayOfMonth: date.getDate(),
    isCurrentMonth: true,
    isToday: false,
    isWeekend: false,
    weekday: 0,
    key: toDateKey(date),
  };
}

// Mon May 18 → Sun May 24, 2026
const WEEK_DAYS: readonly Day[] = [
  makeDay(2026, 4, 18),
  makeDay(2026, 4, 19),
  makeDay(2026, 4, 20),
  makeDay(2026, 4, 21),
  makeDay(2026, 4, 22),
  makeDay(2026, 4, 23),
  makeDay(2026, 4, 24),
];

describe('AgendaView', () => {
  it('renders the empty-state when no events fall in the visible window', () => {
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={[]} />, {
      wrapper: wrap(),
    });
    expect(screen.getByText('No events')).toBeInTheDocument();
  });

  it('groups events under the day they occur on and hides days with no events', () => {
    const events: CalendarEvent[] = [
      {
        id: 'standup',
        title: 'Standup',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
      {
        id: 'planning',
        title: 'Planning',
        startsAt: new Date(2026, 4, 22, 14, 0),
        endsAt: new Date(2026, 4, 22, 15, 30),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    // Only two day headers — Wednesday May 20 and Friday May 22.
    const headers = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(headers.some((t) => /Standup/.test(t))).toBe(true);
    expect(headers.some((t) => /Planning/.test(t))).toBe(true);
    expect(screen.getByText(/Wednesday, May 20/)).toBeInTheDocument();
    expect(screen.getByText(/Friday, May 22/)).toBeInTheDocument();
    expect(screen.queryByText(/Monday, May 18/)).not.toBeInTheDocument();
  });

  it('shows the start time in the gutter for single-day timed events', () => {
    const events: CalendarEvent[] = [
      {
        id: 's',
        title: 'Standup',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    const button = screen.getByRole('button', { name: /Standup/ });
    expect(button.textContent).toMatch(/9:00\s*(AM|am)/);
    // Range form: "9:00 AM – 9:30 AM"
    expect(button.textContent).toMatch(/9:30/);
  });

  it('keeps a timed event ending at midnight on its start day as a timed row (DS-119)', () => {
    const events: CalendarEvent[] = [
      {
        id: 'late',
        title: 'Late call',
        startsAt: new Date(2026, 4, 20, 23, 30),
        endsAt: new Date(2026, 4, 21, 0, 0),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap('en-GB'),
    });
    expect(screen.getAllByRole('button', { name: /Late call/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Late call/ }).textContent).toMatch(/23:30 – 0?0:00/);
    expect(screen.queryByText('All day')).not.toBeInTheDocument();
    expect(screen.queryByText(/21 May/)).not.toBeInTheDocument();
  });

  it('still lists a timed event running past midnight under both days', () => {
    const events: CalendarEvent[] = [
      {
        id: 'late',
        title: 'Late call',
        startsAt: new Date(2026, 4, 20, 23, 30),
        endsAt: new Date(2026, 4, 21, 0, 30),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    expect(screen.getAllByRole('button', { name: /Late call/ })).toHaveLength(2);
  });

  it('shows "All day" for allDay events', () => {
    const events: CalendarEvent[] = [
      {
        id: 'bd',
        title: 'Birthday',
        startsAt: new Date(2026, 4, 20),
        endsAt: new Date(2026, 4, 20),
        allDay: true,
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    expect(screen.getByText('All day')).toBeInTheDocument();
  });

  it('multi-day events appear under every day they span', () => {
    const events: CalendarEvent[] = [
      {
        id: 'conf',
        title: 'Conference',
        startsAt: new Date(2026, 4, 19),
        endsAt: new Date(2026, 4, 21),
        allDay: true,
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    const conferenceButtons = screen.getAllByRole('button', { name: /Conference/ });
    expect(conferenceButtons).toHaveLength(3); // Tue, Wed, Thu
  });

  it('sorts all-day events before timed events within a day', () => {
    const events: CalendarEvent[] = [
      {
        id: 'timed',
        title: 'Timed event',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 10, 0),
      },
      {
        id: 'allday',
        title: 'All-day event',
        startsAt: new Date(2026, 4, 20),
        endsAt: new Date(2026, 4, 20),
        allDay: true,
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    const buttons = screen.getAllByRole('button');
    const allDayIdx = buttons.findIndex((b) => /All-day event/.test(b.textContent ?? ''));
    const timedIdx = buttons.findIndex((b) => /Timed event/.test(b.textContent ?? ''));
    expect(allDayIdx).toBeLessThan(timedIdx);
  });

  it('fires onEventClick when a row is clicked', async () => {
    const onEventClick = vi.fn<(event: CalendarEvent) => void>();
    const events: CalendarEvent[] = [
      {
        id: 'a',
        title: 'Standup',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
    ];
    render(
      <AgendaView
        days={WEEK_DAYS}
        rangeLabel="May 18 – 24, 2026"
        events={events}
        onEventClick={onEventClick}
      />,
      { wrapper: wrap() },
    );
    await userEvent.click(screen.getByRole('button', { name: /Standup/ }));
    expect(onEventClick).toHaveBeenCalledTimes(1);
    expect(onEventClick.mock.calls[0][0].id).toBe('a');
  });

  it('renderEvent receives view-aware context for agenda rows', () => {
    const calls: Array<{ id: string; view: string; asAllDay: boolean; duration: string }> = [];
    const events: CalendarEvent[] = [
      {
        id: 'timed',
        title: 'Standup',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
      {
        id: 'all',
        title: 'Birthday',
        startsAt: new Date(2026, 4, 20),
        endsAt: new Date(2026, 4, 20),
        allDay: true,
      },
    ];
    render(
      <AgendaView
        days={WEEK_DAYS}
        rangeLabel="May 18 – 24, 2026"
        events={events}
        renderEvent={(event, ctx) => {
          calls.push({
            id: event.id,
            view: ctx.view,
            asAllDay: ctx.asAllDay,
            duration: ctx.duration,
          });
          return <span>{event.title}</span>;
        }}
      />,
      { wrapper: wrap() },
    );
    const timed = calls.find((c) => c.id === 'timed');
    const all = calls.find((c) => c.id === 'all');
    expect(timed).toMatchObject({ view: 'agenda', asAllDay: false, duration: '30m' });
    expect(all).toMatchObject({ view: 'agenda', asAllDay: true });
  });

  it('today’s day group carries the todayGroup accent class', () => {
    // Build a 1-day window where the only day is flagged isToday=true.
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const todayDay: Day = {
      date: today,
      dayOfMonth: today.getDate(),
      isCurrentMonth: true,
      isToday: true,
      isWeekend: false,
      weekday: 0,
      key: toDateKey(today),
    };
    const events: CalendarEvent[] = [
      {
        id: 'a',
        title: 'Standup',
        startsAt: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 0),
        endsAt: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 9, 30),
      },
    ];
    render(<AgendaView days={[todayDay]} rangeLabel="Today" events={events} />, {
      wrapper: wrap(),
    });
    const group = screen.getByRole('listitem');
    expect(group.className).toMatch(/todayGroup/);
  });

  it('renders a single-time gutter for events without endsAt', () => {
    const events: CalendarEvent[] = [
      {
        id: 'point',
        title: 'Doorbell',
        startsAt: new Date(2026, 4, 20, 9, 0),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    const button = screen.getByRole('button', { name: /Doorbell/ });
    expect(button.textContent).toMatch(/9:00\s*(AM|am)/);
    // No range en-dash — start only.
    expect(button.textContent).not.toMatch(/–|—/);
  });

  it('exposes day groups as role="listitem" with an h3 day heading', () => {
    const events: CalendarEvent[] = [
      {
        id: 'a',
        title: 'Standup',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
    ];
    render(<AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} />, {
      wrapper: wrap(),
    });
    expect(screen.getByRole('list', { name: 'May 18 – 24, 2026' })).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: /Wednesday, May 20/ }),
    ).toBeInTheDocument();
  });

  it('uses locale-aware day headers (ru-RU has Cyrillic)', () => {
    const events: CalendarEvent[] = [
      {
        id: 'a',
        title: 'Стендап',
        startsAt: new Date(2026, 4, 20, 9, 0),
        endsAt: new Date(2026, 4, 20, 9, 30),
      },
    ];
    render(
      <AgendaView days={WEEK_DAYS} rangeLabel="May 18 – 24, 2026" events={events} locale="ru-RU" />,
      { wrapper: wrap('ru-RU') },
    );
    const headers = document.body.textContent ?? '';
    expect(headers).toMatch(/[Ѐ-ӿ]/);
  });
});

describe('Calendar touch tokens (DS-35)', () => {
  const tokens = readFileSync(resolve(__dirname, 'Calendar.tokens.scss'), 'utf8');
  const mod = readFileSync(resolve(__dirname, 'AgendaView.module.scss'), 'utf8');
  it('defaults --calendar-agenda-row-min-height to its desktop value', () => {
    expect(tokens).toMatch(/--calendar-agenda-row-min-height:\s*auto;/);
  });
  it('re-points --calendar-agenda-row-min-height to size-touch on coarse pointers', () => {
    expect(tokens).toMatch(
      /@media \(pointer: coarse\)[\s\S]*--calendar-agenda-row-min-height:\s*var\(--size-touch\)/,
    );
  });
  it('uses the token in the module', () => {
    expect(mod).toContain('min-block-size: var(--calendar-agenda-row-min-height)');
  });
});

describe('AgendaView dayAction (DS-88)', () => {
  const events: CalendarEvent[] = [
    { id: 'a', title: 'A', startsAt: new Date(2026, 4, 20, 9), endsAt: new Date(2026, 4, 20, 10) },
    { id: 'b', title: 'B', startsAt: new Date(2026, 4, 22, 9), endsAt: new Date(2026, 4, 22, 10) },
  ];
  it('each day heading has an action (view "agenda") and the heading stays an h3', async () => {
    const onActivate = vi.fn();
    render(
      <AgendaView
        days={WEEK_DAYS}
        rangeLabel="x"
        events={events}
        dayAction={{ label: (d) => `Add on ${d.toDateString()}`, onActivate }}
      />,
      { wrapper: wrap() },
    );
    expect(screen.getAllByRole('button', { name: /^Add on / })).toHaveLength(2);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
    expect(
      screen.getByRole('heading', { level: 3, name: /Wednesday, May 20/ }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Add on ' + new Date(2026, 4, 22).toDateString() }),
    );
    expect(onActivate).toHaveBeenCalledWith(new Date(2026, 4, 22), { view: 'agenda' });
  });
});
