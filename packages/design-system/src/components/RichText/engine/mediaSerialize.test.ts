// @vitest-environment jsdom
import { toHtml } from './toHtml';
import { toMarkdown } from './toMarkdown';
import { fromHtml } from './fromHtml';
import { degradeMedia } from './media';
import { createLinkCard, linkParagraph } from './linkCard';
import { createEmbed, embedProviders } from './embed';
import { createBlock } from './model';
import type { Block, RichDoc } from './model';

const yt = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const card = (): Block =>
  createLinkCard('https://example.com/a?x=1&y=2', {
    title: 'A <b> "title"',
    description: 'Desc',
    siteName: 'Example',
    image: 'https://example.com/i.png',
    favicon: 'https://example.com/f.ico',
  })!;
const strip = (b: Block) => ({ ...b, id: '' });

describe('link card / embed serialization', () => {
  it('card → HTML with data attrs and escaped text', () => {
    const html = toHtml({ blocks: [card()] });
    expect(html).toContain('<a data-link-card href="https://example.com/a?x=1&amp;y=2"');
    expect(html).toContain('data-site-name="Example"');
    expect(html).toContain('data-image="https://example.com/i.png"');
    expect(html).toContain('&lt;b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('card round-trips', () => {
    const c = card();
    const back = fromHtml(toHtml({ blocks: [c] })).blocks;
    expect(back.map(strip)).toEqual([strip(c)]);
  });

  it('embed round-trips; iframe only with providers and never read back', () => {
    const e = {
      ...createEmbed(yt, embedProviders.youtube),
      title: 'Clip',
      align: 'center' as const,
    };
    const plain = toHtml({ blocks: [e] });
    expect(plain).not.toContain('<iframe');
    const withIframe = toHtml({ blocks: [e] }, { embeds: [embedProviders.youtube] });
    expect(withIframe).toContain('src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"');
    expect(fromHtml(withIframe).blocks.map(strip)).toEqual([strip(e)]);
    expect(fromHtml(plain).blocks.map(strip)).toEqual([strip(e)]);
  });

  it('ignores an iframe src and an unknown provider still imports as embed', () => {
    const html = `<figure data-embed data-provider="nope"><iframe src="https://evil.test/x"></iframe><figcaption><a href="${yt}">${yt}</a></figcaption></figure>`;
    const [b] = fromHtml(html).blocks;
    expect(b).toMatchObject({ type: 'embed', href: yt, provider: 'nope' });
    expect(JSON.stringify(b)).not.toContain('evil');
  });

  it('unsafe card href imports as plain text; bad embed href as text', () => {
    const [p] = fromHtml('<a data-link-card href="javascript:x">hi</a>').blocks;
    expect(p.type).toBe('paragraph');
    expect(p.inlines.some((r) => r.marks.some((m) => m.type === 'link'))).toBe(false);
    const [q] = fromHtml(
      '<figure data-embed data-provider="youtube"><figcaption><a href="javascript:x">cap</a></figcaption></figure>',
    ).blocks;
    expect(q.type).toBe('paragraph');
    expect(q.inlines[0].text).toBe('cap');
  });

  it('drops a data: image on import and clamps the aspect ratio', () => {
    const c = fromHtml(
      '<a data-link-card href="https://e.com" data-title="T" data-image="data:image/png;base64,AA">T</a>',
    ).blocks[0];
    expect(c.image).toBeUndefined();
    const e = fromHtml(
      `<figure data-embed data-provider="youtube" data-aspect-ratio="99"><a href="${yt}">x</a></figure>`,
    ).blocks[0];
    expect(e.aspectRatio).toBe(4);
  });

  it('markdown matches the existing link export', () => {
    const md = toMarkdown({
      blocks: [
        card(),
        createEmbed(yt, embedProviders.youtube),
        createLinkCard('https://e.com/_', { title: '' })!,
      ],
    });
    const ref = toMarkdown({
      blocks: [
        linkParagraph('https://example.com/a?x=1&y=2', 'A <b> "title"'),
        linkParagraph(yt),
        linkParagraph('https://e.com/_'),
      ],
    });
    expect(md).toBe(ref);
    expect(md.split('\n\n')[0]).toBe('[A <b> "title"](https://example.com/a?x=1&y=2)');
  });
});

describe('degradeMedia', () => {
  const doc = (): RichDoc => {
    const t = createBlock('table', '', { id: 't' });
    const e = {
      ...createEmbed(yt, embedProviders.youtube, { id: 'e', parent: 't', cell: 'r:c' }),
      title: 'Clip',
    };
    return { blocks: [t, e, card()] };
  };

  it('turns a disabled embed in a cell into a link paragraph keeping parent/cell', () => {
    const out = degradeMedia(doc(), { embed: false, linkCard: true });
    expect(out.blocks[1]).toMatchObject({ id: 'e', type: 'paragraph', parent: 't', cell: 'r:c' });
    expect(out.blocks[1].inlines[0]).toEqual({ text: 'Clip', marks: [{ type: 'link', href: yt }] });
    expect(out.blocks[2].type).toBe('linkCard');
  });

  it('returns the same ref when nothing changes', () => {
    const d = doc();
    expect(degradeMedia(d, { embed: true, linkCard: true })).toBe(d);
  });
});
