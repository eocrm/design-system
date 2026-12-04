import { useId, useMemo } from 'react';
import { useWeek } from '../../calendar/useWeek';
import { useLocale } from '../../i18n/useLocale';
import { formatWeekdayShort } from '../../calendar/formatters';
import { Cluster } from '../Cluster';
import { useCalendarDateOps } from './dateOpsContext';
import { DayActionButton } from './DayActionButton';
import { AllDayBand } from './AllDayBand';
import { HourGrid, HOUR_GUTTER_WIDTH, type HourGridColumn } from './HourGrid';
import { layoutBackgroundIntervals, layoutEventsForHourGrid } from './utils';
import type {
  CalendarBackgroundInterval,
  CalendarDayAction,
  CalendarDropCandidate,
  CalendarDropResult,
  CalendarEvent,
  CalendarEventMove,
  CalendarEventResize,
  RenderEvent,
} from './types';
import styles from './WeekView.module.scss';

export interface WeekViewProps {
  /** Per-day action rendered in each day header (hidden on coarse pointers). */
  dayAction?: CalendarDayAction;
  /** Navigation cursor — any date in the target week works. */
  cursor: Date;
  /** Events to display across the week. */
  events: readonly CalendarEvent[];
  /** Inclusive start, exclusive end of the visible hour range. */
  hourRange: readonly [number, number];
  /** Pixel height per hour row. */
  hourRowHeight: number;
  /** Override locale (otherwise reads `useLocale()`). */
  locale?: string;
  /** Override locale-derived first day of week (0=Sun..6=Sat). */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /**
   * Availability underlay bands. `resourceId` is ignored (week view has no
   * resource columns), but each interval is still clipped to the column dates
   * it covers — one interval per day to shade a whole week.
   */
  backgroundIntervals?: readonly CalendarBackgroundInterval[];
  /** Fires when a timed-event block or all-day chip is clicked. */
  onEventClick?: (event: CalendarEvent) => void;
  /** Fires when empty hour-grid space inside a day column is clicked, with that column's date. */
  onDayClick?: (date: Date) => void;
  /** Enables drag-to-move (across days as well as within one). */
  onEventMove?: (event: CalendarEvent, next: CalendarEventMove) => CalendarDropResult;
  /** Enables drag-to-resize. */
  onEventResize?: (event: CalendarEvent, next: CalendarEventResize) => CalendarDropResult;
  /** Live veto during a drag. */
  canDropEvent?: (event: CalendarEvent, next: CalendarDropCandidate) => boolean;
  /** Snap granularity for drags, in minutes. */
  dragSnapMinutes?: number;
  /** Optional custom event renderer (see `RenderEvent`). */
  renderEvent?: RenderEvent;
  /** Override the "now" clock for the now-line. For tests; defaults to `new Date()`. */
  now?: Date;
}

/**
 * Internal: 7-day hour grid. Shows the week containing `cursor`, with an
 * AllDayBand above and an HourGrid below.
 *
 * @remarks
 * **When NOT to use:** Do not render `WeekView` directly in application code —
 * use the `Calendar` shell component, which owns view state and navigation
 * and dispatches into `WeekView` when `view === 'week'`.
 */
export function WeekView({
  cursor,
  events,
  hourRange,
  hourRowHeight,
  locale: localeOverride,
  weekStartsOn,
  backgroundIntervals,
  onEventClick,
  onDayClick,
  onEventMove,
  onEventResize,
  canDropEvent,
  dragSnapMinutes,
  renderEvent,
  now,
  dayAction,
}: WeekViewProps) {
  const contextLocale = useLocale();
  const locale = localeOverride ?? contextLocale;
  const ops = useCalendarDateOps();
  const week = useWeek(cursor, { locale, weekStartsOn, timeZone: ops.timeZone });

  const columns: HourGridColumn[] = useMemo(
    () => week.days.map((d) => ({ date: d.date, key: d.key, isWeekend: d.isWeekend })),
    [week.days],
  );

  const layout = useMemo(
    () => layoutEventsForHourGrid(events, columns, hourRange, ops),
    [events, columns, hourRange, ops],
  );

  const backgroundBlocks = useMemo(
    () => layoutBackgroundIntervals(backgroundIntervals ?? [], columns, hourRange, ops),
    [backgroundIntervals, columns, hourRange, ops],
  );

  // The columnheader is named by the date alone, not the action's label.
  const idBase = useId();
  const headerLabelIds = week.days.map((d) => `${idBase}-${d.key}`);
  const headers = week.days.map((d, i) => (
    <Cluster key={d.key} gap="xs" justify="center" align="center">
      <span id={headerLabelIds[i]}>
        {formatWeekdayShort(d.date, locale, ops.timeZone)} <strong>{d.dayOfMonth}</strong>
      </span>
      {dayAction && (
        <DayActionButton
          action={dayAction}
          date={d.date}
          view="week"
          className={styles.headerAction}
        />
      )}
    </Cluster>
  ));

  return (
    <div className={styles.weekView}>
      <AllDayBand
        bars={layout.allDayBars}
        columnCount={7}
        gutterWidth={HOUR_GUTTER_WIDTH}
        view="week"
        renderEvent={renderEvent}
        onEventClick={onEventClick}
      />
      <HourGrid
        columns={columns}
        columnHeaders={headers}
        columnHeaderLabelIds={headerLabelIds}
        hourRange={hourRange}
        hourRowHeight={hourRowHeight}
        timedBlocks={layout.timedBlocks}
        backgroundBlocks={backgroundBlocks}
        view="week"
        renderEvent={renderEvent}
        onEventClick={onEventClick}
        onDayClick={onDayClick}
        onEventMove={onEventMove}
        onEventResize={onEventResize}
        canDropEvent={canDropEvent}
        dragSnapMinutes={dragSnapMinutes}
        now={now}
        ariaLabel={week.weekLabel}
      />
    </div>
  );
}
