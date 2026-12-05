import { readFileSync } from 'node:fs';
import { compile } from 'sass';
import { resolve } from 'node:path';

const read = (f: string) => readFileSync(resolve(__dirname, f), 'utf8');

// DS-118: strip buttons reach 44px on coarse pointers. The strip scrolls, so a
// ::before overhang would be clipped (and scroll sideways): instead the strip
// drops its inline padding and is exactly --size-touch + its border wide, so
// the button face is 44px, and a short button grows to 44px tall.
describe('strip button touch target (DS-118)', () => {
  const coarse = () =>
    read('ToolWindows.tokens.scss').match(/@media \(pointer: coarse\)\s*\{([\s\S]*)\}/)?.[1] ?? '';

  it('the coarse strip is --size-touch plus its border, with no inline padding', () => {
    expect(coarse()).toMatch(
      /--tool-windows-strip-width:\s*calc\(var\(--size-touch\) \+ var\(--border-width\)\)/,
    );
    expect(coarse()).toMatch(/--tool-windows-strip-padding-inline:\s*0;/);
    expect(read('ToolWindows.module.scss')).toMatch(
      /\n\.strip\s*\{[^}]*padding-inline:\s*var\(--tool-windows-strip-padding-inline\)/,
    );
  });

  it('a strip button is at least --size-touch tall on coarse pointers', () => {
    expect(coarse()).toMatch(/--tool-windows-button-min-block-size:\s*var\(--size-touch\)/);
    const button = read('ToolWindows.module.scss').match(/\n\.toolButton\s*\{([\s\S]*?)\n\}/)?.[1];
    expect(button).toMatch(/min-block-size:\s*var\(--tool-windows-button-min-block-size\)/);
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

// splitterHitArea presets: each class re-points the hit token to its preset,
// and each preset is a space token (sm 4px / md 8px / lg 12px).
it('splitterHitArea classes map to --space-1 / --space-2 / --space-3 presets', () => {
  const scss = read('ToolWindows.module.scss');
  const tokens = read('ToolWindows.tokens.scss');
  for (const [cls, size, space] of [
    ['hitSm', 'sm', 1],
    ['hitMd', 'md', 2],
    ['hitLg', 'lg', 3],
  ] as const) {
    expect(scss).toMatch(
      new RegExp(
        `\\.${cls}\\s*\\{\\s*--tool-windows-splitter-hit:\\s*var\\(--tool-windows-splitter-hit-${size}\\);`,
      ),
    );
    expect(tokens).toContain(`--tool-windows-splitter-hit-${size}: var(--space-${space});`);
  }
});

// Review DS-122: a ToolWindows nested in a panel or in main must not be styled
// by its host frame's state classes. Every compiled selector that reaches a
// part (panel, area, main, bottom) from a frame state class does so through
// child combinators only.
it("frame-state selectors reach only the frame's own parts (child combinators)", () => {
  const css = compile(resolve(__dirname, 'ToolWindows.module.scss')).css;
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    // Top-level commas only (`:where(a, b)` stays whole).
    .flatMap((m) => m[1]!.split(/,(?![^(]*\))/))
    .map((sel) => sel.trim())
    .filter((sel) => /^\.(narrow|animating|root:not\(\.narrow\))/.test(sel));
  expect(selectors.length).toBeGreaterThan(0);
  const parts = /\.(panel|start|end|bottom|bottomStart|bottomEnd|closing|main)\b/;
  const descendant = selectors.filter((sel) => {
    const rest = sel.replace(/^(\.[\w-]+|:not\([^)]*\)|:where\([^)]*\))+/, '');
    return parts.test(rest) && /^\s+(?!>)/.test(rest);
  });
  expect(descendant).toEqual([]);
});
