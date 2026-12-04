import { describe, it, expect } from 'vitest';
import {
  clampAspectRatio,
  findProvider,
  createEmbed,
  resolveEmbed,
  type EmbedProvider,
} from './embed';
import { embedProviders as P } from './embedProviders';

const all = Object.values(P);
const embedUrlOf = (p: EmbedProvider, href: string) => {
  const u = new URL(href);
  return p.match(u) ? p.embedUrl(u) : null;
};

describe('shipped providers', () => {
  const yt = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ';
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', yt],
    ['https://youtu.be/dQw4w9WgXcQ', yt],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', yt],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', yt],
  ])('youtube %s', (href, out) => expect(embedUrlOf(P.youtube, href)).toBe(out));

  it.each([
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871?dnt=1'],
    ['https://player.vimeo.com/video/76979871', 'https://player.vimeo.com/video/76979871?dnt=1'],
    [
      'https://vimeo.com/76979871/abc123def4',
      'https://player.vimeo.com/video/76979871?h=abc123def4&dnt=1',
    ],
  ])('vimeo %s', (href, out) => expect(embedUrlOf(P.vimeo, href)).toBe(out));

  const id = '0123456789abcdef0123456789abcdef';
  it.each([
    [`https://www.loom.com/share/${id}`, `https://www.loom.com/embed/${id}`],
    [`https://loom.com/embed/${id}`, `https://www.loom.com/embed/${id}`],
  ])('loom %s', (href, out) => expect(embedUrlOf(P.loom, href)).toBe(out));

  it.each(['file', 'design', 'proto', 'board'])('figma /%s/', (kind) => {
    const href = `https://www.figma.com/${kind}/AbC123/Name?node-id=1-2`;
    expect(embedUrlOf(P.figma, href)).toBe(
      `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(href)}`,
    );
  });

  it('rejects look-alike hosts, http and bad ids', () => {
    for (const href of [
      'https://youtube.com.evil.io/watch?v=dQw4w9WgXcQ',
      'https://evil.io/youtube.com/watch?v=dQw4w9WgXcQ',
      'https://vimeo.com.evil.io/76979871',
      'https://loom.com.evil.io/share/0123456789abcdef0123456789abcdef',
      'https://figma.com.evil.io/file/AbC/x',
      'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=short',
      'https://www.figma.com/community/file/1',
    ]) {
      expect(findProvider(href, all)).toBeNull();
    }
  });

  it('findProvider picks by match and refuses non-http hrefs', () => {
    expect(findProvider('https://youtu.be/dQw4w9WgXcQ', all)).toBe(P.youtube);
    expect(findProvider('javascript:x', all)).toBeNull();
  });

  it('is frozen', () => {
    expect(Object.isFrozen(P)).toBe(true);
    expect(Object.isFrozen(P.youtube)).toBe(true);
  });
});

describe('createEmbed', () => {
  it('stores the safeHref-normalised href, as createLinkCard does', () => {
    expect(createEmbed(' https://youtu.be/dQw4w9WgXcQ\n', P.youtube).href).toBe(
      'https://youtu.be/dQw4w9WgXcQ',
    );
  });
});

it("vimeo's allow includes encrypted-media (its player needs it)", () => {
  expect(P.vimeo.allow).toBe('encrypted-media; fullscreen; picture-in-picture');
});

describe('resolveEmbed', () => {
  const href = 'https://youtu.be/dQw4w9WgXcQ';
  const block = createEmbed(href, P.youtube);
  it('resolves a valid embed', () => {
    const r = resolveEmbed(block, [P.youtube])!;
    expect(r.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(r.provider).toBe(P.youtube);
    expect(r.aspectRatio).toBeCloseTo(16 / 9);
    expect(r.title).toBe('');
    expect(r.sandbox).toBe(P.youtube.sandbox);
  });
  it('is null for unknown key, unlisted provider, no providers, non-matching href', () => {
    expect(resolveEmbed({ ...block, provider: 'nope' }, [P.youtube])).toBeNull();
    expect(resolveEmbed(block, [P.vimeo])).toBeNull();
    expect(resolveEmbed(block, undefined)).toBeNull();
    expect(resolveEmbed({ ...block, href: 'https://vimeo.com/1' }, [P.youtube])).toBeNull();
    expect(resolveEmbed({ ...block, href: 'javascript:x' }, [P.youtube])).toBeNull();
  });
  it('is null when the provider returns http, null or the host origin', () => {
    const mk = (embedUrl: EmbedProvider['embedUrl']): EmbedProvider => ({ ...P.youtube, embedUrl });
    expect(resolveEmbed(block, [mk(() => 'http://x.io/e')])).toBeNull();
    expect(resolveEmbed(block, [mk(() => null)])).toBeNull();
    expect(resolveEmbed(block, [mk(() => 'not a url')])).toBeNull();
    expect(resolveEmbed(block, [mk(() => 'https://host.app/e')], 'https://host.app')).toBeNull();
    expect(resolveEmbed(block, [mk(() => 'https://host.app/e')])).not.toBeNull();
  });
  it('clamps a hostile aspectRatio', () => {
    expect(resolveEmbed({ ...block, aspectRatio: 99 }, [P.youtube])!.aspectRatio).toBe(4);
    expect(resolveEmbed({ ...block, aspectRatio: NaN }, [P.youtube])!.aspectRatio).toBeCloseTo(
      16 / 9,
    );
  });
});

describe('clampAspectRatio', () => {
  it('clamps and falls back', () => {
    expect(clampAspectRatio(NaN)).toBe(16 / 9);
    expect(clampAspectRatio(0.1)).toBe(0.25);
    expect(clampAspectRatio(10)).toBe(4);
    expect(clampAspectRatio('2')).toBe(16 / 9);
    expect(clampAspectRatio(2)).toBe(2);
  });
});
