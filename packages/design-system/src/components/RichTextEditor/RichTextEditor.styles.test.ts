import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// DS-104: the language picker sits in a strip reserved at the top of every
// editable code block — permanent, so it never covers text and the layout never
// jumps as the caret enters/leaves. Strip = picker offset (space-1) + Select sm
// height + the same gap below. Geometry checked in the playground; this pins it.
it('editable code blocks reserve a top strip for the language picker', () => {
  const scss = readFileSync(resolve(__dirname, 'RichTextEditor.module.scss'), 'utf8');
  const rule = scss.match(/\n\.root:not\(\.readOnly\) pre\s*\{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toMatch(/padding-block-start:\s*calc\(var\(--size-sm\) \+ 2 \* var\(--space-1\)\)/);
});

// DS-100/102: the toggle chevron is a 24×24 target (WCAG 2.5.8) — 44px on touch —
// around its 16px icon. Geometry checked in the playground; this pins the tokens.
it('the toggle chevron button has a 24px target and the touch hit area', () => {
  const scss = readFileSync(resolve(__dirname, 'RichTextEditor.module.scss'), 'utf8');
  const rule =
    scss.match(/\n\.root \[data-toggle-control\] > button\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
  expect(rule).toMatch(/@include touch-hit-area;/);
  expect(rule).toMatch(/inline-size:\s*var\(--size-sm\);/);
  expect(rule).toMatch(/block-size:\s*var\(--size-sm\);/);
});

// Links in the editor keep the standard pointer rather than the surface's text
// cursor (dpws, 2026-11-29). Checked in the playground; this pins the rule.
it('links and renderLink widgets use the pointer cursor', () => {
  const scss = readFileSync(resolve(__dirname, 'RichTextEditor.module.scss'), 'utf8');
  const rule =
    scss.match(/\n\.root a\[href\],\n\.root \[data-rich-link\]\s*\{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toMatch(/cursor:\s*pointer;/);
});
