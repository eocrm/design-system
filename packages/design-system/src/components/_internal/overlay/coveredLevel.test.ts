import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// DS-138: dialogs sit at --z-modal + 2 * depth. A panel opened from the dialog
// at depth n - 1 and covered by a later one goes between depth n - 1 and n. The
// tour rule comes later in the file: same specificity, and it must win.
it.each(['Popover', 'DropdownMenu'])('%s: a covered panel leaves the floating layer', (name) => {
  const css = readFileSync(resolve(__dirname, `../../${name}/${name}.module.scss`), 'utf8');
  const covered =
    /\.content\[data-in-overlay\]\[data-covered\]\s*\{[^}]*z-index:\s*calc\(var\(--z-modal\) \+ var\(--covered-level, 1\) \* 2 - 1\)/;
  expect(css).toMatch(covered);
  expect(css.search(covered)).toBeLessThan(
    css.indexOf('.content[data-in-overlay]:has([data-tour-current-target])'),
  );
});
