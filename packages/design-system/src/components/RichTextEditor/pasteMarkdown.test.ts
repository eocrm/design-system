// @vitest-environment jsdom
// fromMarkdown needs DOMParser (via fromHtml).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { markdownFragment } from './pasteMarkdown';

describe('markdownFragment', () => {
  it('parses Markdown and autolinks bare URLs outside links and code', () => {
    const doc = markdownFragment(
      '- see https://example.com/a and **www.example.org**\n- [x](https://ex.com/b) `https://c.dev`\n\n```\nhttps://d.dev\n```',
      { autolink: true },
    );
    const [one, two, code] = doc.blocks;
    expect(one.inlines).toEqual([
      { text: 'see ', marks: [] },
      { text: 'https://example.com/a', marks: [{ type: 'link', href: 'https://example.com/a' }] },
      { text: ' and ', marks: [] },
      {
        text: 'www.example.org',
        marks: [{ type: 'bold' }, { type: 'link', href: 'https://www.example.org' }],
      },
    ]);
    // An existing link and inline code are left alone.
    expect(two.inlines.filter((r) => r.marks.some((m) => m.type === 'link'))).toHaveLength(1);
    expect(two.inlines.find((r) => r.text === 'https://c.dev')!.marks).toEqual([{ type: 'code' }]);
    expect(code.type).toBe('code_block');
    expect(code.inlines.every((r) => r.marks.length === 0)).toBe(true);
  });

  it('keeps each pasted paragraph line apart', () => {
    const doc = markdownFragment('Hi Bob,\nThanks for the **notes**.\n\nRegards,\nAlice', {
      autolink: true,
    });
    expect(doc.blocks.map((b) => b.inlines.map((r) => r.text).join(''))).toEqual([
      'Hi Bob,',
      'Thanks for the notes.',
      'Regards,',
      'Alice',
    ]);
  });

  it('leaves URLs as text with autolink off', () => {
    const doc = markdownFragment('see https://example.com/a', { autolink: false });
    expect(doc.blocks[0].inlines).toEqual([{ text: 'see https://example.com/a', marks: [] }]);
  });
});

it('the editor reaches the Markdown parser only through a dynamic import', () => {
  const dir = __dirname;
  const hits = readdirSync(dir)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'pasteMarkdown.ts')
    .flatMap((f) =>
      [
        ...readFileSync(join(dir, f), 'utf8').matchAll(
          /^\s*import\s+(?!type\b)[^;]*?from\s*'([^']+)'/gm,
        ),
      ]
        .map((m) => m[1])
        .filter((s) => /(?:fromMarkdown|mdToHtml|\/pasteMarkdown)$/.test(s))
        .map((s) => `${f}: ${s}`),
    );
  expect(hits).toEqual([]);
  expect(readFileSync(join(dir, 'RichTextEditor.tsx'), 'utf8')).toContain(
    "import('./pasteMarkdown')",
  );
});
