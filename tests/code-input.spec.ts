import { test, expect, type Locator } from '@playwright/test';

/** DS-130: what only a browser can show: layout, undo, and where the list is put. */

const LONG =
  'if(height >= 900 and width > 1200, sum(sections.width) - 2 * material.thickness, round(width / sections.count)) + max(depth, 600)';

/** The coloured text under the textarea. */
const layerOf = (field: Locator) => field.locator('xpath=following-sibling::div[1]');

test.beforeEach(async ({ page }) => {
  await page.goto('/components/code-input');
});

test('the coloured text and the textarea wrap alike at every width', async ({ page }) => {
  const field = page.getByLabel('Width formula');
  await field.fill(LONG);
  const result = await field.evaluate((el: HTMLTextAreaElement) => {
    const root = el.parentElement!;
    const layer = el.nextElementSibling as HTMLElement;
    const bad: string[] = [];
    const heights = new Set<number>();
    for (let width = 120; width <= 600; width += 20) {
      root.style.width = `${width}px`;
      heights.add(root.offsetHeight);
      if (el.scrollHeight > el.clientHeight) bad.push(`${width}px: the textarea is cut`);
      // Its own height, without the layer's: fewer lines than the layer is a mismatch too.
      el.style.cssText = 'height: 0; min-height: 0';
      const own = el.scrollHeight;
      el.style.cssText = '';
      if (own !== layer.clientHeight) bad.push(`${width}px: ${own} and ${layer.clientHeight}`);
    }
    const read = (box: HTMLElement) => {
      const s = getComputedStyle(box);
      return [s.font, s.padding, s.lineHeight, s.letterSpacing, s.whiteSpace];
    };
    return { bad, heights: heights.size, textarea: read(el), layer: read(layer) };
  });
  expect(result.heights).toBeGreaterThan(3); // it did wrap, and at different places
  expect(result.bad).toEqual([]);
  expect(result.layer).toEqual(result.textarea);
});

test('an empty field is as high as an Input', async ({ page }) => {
  const field = page.getByLabel('Quantity', { exact: true });
  await field.fill('');
  const input = page.getByLabel('Part', { exact: true });
  const height = (el: Locator) => el.evaluate((node) => node.getBoundingClientRect().height);
  expect(await height(field)).toBe(await height(input));
  expect(await height(field.locator('..'))).toBe(await height(input));
});

test('undo takes back an accepted suggestion and redo repeats it', async ({ page }) => {
  const field = page.getByLabel('Width formula');
  await field.fill('');
  await field.pressSequentially('2 * hei');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('2 * height');
  await page.keyboard.press('Control+z');
  await expect(field).toHaveValue('2 * hei');
  await page.keyboard.press('Control+Shift+z');
  await expect(field).toHaveValue('2 * height');
  await expect(layerOf(field)).toHaveText('2 * height');
});

test('text typed into the middle of a wrapped formula shows where the caret is', async ({
  page,
}) => {
  const field = page.getByLabel('Width formula');
  await field.evaluate((el) => void (el.parentElement!.style.width = '240px'));
  await field.fill(LONG);
  await field.press('End');
  for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.type('12 + ');
  const at = LONG.length - 60;
  const expected = `${LONG.slice(0, at)}12 + ${LONG.slice(at)}`;
  await expect(field).toHaveValue(expected);
  expect(await layerOf(field).evaluate((el) => el.textContent)).toBe(expected);
});

test('the list of a field in a scrolling table is whole and on top', async ({ page }) => {
  // The last row, so that both scrollers are at their end.
  const field = page.getByLabel('Plinth: Edge band');
  await field.scrollIntoViewIfNeeded();
  await field.focus();
  await page.keyboard.press('Control+Space');
  const list = page.getByRole('listbox');
  await expect(list).toBeInViewport({ ratio: 1 });
  const onTop = await list.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });
  expect(onTop).toBe(true);
  // Beside the field, above or below it, and not at some other place on the page.
  const [box, at] = [(await list.boundingBox())!, (await field.boundingBox())!];
  expect(box.x).toBeGreaterThanOrEqual(at.x - 1);
  expect(box.x).toBeLessThan(at.x + at.width);
  const gap = box.y > at.y ? box.y - (at.y + at.height) : at.y - (box.y + box.height);
  expect(Math.abs(gap)).toBeLessThan(12);
});

test('a long formula does not widen its table column', async ({ page }) => {
  const field = page.getByLabel('Side panel: Width');
  const cell = page.getByRole('cell').filter({ has: field });
  const before = (await cell.boundingBox())!;
  await field.fill('');
  await field.pressSequentially(LONG);
  const after = (await cell.boundingBox())!;
  expect(after.width).toBe(before.width);
  expect(after.height).toBeGreaterThan(before.height); // it wrapped
});

test('typing stays quick among 50 fields', async ({ page }) => {
  await expect(page.getByRole('table').getByRole('combobox')).toHaveCount(50);
  const field = page.getByLabel('Side panel: Height');
  await field.fill('');
  const text = 'max(sections.width) + 2 * dept'; // 30 characters
  const start = Date.now();
  await page.keyboard.type(text);
  await expect(layerOf(field)).toHaveText(text);
  const elapsed = Date.now() - start;
  expect(elapsed).toBeLessThan(5000);
});
