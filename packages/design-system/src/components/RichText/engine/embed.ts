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
  /** Human label, used in the default iframe title and menus. */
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

const YT_ID = /^[\w-]{11}$/;
const SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups';
const YT_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'];

function youtubeId(url: URL): string | null {
  const seg = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = seg[0];
  else if (seg[0] === 'watch') id = url.searchParams.get('v');
  else if (seg[0] === 'shorts' || seg[0] === 'embed') id = seg[1];
  return id && YT_ID.test(id) ? id : null;
}

function vimeoId(url: URL): { id: string; hash?: string } | null {
  const seg = url.pathname.split('/').filter(Boolean);
  const [id, hash] =
    url.hostname === 'player.vimeo.com' ? (seg[0] === 'video' ? seg.slice(1) : []) : seg;
  if (!id || !/^\d+$/.test(id)) return null;
  const h = hash ?? url.searchParams.get('h') ?? undefined;
  return { id, ...(h && /^[0-9a-f]+$/i.test(h) ? { hash: h } : {}) };
}

function loomId(url: URL): string | null {
  const seg = url.pathname.split('/').filter(Boolean);
  return (seg[0] === 'share' || seg[0] === 'embed') && /^[0-9a-f]{32}$/i.test(seg[1] ?? '')
    ? seg[1]
    : null;
}

/**
 * Opt-in provider definitions. Verified against each provider's public embed URL format;
 * unrecognised shapes are rejected (render as a link) rather than guessed.
 */
export const embedProviders: Readonly<{
  youtube: EmbedProvider;
  vimeo: EmbedProvider;
  loom: EmbedProvider;
  figma: EmbedProvider;
}> = Object.freeze({
  // https://support.google.com/youtube/answer/171780 — privacy-enhanced mode (youtube-nocookie.com/embed/<id>).
  youtube: Object.freeze<EmbedProvider>({
    key: 'youtube',
    label: 'YouTube',
    match: (u) => u.protocol === 'https:' && YT_HOSTS.includes(u.hostname) && youtubeId(u) !== null,
    embedUrl: (u) => {
      const id = youtubeId(u);
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    },
    aspectRatio: 16 / 9,
    sandbox: SANDBOX,
    allow: 'accelerometer; encrypted-media; fullscreen; picture-in-picture',
  }),
  // https://developer.vimeo.com/player/sdk/embed — player.vimeo.com/video/<id>[?h=<unlisted hash>].
  vimeo: Object.freeze<EmbedProvider>({
    key: 'vimeo',
    label: 'Vimeo',
    match: (u) =>
      u.protocol === 'https:' &&
      ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(u.hostname) &&
      vimeoId(u) !== null,
    embedUrl: (u) => {
      const v = vimeoId(u);
      return v ? `https://player.vimeo.com/video/${v.id}${v.hash ? `?h=${v.hash}` : ''}` : null;
    },
    aspectRatio: 16 / 9,
    sandbox: SANDBOX,
    allow: 'encrypted-media; fullscreen; picture-in-picture',
  }),
  // https://support.loom.com/hc/en-us/articles/360002208317 — loom.com/share/<id> ↔ loom.com/embed/<id>.
  loom: Object.freeze<EmbedProvider>({
    key: 'loom',
    label: 'Loom',
    match: (u) =>
      u.protocol === 'https:' &&
      ['loom.com', 'www.loom.com'].includes(u.hostname) &&
      loomId(u) !== null,
    embedUrl: (u) => {
      const id = loomId(u);
      return id ? `https://www.loom.com/embed/${id}` : null;
    },
    aspectRatio: 16 / 9,
    sandbox: SANDBOX,
    allow: 'fullscreen',
  }),
  // https://help.figma.com/hc/en-us/articles/360039827134 — figma.com/embed?embed_host=share&url=<encoded file URL>.
  figma: Object.freeze<EmbedProvider>({
    key: 'figma',
    label: 'Figma',
    match: (u) =>
      u.protocol === 'https:' &&
      ['figma.com', 'www.figma.com'].includes(u.hostname) &&
      /^\/(file|design|proto|board)\/[^/]+/.test(u.pathname),
    embedUrl: (u) =>
      /^\/(file|design|proto|board)\/[^/]+/.test(u.pathname)
        ? `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(u.href)}`
        : null,
    aspectRatio: 16 / 10,
    sandbox: 'allow-scripts allow-same-origin allow-popups',
    allow: 'fullscreen',
  }),
});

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
