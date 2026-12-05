import { test, expect } from '@playwright/test';

/**
 * DS-120: a ToolWindows splitter takes only its 1px line in the frame's grid —
 * the panel beside it (and its header border) meets the line with no empty
 * band — while its ::before hit area still catches the pointer a few px either
 * side of the line, over the neighbours (including a header's title area; only
 * header controls sit above it).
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

// Review DS-120: header controls sit above the grab area, so a click on the
// bottom panel's Hide button inside the lg band reaches the button, while the
// band over the header's title still grabs.
test('inside the lg grab area a header button takes the click, the title area grabs', async ({
  page,
}) => {
  await page.goto('/components/tool-windows');
  const sep = page.getByRole('separator', { name: 'Resize Список' }).last();
  await sep.scrollIntoViewIfNeeded();
  const r = await sep.evaluate((el) => {
    const frame = el.parentElement!;
    const hide = [...frame.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Hide Список',
    )!;
    const line = el.getBoundingClientRect();
    const h = hide.getBoundingClientRect();
    const y = line.top + 8; // 8px past the line: inside the 12px band
    const hit = document.elementFromPoint(h.left + h.width / 2, y);
    const title = document.getElementById(
      hide.closest('section')!.getAttribute('aria-labelledby')!,
    )!;
    const t = title.getBoundingClientRect();
    return {
      inBand: y < line.bottom + 12,
      onButton: y >= h.top && y <= h.bottom,
      hitsHide: !!hit && hide.contains(hit),
      titleGrabs: document.elementFromPoint(t.left + Math.min(t.width, 40) / 2, y) === el,
    };
  });
  expect(r).toEqual({ inBand: true, onButton: true, hitsHide: true, titleGrabs: true });
});

// DS-121: after a key press (keyboard modality) a mouse drag on a splitter must
// not leave a focus-visible ring on it.
test('a mouse drag after a key press leaves no focus ring on the splitter', async ({ page }) => {
  await page.goto('/components/tool-windows');
  const sep = page.getByRole('separator', { name: 'Resize Каталог' }).first();
  await sep.scrollIntoViewIfNeeded();
  await page.keyboard.press('Escape');
  const b = (await sep.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 3 });
  await page.mouse.up();
  expect(await sep.evaluate((el) => el.matches(':focus-visible'))).toBe(false);
  // Tab focus still shows it.
  await sep.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  expect(
    await sep.evaluate((el) => el === document.activeElement && el.matches(':focus-visible')),
  ).toBe(true);
});
