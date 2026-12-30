import { test, expect } from '@playwright/test';

/** DS-131: jsdom has no undo history, so only a browser can show this. */

test.beforeEach(async ({ page }) => {
  await page.goto('/components/liquid-editor');
});

test('undo takes back an accepted suggestion, then the typed text', async ({ page }) => {
  const field = page.getByRole('combobox', { name: 'Liquid template' }).first();
  await field.click();
  await field.press('Control+a');
  await page.keyboard.type('Hi {{ ema');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('Hi {{ email');
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('Hi {{ ema');
  await page.keyboard.press('Control+Shift+z');
  await expect(field).toHaveValue('Hi {{ email');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(field).not.toHaveValue(/ema/);
});

test('undo takes back a tag wrapped around the selection', async ({ page }) => {
  const field = page.getByRole('combobox', { name: 'Liquid template' }).first();
  await field.fill('Hello');
  await field.press('Control+a');
  await page.getByRole('button', { name: 'Insert tag' }).first().click();
  await page.getByRole('menuitem', { name: /^if Show/ }).click();
  await expect(field).toHaveValue('{% if  %}Hello{% endif %}');
  await expect(field).toBeFocused();
  // The caret is in the condition, and no list has opened there.
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.keyboard.type('x');
  await expect(field).toHaveValue('{% if x %}Hello{% endif %}');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('Hello');
});

test('undo takes back a variable from the menu', async ({ page }) => {
  const field = page.getByRole('combobox', { name: 'Liquid template' }).first();
  await field.fill('Hi ');
  await field.press('End');
  await page.getByRole('button', { name: 'Insert variable' }).first().click();
  await page.getByRole('menuitem', { name: /First name/ }).click();
  await expect(field).toHaveValue('Hi {{ first_name }}');
  await expect(field).toBeFocused();
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('Hi ');
});

// DS-134: real frames between the keys, so nothing may move the caret in one.
test('text typed right after an insert keeps its order', async ({ page }) => {
  const field = page.getByRole('combobox', { name: 'Liquid template' }).first();
  await field.fill('');
  await page.keyboard.type('{{ ema');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.type(' }} abc');
  await expect(field).toHaveValue('{{ email }} abc');

  await field.fill('');
  await page.getByRole('button', { name: 'Insert tag' }).first().press('Enter');
  await expect(page.getByRole('menuitem', { name: /^if Show/ })).toBeVisible();
  await page.keyboard.type('if');
  await page.keyboard.press('Enter');
  await page.keyboard.type('x y');
  await expect(field).toHaveValue('{% if x y %}{% endif %}');
});
