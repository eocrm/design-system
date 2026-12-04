// embedProviders.ts — the shipped, opt-in embed provider definitions (DS-105). Its own
// module so an app that never imports `embedProviders` doesn't bundle them (the
// `Object.freeze` calls keep a module's top level from being dropped).
import type { EmbedProvider } from './embed';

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
  // https://developer.vimeo.com/player/sdk/embed — player.vimeo.com/video/<id>?[h=<unlisted hash>&]dnt=1.
  vimeo: Object.freeze<EmbedProvider>({
    key: 'vimeo',
    label: 'Vimeo',
    match: (u) =>
      u.protocol === 'https:' &&
      ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(u.hostname) &&
      vimeoId(u) !== null,
    embedUrl: (u) => {
      const v = vimeoId(u);
      // dnt=1: Vimeo's do-not-track mode, fewer cookies; also hides views from the owner's stats (DS-115).
      return v
        ? `https://player.vimeo.com/video/${v.id}?${v.hash ? `h=${v.hash}&` : ''}dnt=1`
        : null;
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
