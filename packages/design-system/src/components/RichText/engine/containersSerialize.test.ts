// @vitest-environment jsdom
import { toHtml } from './toHtml';
import { toMarkdown } from './toMarkdown';
import { fromHtml } from './fromHtml';
import { fromMarkdown } from './fromMarkdown';
import { mdToHtml } from './mdToHtml';
import { createBlock } from './model';
import type { Block, BlockType, CalloutTone, RichDoc } from './model';

const b = (type: BlockType, id: string, parent?: string, text = id): Block =>
  createBlock(type, type === 'callout' ? '' : text, { id, parent });
const callout = (id: string, tone: CalloutTone, parent?: string, icon?: string): Block => ({
  ...b('callout', id, parent),
  tone,
  ...(icon ? { icon } : {}),
});
const toggle = (id: string, open: boolean, parent?: string, text = id): Block => ({
  ...b('toggle', id, parent, text),
  ...(open ? { defaultOpen: true } : {}),
});
const doc = (...blocks: Block[]): RichDoc => ({ blocks });

// Parsers mint fresh ids: compare structure with parents mapped to the parent's
// index in the doc.
const shape = (d: RichDoc) => {
  const at = new Map(d.blocks.map((x, i) => [x.id, i]));
  return d.blocks.map((x) => ({
    type: x.type,
    text: x.inlines.map((r) => r.text).join(''),
    ...(x.parent !== undefined ? { parent: at.get(x.parent) } : {}),
    ...(x.tone !== undefined ? { tone: x.tone } : {}),
    ...(x.icon !== undefined ? { icon: x.icon } : {}),
    ...(x.defaultOpen ? { defaultOpen: true } : {}),
    ...(x.depth ? { depth: x.depth } : {}),
  }));
};

const TONES: CalloutTone[] = ['info', 'success', 'warning', 'danger', 'neutral'];

describe('toHtml — containers', () => {
  it('emits a callout as an aside with tone and icon', () => {
    const d = doc(callout('c', 'warning', undefined, '⚠️'), b('paragraph', 'a', 'c'));
    expect(toHtml(d)).toBe(
      '<aside data-callout data-tone="warning" data-icon="⚠️"><p>a</p></aside>',
    );
  });
  it('omits data-icon when unset and falls back to info for an unknown tone', () => {
    const d = doc({ ...b('callout', 'c'), tone: 'bogus' as CalloutTone }, b('paragraph', 'a', 'c'));
    expect(toHtml(d)).toBe('<aside data-callout data-tone="info"><p>a</p></aside>');
  });
  it('drops an icon that is not a short emoji (never emits it raw)', () => {
    const d = doc(callout('c', 'info', undefined, '"><script>'), b('paragraph', 'a', 'c'));
    expect(toHtml(d)).toBe('<aside data-callout data-tone="info"><p>a</p></aside>');
  });
  it('emits a toggle as details/summary, open when defaultOpen', () => {
    const d = doc(
      toggle('t', true, undefined, 'Sum'),
      b('paragraph', 'a', 't'),
      b('paragraph', 'x'),
    );
    expect(toHtml(d)).toBe(
      '<details data-toggle open><summary>Sum</summary><p>a</p></details><p>x</p>',
    );
  });
  it('keeps a list inside a toggle separate from a following top-level list', () => {
    const d = doc(toggle('t', false), b('bullet_item', 'a', 't'), b('bullet_item', 'z'));
    expect(toHtml(d)).toBe(
      '<details data-toggle><summary>t</summary><ul><li>a</li></ul></details><ul><li>z</li></ul>',
    );
  });
  it('reads a malformed doc tolerantly (orphan child renders at top level)', () => {
    const d = doc(
      callout('c', 'info'),
      b('paragraph', 'a', 'c'),
      b('paragraph', 'x'),
      b('paragraph', 'y', 'c'),
    );
    expect(toHtml(d)).toBe('<aside data-callout data-tone="info"><p>a</p></aside><p>x</p><p>y</p>');
  });
});

const NESTED: RichDoc[] = [
  ...TONES.map((tone) => doc(callout('c', tone), b('paragraph', 'a', 'c'), b('paragraph', 'x'))),
  doc(toggle('t', true), b('paragraph', 'a', 't')),
  doc(toggle('t', false), b('paragraph', 'a', 't'), b('paragraph', 'x')),
  // toggle inside callout
  doc(
    callout('c', 'success'),
    b('paragraph', 'a', 'c'),
    toggle('t', false, 'c'),
    b('paragraph', 'y', 't'),
    b('paragraph', 'z', 'c'),
  ),
  // list inside toggle (nested depth relative to the toggle)
  doc(
    toggle('t', false),
    b('bullet_item', 'a', 't'),
    { ...b('bullet_item', 'b', 't'), depth: 1 },
    b('paragraph', 'x'),
  ),
  // callout inside toggle
  doc(
    toggle('t', true),
    callout('c', 'danger', 't'),
    b('paragraph', 'a', 'c'),
    b('paragraph', 'y', 't'),
  ),
];

describe('round trip — containers', () => {
  it.each(NESTED.map((d, i) => [i, d] as const))('HTML #%i', (_i, d) => {
    expect(shape(fromHtml(toHtml(d)))).toEqual(shape(d));
  });
  it.each(NESTED.map((d, i) => [i, d] as const))('Markdown #%i', (_i, d) => {
    expect(shape(fromMarkdown(toMarkdown(d)))).toEqual(shape(d));
  });
  it('HTML keeps the callout icon', () => {
    const d = doc(callout('c', 'warning', undefined, '🔥'), b('paragraph', 'a', 'c'));
    expect(shape(fromHtml(toHtml(d)))).toEqual(shape(d));
  });
});

describe('toMarkdown — containers', () => {
  it('writes a callout as a GitHub alert (icon not exported)', () => {
    const d = doc(
      callout('c', 'warning', undefined, '🔥'),
      b('paragraph', 'a', 'c'),
      b('paragraph', 'b', 'c'),
    );
    expect(toMarkdown(d)).toBe('> [!WARNING]\n> a\n>\n> b');
  });
  it('maps every tone to its alert type', () => {
    const types = TONES.map(
      (tone) => toMarkdown(doc(callout('c', tone), b('paragraph', 'a', 'c'))).split('\n')[0],
    );
    expect(types).toEqual([
      '> [!NOTE]',
      '> [!TIP]',
      '> [!WARNING]',
      '> [!CAUTION]',
      '> [!IMPORTANT]',
    ]);
  });
  it('writes a toggle as a raw details block', () => {
    const d = doc(
      toggle('t', false, undefined, 'Sum'),
      b('paragraph', 'a', 't'),
      b('paragraph', 'x'),
    );
    expect(toMarkdown(d)).toBe('<details>\n<summary>Sum</summary>\n\na\n\n</details>\n\nx');
  });
});

describe('fromHtml — container import', () => {
  it('a generic aside becomes an info callout; children get parent', () => {
    expect(shape(fromHtml('<aside><p>a</p></aside><p>x</p>'))).toEqual([
      { type: 'callout', text: '', tone: 'info' },
      { type: 'paragraph', text: 'a', parent: 0 },
      { type: 'paragraph', text: 'x' },
    ]);
  });
  it('validates tone and icon', () => {
    expect(
      shape(fromHtml('<aside data-callout data-tone="evil" data-icon="hello"><p>a</p></aside>'))[0],
    ).toEqual({
      type: 'callout',
      text: '',
      tone: 'info',
    });
  });
  it.each([
    ['note', 'info'],
    ['tip', 'success'],
    ['important', 'neutral'],
    ['warning', 'warning'],
    ['caution', 'danger'],
  ])('reads GitHub rendered alert markup (%s)', (kind, tone) => {
    const html = `<div class="markdown-alert markdown-alert-${kind}" dir="auto"><p class="markdown-alert-title" dir="auto"><svg></svg>Title</p><p dir="auto">Body</p></div>`;
    expect(shape(fromHtml(html))).toEqual([
      { type: 'callout', text: '', tone },
      { type: 'paragraph', text: 'Body', parent: 0 },
    ]);
  });
  it('reads a generic details element from arbitrary HTML', () => {
    const html =
      '<div><details open><summary>More <b>info</b></summary>Loose text<ul><li>a</li></ul></details></div>';
    expect(shape(fromHtml(html))).toEqual([
      { type: 'toggle', text: 'More info', defaultOpen: true },
      { type: 'paragraph', text: 'Loose text', parent: 0 },
      { type: 'bullet_item', text: 'a', parent: 0 },
    ]);
  });
  it('gives an empty container one empty paragraph (well-formed import)', () => {
    expect(shape(fromHtml('<details><summary>S</summary></details><aside></aside>'))).toEqual([
      { type: 'toggle', text: 'S' },
      { type: 'paragraph', text: '', parent: 0 },
      { type: 'callout', text: '', tone: 'info' },
      { type: 'paragraph', text: '', parent: 2 },
    ]);
  });
  it('a container inside a blockquote keeps its structure', () => {
    expect(shape(fromHtml('<blockquote><p>q</p><aside><p>a</p></aside></blockquote>'))).toEqual([
      { type: 'blockquote', text: 'q' },
      { type: 'callout', text: '', tone: 'info' },
      { type: 'paragraph', text: 'a', parent: 1 },
    ]);
  });
});

describe('mdToHtml — containers', () => {
  it('turns a GitHub alert blockquote into our aside', () => {
    expect(mdToHtml('> [!TIP]\n> a')).toBe(
      '<aside data-callout data-tone="success"><p>a</p></aside>',
    );
  });
  it('leaves an ordinary blockquote alone', () => {
    expect(mdToHtml('> [!NOPE]\n> a')).toBe('<blockquote><p>[!NOPE] a</p></blockquote>');
  });
  it('passes details through with its inner Markdown converted', () => {
    expect(mdToHtml('<details open>\n<summary>S</summary>\n\n- **a**\n\n</details>\n\nx')).toBe(
      '<details open><summary>S</summary><ul><li><strong>a</strong></li></ul></details><p>x</p>',
    );
  });
  it('reads a one-line details block', () => {
    expect(mdToHtml('<details><summary>S</summary>a</details>\n\nx')).toBe(
      '<details><summary>S</summary><p>a</p></details><p>x</p>',
    );
  });
  it('an unterminated details runs to the end', () => {
    expect(mdToHtml('<details>\n<summary>S</summary>\n\na')).toBe(
      '<details><summary>S</summary><p>a</p></details>',
    );
  });
  it('strips container tags from a raw summary so it cannot restructure the doc', () => {
    expect(mdToHtml('<details>\n<summary>a</details><aside>b</summary>\n\nc\n\n</details>')).toBe(
      '<details><summary>ab</summary><p>c</p></details>',
    );
  });
  it('an indented (code) <details> line is not an HTML block opener', () => {
    expect(mdToHtml('    <details>')).toBe('<p>&lt;details&gt;</p>');
  });
});

describe('Markdown round trip — fences and literal tags', () => {
  const code = (id: string, text: string, parent?: string): Block => ({
    ...b('code_block', id, parent, text),
  });
  it.each([
    ['a </details> line', 'x\n</details>\ny'],
    ['a <details> line', '<details>'],
    ['a ~~~ fenced-looking line', '~~~\n<details>'],
  ])('a code block with %s inside a toggle stays inside', (_n, text) => {
    const d = doc(toggle('t', false), code('k', text, 't'), b('paragraph', 'after'));
    expect(shape(fromMarkdown(toMarkdown(d)))).toEqual(shape(d));
  });
  it.each(['<details>', '</details>', '<summary>x</summary>'])(
    'a paragraph whose text is literally %s round-trips',
    (text) => {
      const d = doc(b('paragraph', 'p', undefined, text), b('paragraph', 'x'));
      expect(shape(fromMarkdown(toMarkdown(d)))).toEqual(shape(d));
    },
  );
});

describe('deep container chains (MAX_CONTAINER_DEPTH)', () => {
  it('a 10,000-deep callout chain serializes without overflowing the stack', () => {
    const blocks: Block[] = Array.from({ length: 10_000 }, (_, k) =>
      b('callout', `c${k}`, k ? `c${k - 1}` : undefined),
    );
    blocks.push(b('paragraph', 'leaf', 'c9999'));
    const doc: RichDoc = { blocks };
    expect(toHtml(doc)).toContain('<p>leaf</p>');
    expect(toMarkdown(doc)).toContain('leaf');
  });
});
