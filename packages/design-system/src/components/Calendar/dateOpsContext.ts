import { createContext, useContext } from 'react';
import { localOps, type DateOps } from '../../calendar/dateOps';

/**
 * Internal: the date operations every Calendar view reads days and times
 * with. `Calendar` provides `getDateOps(timeZone)`; a view rendered on its
 * own (tests) gets the browser zone.
 */
export const CalendarDateOpsContext = createContext<DateOps>(localOps);

/** Internal: the Calendar's `DateOps` (browser zone outside a `Calendar`). */
export function useCalendarDateOps(): DateOps {
  return useContext(CalendarDateOpsContext);
}
