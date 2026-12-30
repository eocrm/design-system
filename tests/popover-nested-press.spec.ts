import { test, expect } from '@playwright/test';

/** DS-133: real event order, which jsdom does not reproduce (microtasks run between listeners). */
test('choosing a Select option inside a Popover keeps the popover open', async ({ page }) => {
  await page.goto('/components/popover');
  await page.getByRole('button', { name: 'Open panel' }).first().click();
  const panel = page.getByRole('dialog', { name: 'Record' });
  const stage = panel.getByRole('combobox', { name: 'Stage' });
  await stage.click();
  await page.getByRole('option', { name: 'Won' }).click();
  await expect(stage).toHaveText(/Won/);
  await expect(panel).toBeVisible();
  // A press on the page still closes it.
  await page.getByRole('heading', { level: 1 }).click();
  await expect(panel).toBeHidden();
});
