import { useId, useMemo } from 'react';
import { useDay } from '../../calendar/useDay';
import { useLocale } from '../../i18n/useLocale';
import { useTranslation } from '../../i18n/useTranslation';
import { AllDayBand } from './AllDayBand';
import { Cluster } from '../Cluster';
import { useCalendarDateOps } from './dateOpsContext';
import { DayActionButton } from './DayActionButton';
import { HourGrid, HOUR_GUTTER_WIDTH, type HourGridColumn } from './HourGrid';
import { layoutBackgroundIntervals, layoutEventsForHourGrid, needsUnassignedColumn } from './utils';
import type {
  CalendarBackgroundInterval,
  CalendarDayAction,
  CalendarDropCandidate,
  CalendarDropResult,
  CalendarEvent,
  CalendarEventMove,
  CalendarEventResize,
  CalendarResource,
  RenderEvent,
} from './types';
import styles from './DayView.module.scss';

export interface DayViewProps {
  /** Per-day action in the day header. Not rendered in resource mode. */
  dayAction?: CalendarDayAction;
  /** The date to display. */
  cursor: Date;
  /** Events to display for the day. */
  events: readonly CalendarEvent[];
  /** Inclusive start, exclusive end of the visible hour range. */
  hourRange: readonly [number, number];
  /** Pixel height per hour row. */
  hourRowHeight: number;
  /** Override locale. */
  locale?: string;
  /**
   * Bookable subjects to split the day into. One column per entry, sharing
   * one time axis and one scroll container. Empty / omitted → a single column.
   */
  resources?: readonly CalendarResource[];
  /** Availability underlay bands. */
  backgroundIntervals?: readonly CalendarBackgroundInterval[];
  /** Fires when a timed-event block or all-day chip is clicked. */
  onEventClick?: (event: CalendarEvent) => void;
  /** Fires when empty hour-grid space is clicked, with the day's date. */
  onDayClick?: (date: Date) => void;
  /** Enables drag-to-move. */
  onEventMove?: (event: CalendarEvent, next: CalendarEventMove) => CalendarDropResult;
  /** Enables drag-to-resize. */
  onEventResize?: (event: CalendarEvent, next: CalendarEventResize) => CalendarDropResult;
  /** Live veto during a drag. */
  canDropEvent?: (event: CalendarEvent, next: CalendarDropCandidate) => boolean;
  /** Snap granularity for drags, in minutes. */
  dragSnapMinutes?: number;
  /** Optional custom event renderer (see `RenderEvent`). */
  renderEvent?: RenderEvent;
}

/**
 * Internal: single-day hour grid. Shows the day at `cursor` with an
 * AllDayBand above and an HourGrid below. With `resources`, the day splits
 * into one column per resource (the "resource day view" every scheduling
 * product ships) instead of a single column.
 *
 * @remarks
 * **When NOT to use:** Do not render `DayView` directly — use the `Calendar`
 * shell with `view='day'`.
 */
export function DayView({
  cursor,
  events,
  hourRange,
  hourRowHeight,
  locale: localeOverride,
  resources,
  backgroundIntervals,
  onEventClick,
  onDayClick,
  onEventMove,
  onEventResize,
  canDropEvent,
  dragSnapMinutes,
  renderEvent,
  dayAction,
}: DayViewProps) {
  const contextLocale = useLocale();
  const locale = localeOverride ?? contextLocale;
  const t = useTranslation();
  const ops = useCalendarDateOps();
  const day = useDay(cursor, { locale, timeZone: ops.timeZone });
  const unassignedLabel = t('calendar.unassigned');

  const { columns, headers } = useMemo(() => {
    const date = day.day.date;
    if (!resources || resources.length === 0) {
      const single: HourGridColumn[] = [{ date, key: day.day.key, isWeekend: day.day.isWeekend }];
      return { columns: single, headers: null };
    }

    const cols: HourGridColumn[] = resources.map((r) => ({
      date,
      key: `${day.day.key}-${r.id}`,
      resourceId: r.id,
      isWeekend: day.day.isWeekend,
    }));
    const labels = resources.map((r) => <span key={r.id}>{r.label}</span>);

    // Only rendered when something actually needs it — see
    // `needsUnassignedColumn`.
    const ids = new Set(resources.map((r) => r.id));
    if (needsUnassignedColumn(events, date, ids, ops)) {
      cols.push({
        date,
        key: `${day.day.key}-unassigned`,
        resourceId: null,
        isWeekend: day.day.isWeekend,
      });
      labels.push(<span key="__unassigned">{unassignedLabel}</span>);
    }
    return { columns: cols, headers: labels };
  }, [day.day.date, day.day.key, day.day.isWeekend, events, resources, unassignedLabel, ops]);

  // Built outside the memo so an inline `dayAction` object doesn't re-run the
  // event layout on every render. Resource columns get no action.
  const headerLabelId = useId();
  const columnHeaders = headers ?? [
    <Cluster key={day.day.key} gap="xs" justify="center" align="center">
      <span id={headerLabelId}>{day.dayLabel}</span>
      {dayAction && <DayActionButton action={dayAction} date={day.day.date} view="day" />}
    </Cluster>,
  ];
  const columnHeaderLabelIds = headers ? undefined : [headerLabelId];

  const layout = useMemo(
    () => layoutEventsForHourGrid(events, columns, hourRange, ops),
    [events, columns, hourRange, ops],
  );

  const backgroundBlocks = useMemo(
    () => layoutBackgroundIntervals(backgroundIntervals ?? [], columns, hourRange, ops),
    [backgroundIntervals, columns, hourRange, ops],
  );

  return (
    <div className={styles.dayView}>
      <AllDayBand
        bars={layout.allDayBars}
        columnCount={columns.length}
        gutterWidth={HOUR_GUTTER_WIDTH}
        view="day"
        renderEvent={renderEvent}
        onEventClick={onEventClick}
      />
      <HourGrid
        columns={columns}
        columnHeaders={columnHeaders}
        columnHeaderLabelIds={columnHeaderLabelIds}
        hourRange={hourRange}
        hourRowHeight={hourRowHeight}
        timedBlocks={layout.timedBlocks}
        backgroundBlocks={backgroundBlocks}
        view="day"
        renderEvent={renderEvent}
        onEventClick={onEventClick}
        onDayClick={onDayClick}
        onEventMove={onEventMove}
        onEventResize={onEventResize}
        canDropEvent={canDropEvent}
        dragSnapMinutes={dragSnapMinutes}
        ariaLabel={day.dayLabel}
      />
    </div>
  );
}
