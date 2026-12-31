import { test } from '@playwright/test';
import { expectControlHeights } from './control-heights';

for (const size of ['sm', 'md', 'lg'])
  test(`${size} controls are all 44px tall on touch`, async ({ page }) => {
    await expectControlHeights(page, size, 44);
  });
