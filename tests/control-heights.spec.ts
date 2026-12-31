import { test, expect } from '@playwright/test';
import { expectColorPickerHeight, expectControlHeights } from './control-heights';

for (const [size, height] of [
  ['sm', 24],
  ['md', 32],
  ['lg', 40],
] as const) {
  test(`${size} controls are all ${height}px tall`, async ({ page }) => {
    await expectControlHeights(page, size, height);
    const button = page.getByTestId(`controls-${size}`).getByRole('button', { name: 'Button' });
    expect((await button.boundingBox())!.height).toBe(height);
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
  await expectColorPickerHeight(page, 32);
});

test('a one-row Textarea keeps its height and side padding with a line height in px', async ({
  page,
}) => {
  await page.goto('/components/form-row');
  const field = page.getByTestId('controls-md').getByLabel('Textarea, one row');
  const box = await field.evaluate((el) => {
    document.documentElement.style.setProperty('--textarea-line-height', '18px');
    return { height: el.offsetHeight, side: getComputedStyle(el).paddingLeft };
  });
  expect(box).toEqual({ height: 32, side: '12px' });
});
