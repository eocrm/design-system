import { readFileSync } from 'node:fs';
import { compile } from 'sass';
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

// DS-120: the splitter takes only its 1px line in the grid; the wider hit area
// is a ::before overlaying both neighbours, so no empty band sits between the
// line and a panel.
describe('splitter hit area (DS-120)', () => {
  const css = compile(resolve(__dirname, 'Splitter.module.scss')).css;
  const rules = (selector: RegExp) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => selector.test(m[1].trim()))
      .map((m) => m[2])
      .join('\n');

  it('the splitter box carries no hit padding', () => {
    expect(rules(/^\.(splitter|vertical|horizontal)$/)).not.toMatch(/padding/);
  });

  it('the hit area is an absolutely positioned ::before with a negative inset', () => {
    const before = rules(/^\.(splitter|vertical|horizontal)::before$/);
    expect(before).toMatch(/position:\s*absolute/);
    expect(before).toMatch(/z-index/);
    expect(before).toMatch(/inset-inline:\s*calc\(-1 \* var\(--tool-windows-splitter-hit\)\)/);
    expect(before).toMatch(/inset-block:\s*calc\(-1 \* var\(--tool-windows-splitter-hit\)\)/);
  });
});
