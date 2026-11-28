import { toMarkdown } from './toMarkdown';
import { createBlock } from './model';
import type { RichDoc, Block, Inline } from './model';

const para = (id: string, inlines: Inline[]): Block => ({ id, type: 'paragraph', inlines });
const link = (href: string) => ({ type: 'link' as const, href });

describe('toMarkdown — blocks', () => {
  it('serializes headings, paragraph, blockquote, code fence', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('heading', 'H', { level: 2, id: 'a' }),
        createBlock('paragraph', 'p', { id: 'b' }),
        createBlock('blockquote', 'q', { id: 'c' }),
        createBlock('code_block', 'code', { id: 'd' }),
      ],
    };
    expect(toMarkdown(doc)).toBe('## H\n\np\n\n> q\n\n```\ncode\n```');
  });

  it('serializes nested lists with 2-space indentation, consecutive items joined', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: '1', depth: 0 }),
        createBlock('bullet_item', 'b', { id: '2', depth: 1 }),
        createBlock('ordered_item', 'c', { id: '3', depth: 0 }),
      ],
    };
    // bullet(0) → bullet(1) same type → single newline; bullet → ordered differs
    // → blank line so the parser doesn't coerce the ordered item to a bullet.
    expect(toMarkdown(doc)).toBe('- a\n  - b\n\n1. c');
  });
});

describe('toMarkdown — inline', () => {
  it('wraps marks and drops underline', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          { text: 'b', marks: [{ type: 'bold' }] },
          { text: ' ', marks: [] },
          { text: 'i', marks: [{ type: 'italic' }] },
          { text: ' ', marks: [] },
          { text: 's', marks: [{ type: 'strike' }] },
          { text: ' ', marks: [] },
          { text: 'c', marks: [{ type: 'code' }] },
          { text: ' ', marks: [] },
          { text: 'u', marks: [{ type: 'underline' }] },
        ]),
      ],
    };
    expect(toMarkdown(doc)).toBe('**b** *i* ~~s~~ `c` u');
  });

  it('drops color marks (no Markdown syntax), emitting the text unchanged', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          { text: 'red', marks: [{ type: 'textColor', color: 'red' }] },
          { text: ' ', marks: [] },
          { text: 'bg', marks: [{ type: 'bgColor', color: 'green' }] },
        ]),
      ],
    };
    expect(toMarkdown(doc)).toBe('red bg');
  });

  it('keeps other marks while dropping color (color is invisible to Markdown)', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [{ text: 'hi', marks: [{ type: 'bold' }, { type: 'textColor', color: 'red' }] }]),
      ],
    };
    expect(toMarkdown(doc)).toBe('**hi**');
  });

  it('serializes a link with its (safe) href', () => {
    expect(toMarkdown({ blocks: [para('a', [{ text: 'docs', marks: [link('/u')] }])] })).toBe(
      '[docs](/u)',
    );
  });

  it('serializes a mention as plain text (lossy — id dropped)', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: 'b',
          type: 'paragraph',
          inlines: [
            { text: 'cc ', marks: [] },
            { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] },
          ],
        },
      ],
    };
    expect(toMarkdown(doc)).toBe('cc @Alice');
  });

  it('escapes inline markdown specials and a leading block marker', () => {
    expect(toMarkdown({ blocks: [para('a', [{ text: 'a*b_c', marks: [] }])] })).toBe('a\\*b\\_c');
    expect(toMarkdown({ blocks: [para('a', [{ text: '# not a heading', marks: [] }])] })).toBe(
      '\\# not a heading',
    );
  });

  it('escapes a leading "<" only when it could open an HTML block (a tag, comment or PI)', () => {
    const md = (text: string) => toMarkdown({ blocks: [para('a', [{ text, marks: [] }])] });
    expect(md('<3 you')).toBe('<3 you');
    expect(md('< 5')).toBe('< 5');
    expect(md('<details>x')).toBe('\\<details>x');
    expect(md('</div>')).toBe('\\</div>');
    expect(md('<!-- c -->')).toBe('\\<!-- c -->');
  });
});

describe('toMarkdown — attachments', () => {
  it('serializes attachments to markdown image / link', () => {
    expect(
      toMarkdown({
        blocks: [
          {
            id: 'a',
            type: 'attachment' as const,
            status: 'ready' as const,
            src: 'http://u/p.png',
            mime: 'image/png',
            alt: 'Chart',
            inlines: [],
          },
        ],
      }),
    ).toBe('![Chart](http://u/p.png)');
    expect(
      toMarkdown({
        blocks: [
          {
            id: 'b',
            type: 'attachment' as const,
            status: 'ready' as const,
            src: 'http://u/d.pdf',
            name: 'd.pdf',
            inlines: [],
          },
        ],
      }),
    ).toBe('[d.pdf](http://u/d.pdf)');
  });

  it('skips a non-ready attachment in markdown', () => {
    expect(
      toMarkdown({
        blocks: [
          {
            id: 'a',
            type: 'attachment' as const,
            status: 'error' as const,
            name: 'x',
            inlines: [],
          },
        ],
      }),
    ).toBe('');
  });
  it('drops an attachment with an unsafe src (consistent with toHtml)', () => {
    expect(
      toMarkdown({
        blocks: [
          {
            id: 'a',
            type: 'attachment' as const,
            status: 'ready' as const,
            src: 'javascript:alert(1)',
            mime: 'image/png',
            name: 'x',
            inlines: [],
          },
        ],
      }),
    ).toBe('');
  });
});

describe('toMarkdown — wave-2 blocks', () => {
  it('serializes divider, checklist, and fence info', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('divider'),
        createBlock('checklist_item', 'Buy milk', { checked: true, depth: 0 }),
        createBlock('checklist_item', 'Sub', { checked: false, depth: 1 }),
        createBlock('code_block', 'x', { language: 'foo' }),
      ],
    };
    expect(toMarkdown(doc)).toBe('---\n\n- [x] Buy milk\n  - [ ] Sub\n\n```foo\nx\n```');
  });

  it('clamps the fence info string to [\\w+#.-] (no backtick / newline escape)', () => {
    const fence = (language: string) =>
      toMarkdown({ blocks: [createBlock('code_block', 'x', { language })] });
    expect(fence('c++')).toBe('```c++\nx\n```');
    expect(fence('js```\n# pwn')).toBe('```js#pwn\nx\n```');
    expect(fence('`\n ')).toBe('```\nx\n```');
  });
});
