// embed.ts — media embed providers + validation. Pure. The iframe URL is never stored:
// it is rebuilt from the provider definition at every render via `resolveEmbed`.
import type { Block } from './model';
import { nextId } from './model';
import { isHttpUrl } from './linkCard';
import { safeHref } from './safeHref';

/** A consumer-trusted embed provider definition (see `embedProviders` for shipped ones). */
export interface EmbedProvider {
  /** Stored on the block as `provider`. */
  key: string;
  /** Human label, used in the default iframe title and the privacy-mode load button. */
  label: string;
  /** Whether this provider handles the page URL. */
  match(url: URL): boolean;
  /** The iframe URL for a matched page URL; must be absolute https, else the embed renders as a link. */
  embedUrl(url: URL): string | null;
  /** Default width ÷ height. Absent = 16/9. */
  aspectRatio?: number;
  /** The iframe `sandbox` attribute value. */
  sandbox: string;
  /** The iframe `allow` attribute value, passed through as given. */
  allow?: string;
}

/** The `embeds` consumer config of `RichTextEditor` / `RichText`. */
export interface EmbedsConfig {
  /** Allowed providers; embeds render only for these. */
  providers: EmbedProvider[];
  /** Click-to-load placeholder instead of an immediate third-party iframe. */
  privacy?: boolean;
  /** What pasting a lone URL does. Default `'ask'`. */
  pasteDefault?: 'ask' | 'link' | 'embed';
}

/** Clamp an embed aspect ratio (width ÷ height) to [0.25, 4]; a non-finite or non-number → `fallback`. */
export function clampAspectRatio(r: unknown, fallback = 16 / 9): number {
  if (typeof r !== 'number' || !Number.isFinite(r)) return fallback;
  return Math.min(4, Math.max(0.25, r));
}

function parse(href: string): URL | null {
  if (!isHttpUrl(href)) return null;
  try {
    return new URL(safeHref(href) as string);
  } catch {
    return null;
  }
}

/** First provider (in order) whose `match` accepts `href`; `null` for a non-http(s) href or no match. */
export function findProvider(href: string, providers: EmbedProvider[]): EmbedProvider | null {
  const url = parse(href);
  if (!url) return null;
  for (const p of providers) {
    try {
      if (p.match(new URL(url.href))) return p;
    } catch {
      /* a throwing provider never matches */
    }
  }
  return null;
}

/**
 * Build an `embed` block for `href`, stored as `safeHref(href)` (like `createLinkCard`).
 * Callers must pass a validated http(s) href (e.g. one `findProvider` matched). Keeps
 * `id`/`parent`/`cell`/`width`/`align` from `base`.
 */
export function createEmbed(
  href: string,
  provider: EmbedProvider,
  base: Partial<Block> = {},
): Block {
  const block: Block = {
    id: base.id ?? nextId(),
    type: 'embed',
    inlines: [{ text: '', marks: [] }],
    href: safeHref(href),
    provider: provider.key,
  };
  if (provider.aspectRatio !== undefined)
    block.aspectRatio = clampAspectRatio(provider.aspectRatio);
  if (base.parent !== undefined) block.parent = base.parent;
  if (base.cell !== undefined) block.cell = base.cell;
  if (base.width !== undefined) block.width = base.width;
  if (base.align !== undefined) block.align = base.align;
  return block;
}

/**
 * Everything needed to render an embed iframe, or `null` (render a plain link). Applies
 * every guard: http(s) href, provider key in `providers`, `match`, non-null absolute-https
 * `embedUrl`, and — when `hostOrigin` is given — an origin different from the host page's.
 * `title` is the block's own title (`''` when absent); the caller builds the default.
 */
export function resolveEmbed(
  block: Block,
  providers: EmbedProvider[] | undefined,
  hostOrigin?: string,
): {
  src: string;
  sandbox: string;
  allow?: string;
  title: string;
  aspectRatio: number;
  provider: EmbedProvider;
} | null {
  if (block.type !== 'embed' || !block.href || !providers) return null;
  const url = parse(block.href);
  const provider = providers.find((p) => p.key === block.provider);
  if (!url || !provider) return null;
  let src: string | null;
  try {
    if (!provider.match(new URL(url.href))) return null;
    src = provider.embedUrl(new URL(url.href));
  } catch {
    return null;
  }
  if (!src) return null;
  let out: URL;
  try {
    out = new URL(src);
  } catch {
    return null;
  }
  if (out.protocol !== 'https:') return null;
  if (hostOrigin !== undefined && out.origin === hostOrigin) return null;
  return {
    src: out.href,
    sandbox: provider.sandbox,
    ...(provider.allow !== undefined ? { allow: provider.allow } : {}),
    title: block.title ?? '',
    aspectRatio: clampAspectRatio(block.aspectRatio, clampAspectRatio(provider.aspectRatio)),
    provider,
  };
}
