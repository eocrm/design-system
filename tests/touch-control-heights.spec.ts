import { test } from '@playwright/test';
import { expectColorPickerHeight, expectControlHeights } from './control-heights';

for (const size of ['sm', 'md', 'lg'])
  test(`${size} controls are all 44px tall on touch`, async ({ page }) => {
    await expectControlHeights(page, size, 44);
  });

test('the ColorPicker trigger is 44px tall on touch', async ({ page }) => {
  await expectColorPickerHeight(page, 44);
});
