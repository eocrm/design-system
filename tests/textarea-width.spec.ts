import { test, expect } from '@playwright/test';

// Headless Chromium hides scrollbars; the second test needs ones that take space.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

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

test('no line is cut when the height brings back a page scrollbar', async ({ page }) => {
  await page.goto('/components/textarea');
  const cut = await page.evaluate(async () => {
    const field = document.querySelector('textarea')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    // The field alone on the page, long enough that its height decides the scrollbar.
    const host = field.parentElement!;
    const root = document.documentElement;
    for (let el = host; el !== document.body; el = el.parentElement!) {
      for (const sibling of el.parentElement!.children)
        if (sibling !== el) (sibling as HTMLElement).style.display = 'none';
    }
    const frames = () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const text = 'Growing text wraps at a different word for almost every width. ';
    setValue.call(field, text.repeat(40));
    field.dispatchEvent(new Event('input', { bubbles: true }));
    const bad: string[] = [];
    let bars = 0;
    // Relative to the page, so the scrollbar changes the field's width too.
    for (let less = 0; less <= 700; less += 10) {
      host.style.width = `calc(100% - ${less}px)`;
      await frames();
      if (root.clientWidth < window.innerWidth) bars++;
      if (field.scrollHeight > field.clientHeight) bad.push(`100% - ${less}px`);
    }
    return { bad, bars };
  });
  expect(cut.bars).toBeGreaterThan(10); // the grown field is what makes the page scroll
  expect(cut.bad).toEqual([]);
});
