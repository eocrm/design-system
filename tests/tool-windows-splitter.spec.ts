import { test, expect } from '@playwright/test';

/**
 * DS-120: a ToolWindows splitter takes only its 1px line in the frame's grid —
 * the panel beside it (and its header border) meets the line with no empty
 * band — while its ::before hit area still catches the pointer a few px either
 * side of the line, over the neighbours.
 */
test('splitters are 1px in layout with a hit area over both neighbours (DS-120)', async ({
  page,
}) => {
  await page.goto('/components/tool-windows');
  for (const name of ['Resize Каталог', 'Resize Список']) {
    const sep = page.getByRole('separator', { name }).first();
    await sep.scrollIntoViewIfNeeded();
    const r = await sep.evaluate((el) => {
      const vertical = el.getAttribute('aria-orientation') === 'vertical';
      const b = el.getBoundingClientRect();
      const panel = document.getElementById(el.getAttribute('aria-controls')!)!;
      const p = panel.getBoundingClientRect();
      const hits = [-3, 3].map((d) => {
        const x = vertical ? b.left + d : b.left + b.width / 2;
        const y = vertical ? b.top + b.height / 2 : b.top + d;
        return document.elementFromPoint(x, y) === el;
      });
      return {
        thickness: vertical ? b.width : b.height,
        // Start panel sits before the line; the bottom panel below it.
        gap: vertical ? b.left - p.right : p.top - b.bottom,
        hits,
      };
    });
    expect(r.thickness, name).toBe(1);
    expect(Math.abs(r.gap), name).toBeLessThan(0.5);
    expect(r.hits, name).toEqual([true, true]);
  }
});

// splitterHitArea="lg": 12px of grab area each side of the line, still 1px in layout.
test('splitterHitArea="lg" widens the grab area to 12px each side', async ({ page }) => {
  await page.goto('/components/tool-windows');
  const sep = page.getByRole('separator', { name: 'Resize Каталог' }).last();
  await sep.scrollIntoViewIfNeeded();
  const r = await sep.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const at = (d: number) =>
      document.elementFromPoint(b.left + 0.5 + d, b.top + b.height / 2) === el;
    return { width: b.width, hits: [at(-11), at(11), at(-14), at(14)] };
  });
  expect(r.width).toBe(1);
  expect(r.hits).toEqual([true, true, false, false]);
});
