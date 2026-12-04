/** Skipped-midnight drag in the browser zone (no `timeZone` prop); see `dst.test.tsx` for the TZ pin. */
process.env.TZ = 'America/Santiago';

import { describeSkippedMidnightDrag } from './dragZoneDst.testutil';

describeSkippedMidnightDrag();
