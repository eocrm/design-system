// linkCard.ts — link preview card helpers. Pure; no network (the consumer's resolver supplies data).
import type { Block } from './model';
import { nextId } from './model';
import { safeHref } from './safeHref';

const MAX_TEXT = 300;

/**
 * True when `s` is safe per `safeHref` AND an absolute http(s) URL. Card and embed
 * hrefs must pass this (relative URLs, `mailto:` and `tel:` are not allowed).
 */
export function isHttpUrl(s: string): boolean {
  const h = safeHref(s);
  if (h === undefined || !/^https?:\/\//i.test(h)) return false;
  try {
    new URL(h);
    return true;
  } catch {
    return false;
  }
}

/** An image/favicon URL for `<img src>`: absolute http(s) only, else `undefined`. */
export function safeImageSrc(s: string | undefined): string | undefined {
  if (typeof s !== 'string' || !isHttpUrl(s)) return undefined;
  return safeHref(s);
}

/** What a consumer's `linkPreview.resolve` returns: a snapshot stored on the card. */
export interface LinkPreviewData {
  title: string;
  description?: string;
  siteName?: string;
  image?: string;
  favicon?: string;
}

function text(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim().slice(0, MAX_TEXT);
  return t === '' ? undefined : t;
}

/**
 * Build a `linkCard` block from a resolved preview. `null` when `href` is not an
 * absolute safe http(s) URL. Unsafe `image`/`favicon` are dropped; text fields are
 * trimmed and capped at 300 chars. Keeps `id`/`parent`/`cell` from `base`.
 */
export function createLinkCard(
  href: string,
  data: LinkPreviewData,
  base: Partial<Block> = {},
): Block | null {
  if (!isHttpUrl(href)) return null;
  const block: Block = {
    id: base.id ?? nextId(),
    type: 'linkCard',
    inlines: [{ text: '', marks: [] }],
    href: safeHref(href),
  };
  if (base.parent !== undefined) block.parent = base.parent;
  if (base.cell !== undefined) block.cell = base.cell;
  const fields = {
    title: text(data.title),
    description: text(data.description),
    siteName: text(data.siteName),
    image: safeImageSrc(data.image),
    favicon: safeImageSrc(data.favicon),
  };
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) (block as unknown as Record<string, unknown>)[k] = v;
  }
  return block;
}

/**
 * The href of a paragraph whose text is exactly one link run with an http(s) href
 * (the only blocks convertible to a card/embed), else `null`.
 */
export function linkOnlyHref(block: Block): string | null {
  if (block.type !== 'paragraph') return null;
  const runs = block.inlines.filter((r) => r.text !== '');
  if (runs.length !== 1) return null;
  const links = runs[0].marks.filter((m) => m.type === 'link');
  const link = links[0];
  if (links.length !== 1 || link?.type !== 'link' || !isHttpUrl(link.href)) return null;
  return link.href;
}

/** A paragraph holding one link (`text` defaults to the href). Keeps `id`/`parent`/`cell` from `base`. */
export function linkParagraph(href: string, text?: string, base: Partial<Block> = {}): Block {
  const block: Block = {
    id: base.id ?? nextId(),
    type: 'paragraph',
    inlines: [{ text: text || href, marks: [{ type: 'link', href }] }],
  };
  if (base.parent !== undefined) block.parent = base.parent;
  if (base.cell !== undefined) block.cell = base.cell;
  return block;
}
