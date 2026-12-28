import { buildThemeTokenCss } from './themeTokens';

describe('buildThemeTokenCss', () => {
  it('returns null when there is nothing to emit', () => {
    expect(buildThemeTokenCss()).toBeNull();
    expect(buildThemeTokenCss({}, {})).toBeNull();
    expect(buildThemeTokenCss(undefined, undefined)).toBeNull();
  });

  it('emits light + dark scopes for a base tokens map (applies to both themes)', () => {
    const css = buildThemeTokenCss({ '--color-accent': '#7c3aed' })!;
    expect(css).toContain(':root, :root:root[data-accent] {\n  --color-accent: #7c3aed;\n}');
    expect(css).toContain(
      "@media screen {\n  :root[data-theme='dark'], :root:root[data-accent][data-theme='dark'] {\n    --color-accent: #7c3aed;\n  }\n}",
    );
    expect(css).toContain('@media screen and (prefers-color-scheme: dark) {');
    expect(css).toContain(
      "  :root:not([data-theme='light']), :root:root[data-accent]:not([data-theme='light']) {\n    --color-accent: #7c3aed;\n  }",
    );
  });

  it('layers darkTokens AFTER tokens within the dark scopes (override wins)', () => {
    const css = buildThemeTokenCss(
      { '--color-accent': '#7c3aed' },
      { '--color-accent': '#a78bfa' },
    )!;
    const darkBlock = css.slice(css.indexOf("[data-theme='dark']"));
    const base = darkBlock.indexOf('#7c3aed');
    const override = darkBlock.indexOf('#a78bfa');
    expect(base).toBeGreaterThan(-1);
    expect(override).toBeGreaterThan(base);
  });

  it('omits the plain :root block when only darkTokens is given', () => {
    const css = buildThemeTokenCss(undefined, { '--color-accent': '#a78bfa' })!;
    expect(css.startsWith(':root, ')).toBe(false);
    expect(css).toContain("[data-theme='dark']");
    expect(css).toContain('--color-accent: #a78bfa;');
  });

  it('drops entries whose key is not a valid custom property (no -- prefix / bad chars)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const css = buildThemeTokenCss({
      'color-accent': '#7c3aed',
      '--bad name': 'red',
      '--ok': 'blue',
    } as never);
    expect(css).toContain('--ok: blue;');
    expect(css).not.toContain('color-accent: #7c3aed');
    expect(css).not.toContain('--bad name');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('drops values containing CSS/HTML breakout characters ({ } < >)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const css = buildThemeTokenCss({ '--x': 'red} body{display:none', '--y': 'blue' } as never);
    expect(css).not.toContain('display:none');
    expect(css).toContain('--y: blue;');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('preserves complex valid values verbatim (rgb-alpha, font stack, shadow, calc)', () => {
    const css = buildThemeTokenCss({
      '--ring-accent': 'rgb(87 157 255 / 65%)',
      '--font-family-sans': "'Inter', system-ui, sans-serif",
      '--shadow-sm': '0 1px 2px rgb(0 0 0 / 40%)',
      '--measure-md': 'calc(100% - 8px)',
    })!;
    expect(css).toContain('--ring-accent: rgb(87 157 255 / 65%);');
    expect(css).toContain("--font-family-sans: 'Inter', system-ui, sans-serif;");
    expect(css).toContain('--shadow-sm: 0 1px 2px rgb(0 0 0 / 40%);');
    expect(css).toContain('--measure-md: calc(100% - 8px);');
  });

  // Specificity of a simple selector: attributes + pseudo-classes (+ :not arg) count as
  // (0,1,0) each; `:root` is a pseudo-class too. Enough for the selectors emitted here.
  const specificity = (sel: string): number =>
    (sel.match(/\[[^\]]+\]|:[a-z-]+/g) ?? []).filter((m) => m !== ':not').length;

  it('out-specifies data-accent blocks in every theme', () => {
    const css = buildThemeTokenCss({ '--color-accent': '#7c3aed' })!;
    const selectors = [...css.matchAll(/^\s*([^{}@\n]+) \{$/gm)].map((m) => m[1]);
    expect(selectors).toEqual([
      ':root, :root:root[data-accent]',
      ":root[data-theme='dark'], :root:root[data-accent][data-theme='dark']",
      ":root:not([data-theme='light']), :root:root[data-accent]:not([data-theme='light'])",
      ":root:root [data-theme='light'], :root:root[data-accent] [data-theme='light'], :root:root [data-theme='dark'], :root:root[data-accent] [data-theme='dark']",
      ":root:root [data-theme='dark'], :root:root[data-accent] [data-theme='dark']",
    ]);
    // accent blocks: light (0,2,0), dark (0,3,0)
    const accentLight = specificity(":root[data-accent='x']");
    const accentDark = specificity(":root[data-accent='x'][data-theme='dark']");
    const accentOsDark = specificity(":root[data-accent='x']:not([data-theme='light'])");
    expect(specificity(':root:root[data-accent]')).toBeGreaterThan(accentLight);
    expect(specificity(":root:root[data-accent][data-theme='dark']")).toBeGreaterThan(accentDark);
    expect(specificity(":root:root[data-accent]:not([data-theme='light'])")).toBeGreaterThan(
      accentOsDark,
    );
  });

  // DS-21: the library re-declares tokens on any non-root `[data-theme='light'|'dark']` element
  // (`:root [data-theme='x']` (0,2,0), `:root[data-accent='a'] [data-theme='x']` (0,3,0)),
  // which would hide a root-level override inherited from <html>.
  it('re-emits overrides on data-theme subtrees, out-specifying the library subtree blocks', () => {
    const css = buildThemeTokenCss({ '--a': '1' }, { '--a': '2' })!;
    const darkSubtree =
      ":root:root [data-theme='dark'], :root:root[data-accent] [data-theme='dark']";
    // The base block covers dark subtrees as well: it is all they get in print (DS-129).
    const bothSubtrees = `:root:root [data-theme='light'], :root:root[data-accent] [data-theme='light'], ${darkSubtree}`;
    const block = (selector: string) => css.slice(css.indexOf(`\n${selector} {`)).split('}')[0];
    expect(block(bothSubtrees)).toContain('--a: 1;');
    expect(block(bothSubtrees)).not.toContain('--a: 2;');
    // tokens first, darkTokens after, so darkTokens win inside dark subtrees too.
    expect(block(`@media screen {\n  ${darkSubtree}`)).toMatch(/--a: 1;\n\s*--a: 2;/);
    expect(specificity(":root:root [data-theme='dark']")).toBeGreaterThan(
      specificity(":root [data-theme='dark']"),
    );
    expect(specificity(":root:root[data-accent] [data-theme='dark']")).toBeGreaterThan(
      specificity(":root[data-accent='x'] [data-theme='dark']"),
    );
  });

  it('keeps every dark-only value out of print (DS-129)', () => {
    const css = buildThemeTokenCss({ '--a': '1' }, { '--a': '2' })!;
    const printable = css.replace(/@media screen[^{]*\{[\s\S]*?\n\}/g, '');
    expect(printable).toContain('--a: 1;');
    expect(printable).not.toContain('--a: 2;');
  });

  it('darkTokens with an accent set still beat tokens in dark', () => {
    // Dark scopes must out-specify the light scope, else tokens would beat darkTokens.
    const css = buildThemeTokenCss({ '--a': '1' }, { '--a': '2' })!;
    const [light, dark, osDark] = [...css.matchAll(/^\s*([^{}@\n]+) \{$/gm)].map((m) =>
      m[1].split(', ').map(specificity),
    );
    expect(Math.max(...dark)).toBeGreaterThan(Math.max(...light));
    expect(Math.max(...osDark)).toBeGreaterThan(Math.max(...light));
  });
});
