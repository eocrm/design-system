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

/** DS-135: React may remove the closed modal before the popover's own Escape listener runs. */
test('Escape closes a Modal opened from a Popover, then the popover', async ({ page }) => {
  await page.goto('/components/popover');
  await page.getByRole('button', { name: 'Open panel' }).first().click();
  const panel = page.getByRole('dialog', { name: 'Record' });
  const modal = page.getByRole('dialog', { name: 'Notes' });
  await panel.getByRole('button', { name: 'Edit notes' }).click();
  await expect(modal).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Edit notes' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});
