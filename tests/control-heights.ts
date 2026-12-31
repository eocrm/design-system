import { expect, type Page } from '@playwright/test';

/**
 * DS-145: controls of one size are equally tall, so they line up in a form row.
 * Measures the outermost box that draws a border: what the user sees as the
 * control, wherever the component puts its height.
 */
export async function expectControlHeights(page: Page, size: string, height: number) {
  await page.goto('/components/form-row');
  const row = page.getByTestId(`controls-${size}`);
  const icon = row.getByRole('button', { name: 'IconPicker' });
  expect((await icon.boundingBox())!.height).toBe(height);
  const heights = await row.evaluate((row) => {
    const bordered = (el: Element) =>
      ['', '::after'].some((pseudo) => {
        const cs = getComputedStyle(el, pseudo || undefined);
        return cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0;
      });
    const control = (el: Element) => [el, ...el.querySelectorAll('*')].find(bordered);
    const found: Record<string, number | undefined> = {};
    for (const label of row.querySelectorAll('label')) {
      const field = label.parentElement!;
      found[label.textContent!] = control(field)?.getBoundingClientRect().height;
    }
    return found;
  });
  expect(Object.keys(heights).length).toBe(13);
  expect(heights).toEqual(Object.fromEntries(Object.keys(heights).map((name) => [name, height])));
}

/** ColorPicker has one size: md. Its trigger lives on its own demo page. */
export async function expectColorPickerHeight(page: Page, height: number) {
  await page.goto('/components/color-picker');
  const trigger = page.getByRole('button', { name: /#[0-9a-f]{6}/i }).first();
  expect((await trigger.boundingBox())!.height).toBe(height);
}
