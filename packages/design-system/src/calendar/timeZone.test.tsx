/**
 * `timeZone` option on the formatters and hooks. `process.env.TZ` is pinned to
 * New York before any `Date` is built so zone results cannot pass by borrowing
 * the machine's zone.
 */
process.env.TZ = 'America/New_York';

import { renderHook } from '@testing-library/react';
import { formatMonth, formatTime } from './formatters';
import { useAgenda } from './useAgenda';
import { useDay } from './useDay';
import { useMonth } from './useMonth';
import { useWeek } from './useWeek';

afterEach(() => vi.useRealTimers());

describe('formatters with timeZone', () => {
  it('formatTime reads the zone wall clock', () => {
    expect(formatTime(new Date('2026-12-04T23:30:00Z'), 'en-GB', 'Asia/Kolkata')).toBe('5:00');
  });

  it('formatMonth takes month and year from the zone', () => {
    const d = new Date('2026-01-01T02:00:00Z');
    expect(formatMonth(d, 'en-US')).toBe('December 2025');
    expect(formatMonth(d, 'en-US', 'Asia/Kolkata')).toBe('January 2026');
  });

  it('an unknown zone formats in the browser zone and logs once instead of throwing', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const d = new Date('2026-12-04T23:30:00Z');
    expect(formatTime(d, 'en-GB', 'Not/AFormatterZone')).toBe(formatTime(d, 'en-GB'));
    expect(formatMonth(d, 'en-US', 'Not/AFormatterZone')).toBe('December 2026');
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

describe('hooks with timeZone', () => {
  it('useWeek days are zone midnights and isToday uses the zone date', () => {
    vi.useFakeTimers();
    // 2026-12-04 21:00 in New York is already 2026-12-05 02:00 in London.
    vi.setSystemTime(new Date('2026-12-05T02:00:00Z'));
    const { result } = renderHook(() =>
      useWeek(new Date('2026-12-04T12:00:00Z'), {
        locale: 'en-GB',
        timeZone: 'Europe/London',
      }),
    );
    const { days } = result.current;
    expect(days[0].date.toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(days.map((d) => d.key)[4]).toBe('2026-12-04');
    expect(days.filter((d) => d.isToday).map((d) => d.key)).toEqual(['2026-12-05']);
  });

  it('useMonth reports the zone month and year', () => {
    const { result } = renderHook(() =>
      useMonth(new Date('2026-01-01T02:00:00Z'), { locale: 'en-US', timeZone: 'Asia/Kolkata' }),
    );
    expect(result.current).toMatchObject({ year: 2026, month: 0, monthLabel: 'January 2026' });
  });

  it('useDay normalizes to the zone midnight', () => {
    const { result } = renderHook(() =>
      useDay(new Date('2026-12-04T23:30:00Z'), { locale: 'en-US', timeZone: 'Asia/Kolkata' }),
    );
    expect(result.current.day.key).toBe('2026-12-05');
    expect(result.current.day.date.toISOString()).toBe('2026-12-04T18:30:00.000Z');
    expect(result.current.day.weekday).toBe(6);
  });

  it('useAgenda counts days in the zone', () => {
    const { result } = renderHook(() =>
      useAgenda(new Date('2026-12-04T23:30:00Z'), new Date('2026-12-06T10:00:00Z'), {
        locale: 'en-US',
        timeZone: 'Asia/Kolkata',
      }),
    );
    expect(result.current.days.map((d) => d.key)).toEqual(['2026-12-05', '2026-12-06']);
  });
});
