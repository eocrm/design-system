/**
 * A flat map of CSS design-token overrides: custom-property name → value.
 * Keys must start with `--` (e.g. `--color-accent`, `--radius-md`,
 * `--font-family-sans`). Consumed by `<AppProvider tokens>` / `darkTokens`.
 */
export type TokenMap = Partial<Record<`--${string}`, string>>;

// Read NODE_ENV defensively so the library never throws at module init
// (mirrors components/Tabs/Tabs.tsx).
const IS_DEV = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';

// A valid CSS custom-property name: `--` followed by word chars / dashes.
const KEY_RE = /^--[\w-]+$/;
// Characters that could break out of a CSS declaration or the <style> element.
const UNSAFE_VALUE_RE = /[{}<>]/;

function warn(message: string): void {
  if (IS_DEV) console.warn(`[AppProvider] ${message}`);
}

/**
 * Keep only entries whose key is a valid custom-property name and whose value
 * cannot break out of a CSS declaration / the <style> element. Rejected
 * entries are dropped with a dev warning (the consumer is trusted — this is
 * defensive, not a security boundary). Preserves the map's own key order.
 */
function sanitizeEntries(map: TokenMap | undefined): Array<[string, string]> {
  if (!map) return [];
  const out: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(map)) {
    if (value == null) continue;
    if (!KEY_RE.test(key)) {
      warn(`ignoring override with invalid key ${JSON.stringify(key)} (must match --name)`);
      continue;
    }
    if (UNSAFE_VALUE_RE.test(value)) {
      warn(`ignoring override ${key}: value contains an unsafe character ({ } < >)`);
      continue;
    }
    out.push([key, value]);
  }
  return out;
}

function declarations(entries: Array<[string, string]>, indent: string): string {
  return entries.map(([key, value]) => `${indent}${key}: ${value};`).join('\n');
}

// Each scope also lists an accent-aware selector (`:root:root[data-accent]`) that
// STRICTLY out-specifies the matching generated `data-accent` block, so overrides
// win over an accent regardless of <style> order. Specificity: light (0,3,0) >
// accent light (0,2,0); dark/OS-dark (0,4,0) > accent dark (0,3,0). Dark (0,4,0)
// also beats light (0,3,0), so `darkTokens` still win in dark with an accent set.
const LIGHT_SELECTOR = ':root, :root:root[data-accent]';
const DARK_SELECTOR = ":root[data-theme='dark'], :root:root[data-accent][data-theme='dark']";
const OS_DARK_SELECTOR =
  ":root:not([data-theme='light']), :root:root[data-accent]:not([data-theme='light'])";
// DS-21: the library re-declares tokens on any non-root `[data-theme='light'|'dark']` element, which
// would hide a root override inherited from <html>, so overrides follow it there.
// Library subtree (0,2,0) / accent subtree (0,3,0) < these (0,3,0) / (0,4,0). Light
// and dark subtree selectors never match the same element, nor <html>, so they never
// compete with each other or with the root selectors above.
const subtreeSelector = (theme: 'light' | 'dark') =>
  `:root:root [data-theme='${theme}'], :root:root[data-accent] [data-theme='${theme}']`;

/** One rule inside `@media screen`: print is always light, like the library's own `dark.scss`. */
const screenOnly = (selector: string, entries: Array<[string, string]>) =>
  `@media screen {\n  ${selector} {\n${declarations(entries, '    ')}\n  }\n}`;

/**
 * Build the CSS for consumer token overrides, mirroring `dark.scss`'s scopes so
 * the cascade resolves correctly:
 * - `tokens` → `:root {}` plus accent-aware twins (`:root:root[data-accent]`) that
 *   win over the generated `data-accent` blocks by specificity, AND re-emitted
 *   into the dark scopes so a single map applies in both themes.
 * - `darkTokens` → layered AFTER `tokens` inside the dark scopes only.
 * - The dark scopes are screen-only (DS-129): print uses `tokens` alone.
 * - Both are re-emitted for `[data-theme]` subtrees (DS-21), light and dark.
 *
 * Returns `null` when there is nothing to emit, so `<AppProvider>` renders no
 * `<style>` for the no-override case (preserving its zero-side-effect default).
 */
export function buildThemeTokenCss(tokens?: TokenMap, darkTokens?: TokenMap): string | null {
  const base = sanitizeEntries(tokens);
  const dark = sanitizeEntries(darkTokens);
  if (base.length === 0 && dark.length === 0) return null;

  const blocks: string[] = [];

  if (base.length > 0) {
    blocks.push(`${LIGHT_SELECTOR} {\n${declarations(base, '  ')}\n}`);
  }

  // tokens re-emitted into dark so a single map applies in dark too; darkTokens
  // layered after so they win.
  const darkScope = [...base, ...dark];
  if (darkScope.length > 0) {
    blocks.push(screenOnly(DARK_SELECTOR, darkScope));
    blocks.push(
      `@media screen and (prefers-color-scheme: dark) {\n` +
        `  ${OS_DARK_SELECTOR} {\n` +
        `${declarations(darkScope, '    ')}\n` +
        `  }\n}`,
    );
  }

  // Subtree twins last, so the root blocks keep their order.
  // The base one covers dark subtrees too: they print with the light tokens.
  if (base.length > 0) {
    blocks.push(
      `${subtreeSelector('light')}, ${subtreeSelector('dark')} {\n${declarations(base, '  ')}\n}`,
    );
  }
  if (darkScope.length > 0) {
    blocks.push(screenOnly(subtreeSelector('dark'), darkScope));
  }

  return blocks.join('\n');
}
