/** Skipped-midnight drag in the prop zone while the browser runs in London; see `dst.test.tsx`. */
process.env.TZ = 'Europe/London';

import { describeSkippedMidnightDrag } from './dragZoneDst.testutil';

describeSkippedMidnightDrag('America/Santiago');
