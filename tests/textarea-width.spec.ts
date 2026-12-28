import { test, expect } from '@playwright/test';

/** DS-128: an auto-growing Textarea kept its old height when it became narrower. */
test('Textarea height follows its width', async ({ page }) => {
  const errors: string[] = [];
  await page.addInitScript(() => {
    // "ResizeObserver loop…" reaches window.onerror, not the page's pageerror event.
    const log: string[] = ((window as unknown as { __errors: string[] }).__errors = []);
    window.addEventListener('error', (event) => log.push(event.message));
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/components/textarea');

  const field = page.locator('textarea').first();
  await field.fill('A long line of text that has to wrap once there is less room. '.repeat(6));
  const box = () => field.evaluate((el) => ({ height: el.clientHeight, content: el.scrollHeight }));
  const setWidth = (width: string) =>
    field.evaluate((el, value) => void (el.parentElement!.style.width = value), width);
  const before = await box();

  await setWidth('200px');
  await expect.poll(async () => (await box()).height).toBeGreaterThan(before.height);
  const narrow = await box();
  expect(narrow.content).toBeLessThanOrEqual(narrow.height);

  await setWidth('');
  await expect.poll(async () => (await box()).height).toBe(before.height);

  errors.push(
    ...(await page.evaluate(() => (window as unknown as { __errors: string[] }).__errors)),
  );
  expect(errors).toEqual([]);
});
