/**
 * Mirror of `dst.timezone.test.tsx`: the prop zone is New York, the browser
 * runs in London, which has no transition on New York's transition days.
 */
process.env.TZ = 'Europe/London';

import { describeZoneDragDst } from './dragZoneDst.testutil';

describeZoneDragDst({
  timeZone: 'America/New_York',
  springMidnight: '2026-03-08T05:00:00Z',
  gapHour: 2,
  fallMidnight: '2026-11-01T04:00:00Z',
  normalMidnight: '2026-12-04T05:00:00Z',
});
