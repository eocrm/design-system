// @vitest-environment jsdom
import { toHtml } from './toHtml';
import { toMarkdown } from './toMarkdown';
import { fromHtml } from './fromHtml';
import { degradeMedia } from './media';
import { createLinkCard, linkParagraph } from './linkCard';
import { createEmbed } from './embed';
import { embedProviders } from './embedProviders';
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
  it('card → HTML exports only safe image / favicon URLs', () => {
    const html = toHtml({
      blocks: [{ ...card(), image: 'javascript:alert(1)', favicon: 'data:image/png;base64,AA' }],
    });
    expect(html).not.toContain('data-image');
    expect(html).not.toContain('data-favicon');
  });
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

  it('imports a card inside a blockquote as a card, not quote text', () => {
    const d = fromHtml(
      '<blockquote><a data-link-card href="https://e.com" data-title="T">T</a></blockquote>',
    );
    expect(d.blocks.map((b) => b.type)).toEqual(['linkCard']);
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

describe('containers and edge cases', () => {
  const shape = (d: RichDoc) =>
    d.blocks.map((x) => ({
      type: x.type,
      parent: x.parent === undefined ? undefined : d.blocks.findIndex((y) => y.id === x.parent),
      cell: x.cell === undefined ? undefined : 'cell',
    }));
  const media = (parent: string, cell?: string): Block[] => [
    { ...card(), id: 'c', parent, ...(cell ? { cell } : {}) },
    { ...createEmbed(yt, embedProviders.youtube), id: 'e', parent, ...(cell ? { cell } : {}) },
  ];

  it('round-trips in a table cell', () => {
    const t: Block = { ...createBlock('table', '', { id: 't' }), rowIds: ['r'], colIds: ['k'] };
    const d: RichDoc = { blocks: [t, ...media('t', 'r:k')] };
    const back = fromHtml(toHtml(d));
    expect(shape(back)).toEqual(shape(d));
    expect(back.blocks[1].cell).toBe(back.blocks[2].cell);
    expect(back.blocks[1].cell).toBeDefined();
    expect(back.blocks.map((x) => x.type)).toEqual(['table', 'linkCard', 'embed']);
  });

  it('round-trips in a callout', () => {
    const d: RichDoc = { blocks: [createBlock('callout', '', { id: 'k' }), ...media('k')] };
    const back = fromHtml(toHtml(d));
    expect(shape(back)).toEqual(shape(d));
    expect(back.blocks[1].href).toBe(d.blocks[1].href);
  });

  it('empty output for a non-http card in Markdown and a provider-less embed in HTML', () => {
    expect(toMarkdown({ blocks: [{ ...card(), href: 'mailto:a@b.c' }] })).toBe('');
    expect(
      toHtml({ blocks: [{ ...createEmbed(yt, embedProviders.youtube), provider: undefined }] }),
    ).toBe('');
  });

  it('caps an imported provider key at 64 chars', () => {
    const k = 'x'.repeat(100);
    const e = fromHtml(`<figure data-embed data-provider="${k}"><a href="${yt}">x</a></figure>`)
      .blocks[0];
    expect(e.provider).toHaveLength(64);
  });
});

describe('embed width', () => {
  it('round-trips width and align', () => {
    const e = { ...createEmbed(yt, embedProviders.youtube), width: 480, align: 'center' as const };
    const [back] = fromHtml(toHtml({ blocks: [e] })).blocks;
    expect(back).toMatchObject({ width: 480, align: 'center' });
  });

  it.each([NaN, -5, 0, Infinity])('writes no data-width for %s', (width) => {
    const e = { ...createEmbed(yt, embedProviders.youtube), width };
    expect(toHtml({ blocks: [e] })).not.toContain('data-width');
  });
});
