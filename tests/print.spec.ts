import { test, expect, type Page } from '@playwright/test';

/** DS-129: what a page looks like in print. jsdom has no print media. */

const cssOf = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);

test.beforeEach(async ({ page }) => {
  await page.goto('/components/screen-only');
  await expect(page.getByRole('table', { name: 'Cutting list' })).toBeVisible();
});

test('the shell and ScreenOnly content are left out, the content stays', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Print', exact: true });
  await expect(button).toBeVisible();
  await expect(page.getByRole('banner')).toBeVisible();

  await page.emulateMedia({ media: 'print' });
  await expect(button).toBeHidden();
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByRole('navigation').first()).toBeHidden();
  await expect(page.getByRole('table', { name: 'Cutting list' })).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`dark themes print with the light tokens (OS ${colorScheme})`, async ({ page }) => {
    const read = () =>
      page.evaluate(() => {
        const subtree = document.createElement('div');
        subtree.dataset.theme = 'dark';
        document.body.append(subtree);
        const tokens = [
          '--color-fg',
          '--color-bg',
          '--color-border',
          '--funnel-chart-ramp-max-mix',
        ];
        const values = [document.documentElement, subtree].map((el) =>
          tokens.map((name) => getComputedStyle(el).getPropertyValue(name)),
        );
        subtree.remove();
        return values;
      });
    const theme = (value: string) =>
      page.evaluate((v) => void (document.documentElement.dataset.theme = v), value);

    await page.emulateMedia({ media: 'screen', colorScheme });
    await theme('light');
    const [light] = await read();
    await theme('dark');
    const [dark] = await read();
    expect(dark).not.toEqual(light);

    await page.emulateMedia({ media: 'print', colorScheme });
    expect(await read()).toEqual([light, light]);
    await theme('system'); // any other value follows the OS
    expect(await read()).toEqual([light, light]);
  });
}

test('a table repeats its head, keeps rows whole and does not scroll', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  const table = 'table[aria-label="Cutting list"]';
  expect(await cssOf(page, `${table} thead`, 'display')).toBe('table-header-group');
  expect(await cssOf(page, `${table} tfoot`, 'display')).toBe('table-row-group');
  expect(await cssOf(page, `${table} tbody tr`, 'break-inside')).toBe('avoid');
  expect(await cssOf(page, `${table} th`, 'position')).toBe('relative');
  expect(await cssOf(page, `div:has(> ${table})`, 'overflow-x')).toBe('visible');
});

test('a Card does not clip a wide table', async ({ page }) => {
  await page.goto('/components/card');
  const card = page.locator('[class*="_card_"]').first();
  await expect(card).toHaveCSS('overflow-x', 'hidden');
  await page.emulateMedia({ media: 'print' });
  await expect(card).toHaveCSS('overflow-x', 'visible');
});

test('ScreenOnly stays out of print when the consumer sets display', async ({ page }) => {
  const wrapper = page.locator('div:has(> button)', { hasText: 'Print' }).last();
  await wrapper.evaluate((el) => void (el.style.display = 'flex'));
  await expect(wrapper).toHaveCSS('display', 'flex');
  await page.emulateMedia({ media: 'print' });
  await expect(wrapper).toHaveCSS('display', 'none');
});

test('a Textarea shows all its text on narrower paper', async ({ page }) => {
  await page.goto('/components/textarea');
  const field = page.locator('textarea').first();
  await field.fill('Text that needs many more lines on paper. '.repeat(20));
  await page.emulateMedia({ media: 'print' });
  const hidden = await field.evaluate((el) => {
    el.style.width = '240px';
    // Read before any observer runs: a real print never delivers one.
    return el.scrollHeight - el.clientHeight;
  });
  expect(hidden).toBeLessThanOrEqual(0);
});

test('an empty Textarea keeps its minRows on paper', async ({ page }) => {
  await page.goto('/components/textarea');
  const heights = () =>
    page.locator('textarea').evaluateAll((els) =>
      els.map((el) => {
        const field = el as HTMLTextAreaElement;
        return Math.round(field.getBoundingClientRect().height);
      }),
    );
  // Every size and both autoGrow modes. None may print shorter than its empty screen height.
  await page.locator('textarea:enabled:not([readonly])').evaluateAll((els) =>
    els.forEach((el) => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
      set.call(el, '');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }),
  );
  const onScreen = await heights();
  await page.emulateMedia({ media: 'print' });
  const inPrint = await heights();
  expect(onScreen.length).toBeGreaterThan(5);
  inPrint.forEach((height, i) => expect(height).toBeGreaterThanOrEqual(onScreen[i] - 1));
});

test('an Accordion prints open items unclipped and closed ones as a header', async ({ page }) => {
  await page.goto('/components/accordion');
  const open = page.locator('[class*="_content_"][data-state="open"]').first();
  const closed = page.locator('[class*="_content_"][data-state="closed"]').first();
  await expect(open).toBeAttached();
  await page.emulateMedia({ media: 'print' });
  await expect(open).toHaveCSS('display', 'block');
  await expect(open.locator('> div')).toHaveCSS('overflow-x', 'visible');
  await expect(closed).toHaveCSS('display', 'none');
  // With a gap each item is a card with a clip of its own.
  const card = page.locator('[class*="_accordion_"][data-gap] > [class*="_item_"]').first();
  await expect(card).toHaveCSS('overflow-x', 'visible');
});

test('DataTable pins and Sticky are in flow', async ({ page }) => {
  await page.goto('/components/datatable');
  // Not the first table: the responsive one stacks into cards and unpins itself.
  const pinned = page.locator('td[class*="_pinnedRight_"]').first();
  await expect(pinned).toHaveCSS('position', 'sticky');
  await page.emulateMedia({ media: 'print' });
  await expect(pinned).toHaveCSS('position', 'relative');

  await page.goto('/components/sticky');
  const capped = page.locator('[data-sticky][class*="_scroll_"]').first();
  await expect(capped).toHaveCSS('position', 'relative');
  await expect(capped).toHaveCSS('max-height', 'none');
});
