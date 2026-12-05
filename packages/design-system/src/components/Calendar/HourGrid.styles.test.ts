import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// DS-124: the now-line (z 50) and hover-lifted blocks (z 100) must not paint
// over app chrome such as a sticky TopBar — the grid isolates its stacking.
const scss = readFileSync(resolve(__dirname, 'HourGrid.module.scss'), 'utf8');

describe('HourGrid stacking (DS-124)', () => {
  it('isolates the grid so its z-indexes stay inside the calendar', () => {
    expect(scss).toMatch(/\.grid \{[^}]*isolation:\s*isolate/s);
  });
});
