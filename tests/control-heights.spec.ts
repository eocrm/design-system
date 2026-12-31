import { test, expect } from '@playwright/test';
import { expectControlHeights } from './control-heights';

for (const [size, height] of [
  ['sm', 24],
  ['md', 32],
  ['lg', 40],
] as const) {
  test(`${size} controls are all ${height}px tall`, async ({ page }) => {
    await expectControlHeights(page, size, height);
    const row = page.getByTestId(`controls-${size}`);
    for (const name of ['IconPicker', 'Button'])
      expect((await row.getByRole('button', { name }).last().boundingBox())!.height).toBe(height);
  });
}

test('a one-row Textarea starts at the Input height and grows by whole lines', async ({ page }) => {
  await page.goto('/components/form-row');
  const field = page.getByTestId('controls-md').getByLabel('Textarea, one row');
  await field.fill('one');
  const height = () => field.evaluate((el) => el.getBoundingClientRect().height);
  expect(await height()).toBe(32);
  await field.fill('one\ntwo');
  expect(await height()).toBe(52);
});

test('the ColorPicker trigger is as tall as a md control', async ({ page }) => {
  await page.goto('/components/color-picker');
  const trigger = page.getByRole('button', { name: /#[0-9a-f]{6}/i }).first();
  expect((await trigger.boundingBox())!.height).toBe(32);
});
