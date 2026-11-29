import { describe, it, expect } from 'vitest';
import type { Block } from './model';
import { isHttpUrl, safeImageSrc, createLinkCard, linkOnlyHref, linkParagraph } from './linkCard';

const para = (inlines: Block['inlines']): Block => ({ id: 'p', type: 'paragraph', inlines });
const link = (text: string, href: string) => ({ text, marks: [{ type: 'link' as const, href }] });

describe('isHttpUrl', () => {
  it('accepts absolute http(s) only', () => {
    expect(isHttpUrl('https://a.b/x')).toBe(true);
    for (const s of [
      '/x',
      'mailto:a@b',
      'javascript:alert(1)',
      'java\tscript:x',
      '//evil',
      'https://',
    ]) {
      expect(isHttpUrl(s)).toBe(false);
    }
  });
});

describe('safeImageSrc', () => {
  it('drops data:, relative and missing', () => {
    expect(safeImageSrc('data:image/png;base64,x')).toBeUndefined();
    expect(safeImageSrc('/a.png')).toBeUndefined();
    expect(safeImageSrc(undefined)).toBeUndefined();
    expect(safeImageSrc('https://a.b/i.png')).toBe('https://a.b/i.png');
  });
});

describe('createLinkCard', () => {
  it('returns null for an unsafe href', () => {
    expect(createLinkCard('javascript:x', { title: 't' })).toBeNull();
  });
  it('drops unsafe images, keeps safe favicon and parent/cell', () => {
    const b = createLinkCard(
      'https://a.b',
      { title: 't', image: '/rel.png', favicon: 'https://a.b/f.ico' },
      { parent: 'c', cell: 'r:c' },
    )!;
    expect(b.type).toBe('linkCard');
    expect(b.image).toBeUndefined();
    expect(b.favicon).toBe('https://a.b/f.ico');
    expect(b.parent).toBe('c');
    expect(b.cell).toBe('r:c');
  });
  it('trims and caps text at 300', () => {
    const b = createLinkCard('https://a.b', { title: ` ${'x'.repeat(1000)} `, description: '  ' })!;
    expect(b.title).toHaveLength(300);
    expect(b.description).toBeUndefined();
  });
});

describe('linkOnlyHref', () => {
  it('is the href only for a single-link paragraph', () => {
    expect(linkOnlyHref(para([link('x', 'https://a.b')]))).toBe('https://a.b');
    expect(linkOnlyHref(para([link('x', 'https://a.b'), { text: ' more', marks: [] }]))).toBeNull();
    expect(linkOnlyHref(para([link('x', 'https://a.b'), link('y', 'https://c.d')]))).toBeNull();
    expect(linkOnlyHref(para([link('x', 'mailto:a@b')]))).toBeNull();
    expect(linkOnlyHref({ ...para([link('x', 'https://a.b')]), type: 'heading' })).toBeNull();
  });
  it('round-trips with linkParagraph', () => {
    const p = linkParagraph('https://a.b', undefined, { parent: 'c' });
    expect(p.parent).toBe('c');
    expect(linkOnlyHref(p)).toBe('https://a.b');
  });
});
