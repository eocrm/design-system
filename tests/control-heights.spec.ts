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

// Zoomed in, a 1px border is drawn thinner (0.67px at 150%), so a height that adds
// up from parts comes out a screen pixel short. Playwright's deviceScaleFactor does
// not thin borders; CSS zoom does, and scales the measured heights with it.
test('controls of one size are equally tall at 150% zoom', async ({ page }) => {
  // As soon as <html> exists, so that everything is measured at this zoom.
  await page.addInitScript(() =>
    new MutationObserver(() => (document.documentElement.style.zoom = '1.5')).observe(document, {
      childList: true,
    }),
  );
  await expectControlHeights(page, 'sm', 36);
  await expectControlHeights(page, 'md', 48);
  await expectControlHeights(page, 'lg', 60);
});

test('an inline height still grows the whole control', async ({ page }) => {
  await page.goto('/components/form-row');
  const row = page.getByTestId('controls-md');
  for (const name of ['NumberField', 'DatePicker', 'DateRangePicker']) {
    const box = await row.getByLabel(name, { exact: true }).evaluate((input) => {
      input.style.height = '60px';
      return input.parentElement!.offsetHeight;
    });
    expect(box, name).toBeGreaterThanOrEqual(60);
  }
});

for (const order of ['before', 'after'] as const)
  test(`a class loaded ${order} the library can make a one-row Textarea taller`, async ({
    page,
  }) => {
    await page.goto('/components/form-row');
    const field = page.getByTestId('controls-md').getByLabel('Textarea, one row');
    await field.evaluate((el, order) => {
      const style = document.createElement('style');
      style.textContent = '.tall { min-height: 96px }';
      document.head[order === 'before' ? 'prepend' : 'append'](style);
      el.classList.add('tall');
    }, order);
    expect((await field.boundingBox())!.height).toBe(96);
  });
