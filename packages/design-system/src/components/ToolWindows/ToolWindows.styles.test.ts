import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (f: string) => readFileSync(resolve(__dirname, f), 'utf8');

// DS-118: strip buttons reach 44px on coarse pointers. The strip scrolls, so a
// ::before overhang alone would be clipped (and add horizontal scroll): the
// strip itself widens to fit a 44px button face, and the mixin covers height.
describe('strip button touch target (DS-118)', () => {
  it('the strip button takes the touch-hit-area mixin', () => {
    const button = read('ToolWindows.module.scss').match(/\n\.toolButton\s*\{([\s\S]*?)\n\}/)?.[1];
    expect(button).toMatch(/@include touch-hit-area;/);
  });

  it('re-points the strip width to fit a size-touch button on coarse pointers', () => {
    expect(read('ToolWindows.tokens.scss')).toMatch(
      /@media \(pointer: coarse\)[\s\S]*--tool-windows-strip-width:\s*calc\(\s*var\(--size-touch\)/,
    );
  });
});
