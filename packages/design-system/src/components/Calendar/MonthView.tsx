import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import clsx from 'clsx';
import type { Day, MonthGrid } from '../../calendar/types';
import type { DateOps } from '../../calendar/dateOps';
import { useTranslation } from '../../i18n/useTranslation';
import type { CalendarDayAction, CalendarEvent, EventBar, RenderEvent } from './types';
import { layoutEventsForMonth } from './utils';
import { DayCell } from './DayCell';
import { useCalendarDateOps } from './dateOpsContext';
import { EventChip } from './EventChip';
import styles from './MonthView.module.scss';

/** Picks the initial (or re-derived) focused cell key for a given grid + cursor. */
function pickInitialFocusKey(grid: MonthGrid, cursor: Date, ops: DateOps): string {
  const allDays = grid.weeks.flat();
  // Prefer the cursor's own day if it's in the grid and in the current month.
  const cursorDay = allDays.find((d) => ops.isSameDay(d.date, cursor));
  if (cursorDay) return cursorDay.key;
  const today = allDays.find((d) => d.isToday && d.isCurrentMonth);
  const first = allDays.find((d) => d.isCurrentMonth);
  return (today ?? first ?? allDays[0]).key;
}

export interface MonthViewProps {
  /** The month grid produced by `useMonth`. */
  grid: MonthGrid;
  /** Events to lay out across the grid. */
  events: readonly CalendarEvent[];
  /** Maximum number of lane rows shown per week before "+N more" overflow. */
  maxLanesPerWeek: number;
  /** Currently navigated cursor — used to find the initial focused cell. */
  cursor: Date;
  /** Fires when the user navigates to a different month (via PageUp/PageDown). */
  onChange?: (date: Date) => void;
  /** Fires when a day cell (or its "+N more" chip) is clicked, or Enter/Space is pressed on it. */
  onDayClick?: (date: Date) => void;
  /** Per-day action button rendered in each cell. See `CalendarDayAction`. */
  dayAction?: CalendarDayAction;
  /** Fires when an event chip is clicked. */
  onEventClick?: (event: CalendarEvent) => void;
  /** Optional custom event renderer. See `RenderEvent` in `types.ts`. */
  renderEvent?: RenderEvent;
}

/**
 * Internal: the month grid renderer. Consumes a `MonthGrid` from `useMonth`,
 * computes event bar placement via `layoutEventsForMonth`, and renders the
 * weekday header + week rows. Implements WAI-ARIA grid keyboard navigation
 * (arrow keys, Home/End, PageUp/PageDown, Enter/Space).
 *
 * @remarks
 * **When NOT to use:** Do not render `MonthView` directly in application code —
 * use the `Calendar` shell component which owns the `useMonth` state and the
 * month navigation header. `MonthView` is a pure renderer with no month
 * navigation state of its own.
 *
 * @example
 * ```tsx
 * // Inside a parent that owns the anchor date:
 * const grid = useMonth(anchor);
 * <MonthView
 *   grid={grid}
 *   events={events}
 *   maxLanesPerWeek={3}
 *   cursor={anchor}
 *   onChange={setAnchor}
 *   onDayClick={handleDayClick}
 *   onEventClick={handleEventClick}
 * />
 * ```
 */
export function MonthView({
  grid,
  events,
  maxLanesPerWeek,
  cursor,
  onChange,
  onDayClick,
  dayAction,
  onEventClick,
  renderEvent,
}: MonthViewProps) {
  const t = useTranslation();
  const moreEventsLabel = (count: number) => t('calendar.moreEvents', { count });
  const ops = useCalendarDateOps();
  const layout = useMemo(
    () => layoutEventsForMonth(events, grid.weeks, maxLanesPerWeek, ops),
    [events, grid.weeks, maxLanesPerWeek, ops],
  );

  const [focusedKey, setFocusedKey] = useState<string>(() =>
    pickInitialFocusKey(grid, cursor, ops),
  );

  // Re-sync focusedKey when the grid changes (e.g. after Prev/Next/Today nav).
  // Preserve the existing key if it still exists in the new grid; re-derive only
  // when the old key is no longer present (month changed).
  useEffect(() => {
    setFocusedKey((prev) => {
      const allKeys = new Set(grid.weeks.flat().map((d) => d.key));
      if (allKeys.has(prev)) return prev;
      return pickInitialFocusKey(grid, cursor, ops);
    });
  }, [grid, cursor, ops]);

  const barsByWeekLane = useMemo(() => {
    const map = new Map<number, Map<number, EventBar[]>>();
    for (const bar of layout.bars) {
      let weekMap = map.get(bar.weekIndex);
      if (!weekMap) {
        weekMap = new Map();
        map.set(bar.weekIndex, weekMap);
      }
      let laneArr = weekMap.get(bar.lane);
      if (!laneArr) {
        laneArr = [];
        weekMap.set(bar.lane, laneArr);
      }
      laneArr.push(bar);
    }
    return map;
  }, [layout.bars]);

  const weekStartsOn = ops.wall(grid.weeks[0][0].date).weekday as 0 | 1 | 2 | 3 | 4 | 5 | 6;

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>, date: Date) => {
      let nextDate: Date | null = null;
      let monthChange = false;

      switch (e.key) {
        case 'ArrowLeft':
          nextDate = ops.addDays(date, -1);
          break;
        case 'ArrowRight':
          nextDate = ops.addDays(date, 1);
          break;
        case 'ArrowUp':
          nextDate = ops.addDays(date, -7);
          break;
        case 'ArrowDown':
          nextDate = ops.addDays(date, 7);
          break;
        case 'Home':
          nextDate = ops.startOfWeek(date, weekStartsOn);
          break;
        case 'End': {
          const ws = ops.startOfWeek(date, weekStartsOn);
          nextDate = ops.addDays(ws, 6);
          break;
        }
        case 'PageUp':
          nextDate = ops.addMonths(date, -1);
          monthChange = true;
          break;
        case 'PageDown':
          nextDate = ops.addMonths(date, 1);
          monthChange = true;
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          onDayClick?.(date);
          return;
        default:
          return;
      }

      if (nextDate) {
        e.preventDefault();
        if (monthChange) {
          onChange?.(nextDate);
          // Don't try to focus a cell — the cursor will change and the grid will re-render.
          return;
        }
        const allDays = grid.weeks.flat();
        const exactMatch = allDays.find((d) => ops.isSameDay(d.date, nextDate!));
        if (exactMatch) {
          setFocusedKey(exactMatch.key);
          requestAnimationFrame(() => {
            const el = document.querySelector(`[data-date-key="${exactMatch.key}"]`);
            if (el instanceof HTMLElement) el.focus();
          });
        } else {
          // Arrow nav went off the visible grid — ask the consumer to scroll the cursor.
          onChange?.(nextDate);
        }
      }
    },
    [grid.weeks, onChange, onDayClick, weekStartsOn, ops],
  );

  // DS-88: the DayCell only covers the day-number row (events sit in the lanes
  // below), so `dayAction`'s hover reveal tracks which column the pointer is
  // over across the whole week row, event bars included.
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const trackHover = (e: PointerEvent<HTMLDivElement>, week: readonly Day[]) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    let col = Math.floor(((e.clientX - r.left) / r.width) * 7);
    if (getComputedStyle(e.currentTarget).direction === 'rtl') col = 6 - col;
    setHoveredKey(week[Math.min(6, Math.max(0, col))]?.key ?? null);
  };

  return (
    <div role="grid" aria-label={grid.monthLabel} aria-readonly="true" className={styles.grid}>
      <div role="row" className={styles.weekdayHeader}>
        {grid.weekdayLabels.map((label, i) => (
          <div key={i} role="columnheader" className={styles.weekdayLabel}>
            {label}
          </div>
        ))}
      </div>

      {grid.weeks.map((week, weekIndex) => {
        const weekBars = barsByWeekLane.get(weekIndex);
        const laneCount = weekBars
          ? Math.min(maxLanesPerWeek, Math.max(...weekBars.keys()) + 1)
          : 0;
        const hasHidden = week.some((d) => (layout.hiddenCounts.get(d.key) ?? 0) > 0);
        return (
          <div
            key={weekIndex}
            className={styles.week}
            onPointerMove={dayAction ? (e) => trackHover(e, week) : undefined}
            onPointerLeave={dayAction ? () => setHoveredKey(null) : undefined}
          >
            {/* Background day-column layers — span all rows in the week's grid.
                `span 99` covers implicit lane rows; `-1` would only reach the
                end of the explicit grid (row 1), leaving events visually outside
                the column. */}
            {week.map((day, i) => (
              <div
                key={`bg-${day.key}`}
                aria-hidden="true"
                className={clsx(
                  styles.dayColumn,
                  day.isToday && styles.dayColumnToday,
                  day.isWeekend && styles.dayColumnWeekend,
                )}
                style={{ gridColumn: i + 1, gridRow: '1 / span 99' }}
              />
            ))}
            {/* ARIA row of day cells — `display: contents` flattens this wrapper
                so each DayCell becomes a direct grid item of `.week`. */}
            <div role="row" className={styles.dayRow}>
              {week.map((day, i) => (
                <DayCell
                  key={day.key}
                  day={day}
                  isFocused={day.key === focusedKey}
                  onDayClick={onDayClick}
                  dayAction={dayAction}
                  isHovered={day.key === hoveredKey}
                  onKeyDown={handleKeyDown}
                  style={{ gridColumn: i + 1, gridRow: 1 }}
                />
              ))}
            </div>
            {/* Event bars in lane rows (rows 2..laneCount+1) */}
            {Array.from({ length: laneCount }).flatMap((_, lane) => {
              const laneBars = weekBars?.get(lane) ?? [];
              return laneBars.map((bar) => (
                <div
                  key={bar.event.id}
                  role="presentation"
                  className={styles.barSlot}
                  style={{
                    gridRow: lane + 2,
                    gridColumn: `${bar.startCol} / ${bar.endCol + 1}`,
                  }}
                >
                  <EventChip
                    event={bar.event}
                    continuesLeft={bar.continuesLeft}
                    continuesRight={bar.continuesRight}
                    view="month"
                    renderEvent={renderEvent}
                    onClick={(ev) => onEventClick?.(ev)}
                  />
                </div>
              ));
            })}
            {/* "+N more" overflow chips — placed at the row right after the
                last visible lane, in each affected day's column. Click fires
                `onDayClick(date)` so the consumer can open their own detail
                UI (popover, modal, drawer) — Calendar stays read-only. */}
            {hasHidden &&
              week.map((day, i) => {
                const hiddenCount = layout.hiddenCounts.get(day.key) ?? 0;
                if (hiddenCount === 0) return null;
                return (
                  <div
                    key={`more-${day.key}`}
                    className={styles.moreChipWrapper}
                    style={{ gridColumn: i + 1, gridRow: laneCount + 2 }}
                  >
                    <button
                      type="button"
                      className={styles.moreChip}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDayClick?.(day.date);
                      }}
                      aria-label={moreEventsLabel(hiddenCount)}
                    >
                      {t('calendar.moreEventsShort', { count: hiddenCount })}
                    </button>
                  </div>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}
