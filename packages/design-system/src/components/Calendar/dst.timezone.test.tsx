/**
 * Drag/resize across the prop zone's (London) transitions while the browser
 * runs in New York, which has none on those days. `process.env.TZ` is set
 * before any `Date` is built; see `dst.test.tsx`.
 */
process.env.TZ = 'America/New_York';

import { describeZoneDragDst } from './dragZoneDst.testutil';

describeZoneDragDst({
  timeZone: 'Europe/London',
  springMidnight: '2026-03-29T00:00:00Z',
  gapHour: 1,
  fallMidnight: '2026-10-24T23:00:00Z',
  normalMidnight: '2026-12-04T00:00:00Z',
});
