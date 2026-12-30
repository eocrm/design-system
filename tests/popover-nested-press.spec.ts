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

/** DS-138: hit testing can't show this (the covered popover is inert), so compare the layers. */
test('a Modal opened from a Popover inside a Modal covers the popover', async ({ page }) => {
  await page.goto('/components/modal');
  await page.getByRole('button', { name: 'Open deal' }).click();
  await page.getByRole('button', { name: 'Owner', exact: true }).click();
  const popover = page.locator('[data-popover-content]');
  const z = (el: Element) => Number(getComputedStyle(el).zIndex);
  const layers = async () => ({
    popover: await popover.evaluate(z),
    modals: await page
      .locator('[data-modal-portal-root]')
      .evaluateAll((els) =>
        els.map((el) => Number(getComputedStyle(el).zIndex)).sort((a, b) => a - b),
      ),
  });

  const open = await layers();
  expect(open.popover).toBeGreaterThan(open.modals[0]!);

  await page.getByRole('button', { name: 'Show history' }).click();
  await expect(page.getByRole('dialog', { name: 'Owner history' })).toBeVisible();
  const covered = await layers();
  expect(covered.modals).toHaveLength(2);
  expect(covered.popover).toBeGreaterThan(covered.modals[0]!);
  expect(covered.popover).toBeLessThan(covered.modals[1]!);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Owner history' })).toBeHidden();
  expect((await layers()).popover).toBe(open.popover);
  await expect(page.getByRole('button', { name: 'Show history' })).toBeFocused();
});
