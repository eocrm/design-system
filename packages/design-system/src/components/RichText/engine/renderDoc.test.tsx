import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nProvider } from '../../../i18n';
import { ru } from '../../../i18n/ru';
import { renderDoc } from './renderDoc';
import type { RenderDocOptions } from './renderDoc';
import { createBlock } from './model';
import { MAX_CONTAINER_DEPTH } from './containers';
import type { Block, RichDoc } from './model';

function html(doc: RichDoc): string {
  const { container } = render(<>{renderDoc(doc)}</>);
  return container.innerHTML;
}

describe('renderDoc', () => {
  it('renders block types to semantic elements', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('heading', 'H', { level: 2, id: '1' }),
        createBlock('paragraph', 'P', { id: '2' }),
        createBlock('blockquote', 'Q', { id: '3' }),
        createBlock('code_block', 'C', { id: '4' }),
      ],
    };
    const out = html(doc);
    expect(out).toContain('<h2>H</h2>');
    expect(out).toContain('<p>P</p>');
    expect(out).toContain('<blockquote>Q</blockquote>');
    expect(out).toContain('<pre><code>C</code></pre>');
  });

  it('nests inline marks deterministically (link outermost, code innermost)', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'x', marks: [{ type: 'bold' }, { type: 'italic' }] }],
        },
      ],
    };
    expect(html(doc)).toContain('<strong><em>x</em></strong>');
  });

  it('renders a link with href', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'go', marks: [{ type: 'link', href: '/docs' }] }],
        },
      ],
    };
    expect(html(doc)).toContain('<a href="/docs" rel="noopener noreferrer">go</a>');
  });

  it('groups consecutive bullet items into one <ul>', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'one', { id: '1' }),
        createBlock('bullet_item', 'two', { id: '2' }),
        createBlock('paragraph', 'after', { id: '3' }),
      ],
    };
    const out = html(doc);
    expect(out).toContain('<ul><li>one</li><li>two</li></ul>');
    expect(out).toContain('<p>after</p>');
  });

  it('nests deeper-depth items as a child list', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: '1', depth: 0 }),
        createBlock('bullet_item', 'b', { id: '2', depth: 1 }),
      ],
    };
    expect(html(doc)).toContain('<ul><li>a<ul><li>b</li></ul></li></ul>');
  });

  it('renders ordered-list items into an <ol>', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('ordered_item', 'one', { id: '1' }),
        createBlock('ordered_item', 'two', { id: '2' }),
      ],
    };
    expect(html(doc)).toContain('<ol><li>one</li><li>two</li></ol>');
  });

  it('renders a nested ordered list inside a bullet list (mixed types by depth)', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: '1', depth: 0 }),
        createBlock('ordered_item', 'b', { id: '2', depth: 1 }),
      ],
    };
    expect(html(doc)).toContain('<ul><li>a<ol><li>b</li></ol></li></ul>');
  });

  it('renders three depth levels', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: '1', depth: 0 }),
        createBlock('bullet_item', 'b', { id: '2', depth: 1 }),
        createBlock('bullet_item', 'c', { id: '3', depth: 2 }),
      ],
    };
    expect(html(doc)).toContain('<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li></ul>');
  });

  it('does NOT drop items when depth jumps non-monotonically (normalizes gaps)', () => {
    // depths [0, 2, 1] used to drop "b" (the deeper run was overwritten). The
    // normalizer clamps to [0, 1, 1], so a is the parent of siblings b and c.
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: '1', depth: 0 }),
        createBlock('bullet_item', 'b', { id: '2', depth: 2 }),
        createBlock('bullet_item', 'c', { id: '3', depth: 1 }),
      ],
    };
    const out = html(doc);
    expect(out).toContain('b');
    expect(out).toContain('c');
    expect(out).toBe('<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>');
  });

  it('nests multiple marks including a link in deterministic order', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [
            {
              text: 'x',
              marks: [{ type: 'code' }, { type: 'link', href: '/d' }, { type: 'bold' }],
            },
          ],
        },
      ],
    };
    // link outermost, then bold, then code innermost
    expect(html(doc)).toContain(
      '<a href="/d" rel="noopener noreferrer"><strong><code>x</code></strong></a>',
    );
  });

  it('renders heading levels 1 and 3', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('heading', 'One', { level: 1, id: '1' }),
        createBlock('heading', 'Three', { level: 3, id: '2' }),
      ],
    };
    const out = html(doc);
    expect(out).toContain('<h1>One</h1>');
    expect(out).toContain('<h3>Three</h3>');
  });

  it('renders an empty doc as nothing', () => {
    expect(html({ blocks: [] })).toBe('');
  });

  it('sanitizes unsafe link schemes (no href) and keeps safe ones', () => {
    const bad: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'x', marks: [{ type: 'link', href: 'javascript:alert(1)' }] }],
        },
      ],
    };
    const out = html(bad);
    expect(out).toContain('<a rel="noopener noreferrer">x</a>'); // no href attribute
    expect(out).not.toContain('javascript:');

    const good: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'x', marks: [{ type: 'link', href: 'https://x.com' }] }],
        },
      ],
    };
    expect(html(good)).toContain('href="https://x.com"');
    expect(html(good)).toContain('rel="noopener noreferrer"');

    const rel: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'x', marks: [{ type: 'link', href: '/docs' }] }],
        },
      ],
    };
    expect(html(rel)).toContain('href="/docs"');

    const protoRel: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [{ text: 'x', marks: [{ type: 'link', href: '//evil.com' }] }],
        },
      ],
    };
    // protocol-relative URLs are blocked (no href), not treated as relative
    expect(html(protoRel)).toContain('<a rel="noopener noreferrer">x</a>');
    expect(html(protoRel)).not.toContain('evil.com');
  });

  it('renders code_block content as plain text (ignores marks)', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'code_block',
          inlines: [{ text: 'const x = 1', marks: [{ type: 'bold' }] }],
        },
      ],
    };
    expect(html(doc)).toContain('<pre><code>const x = 1</code></pre>');
  });
});

it('renders a mention mark as a data-mention span containing the chip text', () => {
  const doc: RichDoc = {
    blocks: [
      {
        id: 'b',
        type: 'paragraph',
        inlines: [
          { text: 'hi ', marks: [] },
          { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] },
        ],
      },
    ],
  };
  const { container } = render(<>{renderDoc(doc)}</>);
  const chip = container.querySelector('[data-mention]') as HTMLElement;
  expect(chip).not.toBeNull();
  expect(chip.tagName).toBe('SPAN');
  expect(chip).toHaveAttribute('data-mention-id', 'u1');
  expect(chip).toHaveAttribute('data-mention-label', 'Alice');
  expect(chip.textContent).toBe('@Alice');
});

describe('renderDoc editable option', () => {
  it('adds data-block-id to block elements when editable', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'hi', { id: 'b1' })] };
    const { container } = render(<>{renderDoc(doc, { editable: true })}</>);
    expect(container.querySelector('[data-block-id="b1"]')?.tagName).toBe('P');
  });

  it('renders an empty editable block with a <br>', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '', { id: 'b1' })] };
    const { container } = render(<>{renderDoc(doc, { editable: true })}</>);
    expect(container.querySelector('[data-block-id="b1"]')?.innerHTML).toBe('<br>');
  });

  it('puts data-block-id on each list item when editable', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'a', { id: 'l1' }),
        createBlock('bullet_item', 'b', { id: 'l2' }),
      ],
    };
    const { container } = render(<>{renderDoc(doc, { editable: true })}</>);
    expect(container.querySelectorAll('li[data-block-id]')).toHaveLength(2);
  });

  it('read-only output is unchanged (no data-block-id)', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'hi', { id: 'b1' })] };
    expect(html(doc)).toBe('<p>hi</p>');
  });
});

describe('renderDoc renderLink option', () => {
  it('renderLink substitutes a link node in the viewer', () => {
    const doc = {
      blocks: [createBlock('paragraph', 'x', { marks: [{ type: 'link', href: 'https://a.com' }] })],
    };
    const { container } = render(
      <div>{renderDoc(doc, { renderLink: ({ href }) => <span data-chip>{href}</span> })}</div>,
    );
    expect(container.querySelector('[data-chip]')).not.toBeNull();
    expect(container.querySelector('a')).toBeNull();
  });

  it('editable mode wraps a custom link return in an atomic widget; a fallback return is not wrapped', () => {
    const doc = {
      blocks: [
        createBlock('paragraph', 'abc', { marks: [{ type: 'link', href: 'https://a.com' }] }),
      ],
    };
    const custom = render(
      <div>
        {renderDoc(doc, {
          editable: true,
          renderLink: ({ href }) => <span data-chip>{href}</span>,
        })}
      </div>,
    );
    const w = custom.container.querySelector('[data-rich-link]');
    expect(w).not.toBeNull();
    expect(w!.getAttribute('data-len')).toBe('3'); // model run text length
    expect(w!.getAttribute('contenteditable')).toBe('false');

    const fb = render(
      <div>{renderDoc(doc, { editable: true, renderLink: (_l, fallback) => fallback })}</div>,
    );
    expect(fb.container.querySelector('[data-rich-link]')).toBeNull(); // plain link stays editable
    expect(fb.container.querySelector('a')).not.toBeNull();
  });

  it('coalesces a same-href link split across runs into ONE chip', () => {
    // Two adjacent runs share the same link href (e.g. internal bold, or HTML import).
    const doc = {
      blocks: [
        {
          id: 'b1',
          type: 'paragraph' as const,
          inlines: [
            { text: 'ab', marks: [{ type: 'link' as const, href: 'https://a.com' }] },
            {
              text: 'cd',
              marks: [{ type: 'link' as const, href: 'https://a.com' }, { type: 'bold' as const }],
            },
          ],
        },
      ],
    };
    let calls = 0;
    const chips = render(
      <div>
        {renderDoc(doc, {
          renderLink: ({ href, text }) => {
            calls += 1;
            return (
              <span data-chip data-text={text}>
                {href}
              </span>
            );
          },
        })}
      </div>,
    );
    // One chip for the whole span, with the concatenated text — not one per run.
    expect(chips.container.querySelectorAll('[data-chip]')).toHaveLength(1);
    expect(chips.container.querySelector('[data-chip]')!.getAttribute('data-text')).toBe('abcd');
    expect(calls).toBe(1);

    // Editable: a single widget whose data-len is the full span length (4).
    const ed = render(
      <div>
        {renderDoc(doc, {
          editable: true,
          renderLink: ({ href }) => <span data-chip>{href}</span>,
        })}
      </div>,
    );
    const widgets = ed.container.querySelectorAll('[data-rich-link]');
    expect(widgets).toHaveLength(1);
    expect(widgets[0].getAttribute('data-len')).toBe('4');
  });
});

describe('renderDoc renderMention option', () => {
  // A doc with one mention run ("hi " + "@Alice").
  const mentionDoc = () => ({
    blocks: [
      {
        id: 'b',
        type: 'paragraph' as const,
        inlines: [
          { text: 'hi ', marks: [] },
          { text: '@Alice', marks: [{ type: 'mention' as const, id: 'u1', label: 'Alice' }] },
        ],
      },
    ],
  });

  it('renderMention substitutes a custom node (read-only)', () => {
    const { container } = render(
      <>{renderDoc(mentionDoc(), { renderMention: ({ label }) => <button>{label}!</button> })}</>,
    );
    expect(container.querySelector('button')?.textContent).toBe('Alice!');
  });

  it('renderMention declining (returns defaultNode) keeps the default mention span', () => {
    const { container } = render(
      <>{renderDoc(mentionDoc(), { renderMention: (_m, def) => def })}</>,
    );
    expect(container.querySelector('[data-mention]')).toBeTruthy();
    expect(container.querySelector('button')).toBeNull();
  });

  it('on the editable surface a substituted mention is an atomic widget with data-len', () => {
    const { container } = render(
      <>
        {renderDoc(mentionDoc(), {
          editable: true,
          renderMention: ({ label }) => <button>{label}</button>,
        })}
      </>,
    );
    const w = container.querySelector('[data-rich-mention]')!;
    expect(w).toHaveAttribute('contenteditable', 'false');
    expect(w).toHaveAttribute('data-len', '6'); // '@Alice'.length
  });

  it('coalesces a same-id/label mention split across runs into ONE widget', () => {
    const doc = {
      blocks: [
        {
          id: 'b',
          type: 'paragraph' as const,
          inlines: [
            { text: '@Al', marks: [{ type: 'mention' as const, id: 'u1', label: 'Alice' }] },
            {
              text: 'ice',
              marks: [
                { type: 'mention' as const, id: 'u1', label: 'Alice' },
                { type: 'bold' as const },
              ],
            },
          ],
        },
      ],
    };
    let calls = 0;
    const { container } = render(
      <>
        {renderDoc(doc, {
          renderMention: ({ id }) => {
            calls += 1;
            return <button data-id={id}>chip</button>;
          },
        })}
      </>,
    );
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(calls).toBe(1);

    const ed = render(
      <>{renderDoc(doc, { editable: true, renderMention: () => <button>chip</button> })}</>,
    );
    const widgets = ed.container.querySelectorAll('[data-rich-mention]');
    expect(widgets).toHaveLength(1);
    expect(widgets[0].getAttribute('data-len')).toBe('6'); // "@Alice"
  });

  it('renderMention composes with renderLink', () => {
    const doc = {
      blocks: [
        {
          id: 'b',
          type: 'paragraph' as const,
          inlines: [
            { text: 'x', marks: [{ type: 'link' as const, href: 'https://a' }] },
            { text: '@Bob', marks: [{ type: 'mention' as const, id: 'u2', label: 'Bob' }] },
          ],
        },
      ],
    };
    const { container } = render(
      <>
        {renderDoc(doc, {
          renderLink: (_l, def) => def,
          renderMention: ({ label }) => <button>{label}</button>,
        })}
      </>,
    );
    expect(container.querySelector('a')).toBeTruthy();
    expect(container.querySelector('button')?.textContent).toBe('Bob');
  });
});

describe('renderDoc color marks', () => {
  const colorDoc = (mark: { type: 'textColor' | 'bgColor'; color: string }): RichDoc => ({
    blocks: [{ id: '1', type: 'paragraph', inlines: [{ text: 'x', marks: [mark] }] }],
  });

  it('renders a textColor mark as a span with the resolved color var (read-only)', () => {
    const { container } = render(<>{renderDoc(colorDoc({ type: 'textColor', color: 'red' }))}</>);
    const span = container.querySelector('span');
    expect(span).not.toBeNull();
    // 'red' is a DEFAULT — resolves to the semantic danger token, not the palette.
    expect(span!.style.color).toBe('var(--color-danger)');
    expect(span!.textContent).toBe('x');
  });

  it('renders a palette-extra textColor mark with the categorical palette var (read-only)', () => {
    const { container } = render(<>{renderDoc(colorDoc({ type: 'textColor', color: 'coral' }))}</>);
    const span = container.querySelector('span');
    expect(span).not.toBeNull();
    expect(span!.style.color).toBe('var(--color-palette-coral-fg)');
  });

  it('renders a bgColor mark as a span with the resolved background var (read-only)', () => {
    const { container } = render(<>{renderDoc(colorDoc({ type: 'bgColor', color: 'green' }))}</>);
    const span = container.querySelector('span');
    expect(span).not.toBeNull();
    expect(span!.style.backgroundColor).toBe('var(--color-success-bg-subtle)');
  });

  it('renders color spans on the editable surface too', () => {
    const { container } = render(
      <>{renderDoc(colorDoc({ type: 'textColor', color: 'red' }), { editable: true })}</>,
    );
    expect(container.querySelector('span')!.style.color).toBe('var(--color-danger)');
    const bg = render(
      <>{renderDoc(colorDoc({ type: 'bgColor', color: 'green' }), { editable: true })}</>,
    );
    expect(bg.container.querySelector('span')!.style.backgroundColor).toBe(
      'var(--color-success-bg-subtle)',
    );
  });

  it('an unknown color key renders no wrapper span (no empty style)', () => {
    const { container } = render(<>{renderDoc(colorDoc({ type: 'textColor', color: 'mauve' }))}</>);
    expect(container.querySelector('span')).toBeNull();
    expect(container.textContent).toBe('x');
  });

  it('nests coexisting text+bg colors with textColor OUTSIDE bgColor (MARK_ORDER)', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: '1',
          type: 'paragraph',
          inlines: [
            {
              text: 'x',
              marks: [
                { type: 'textColor', color: 'red' },
                { type: 'bgColor', color: 'green' },
              ],
            },
          ],
        },
      ],
    };
    const { container } = render(<>{renderDoc(doc)}</>);
    // textColor is the OUTER span (MARK_ORDER: textColor before bgColor)…
    const outer = container.querySelector('span');
    expect(outer).not.toBeNull();
    expect(outer!.style.color).toBe('var(--color-danger)');
    // …with the bgColor span nested directly inside.
    const inner = outer!.querySelector('span');
    expect(inner).not.toBeNull();
    expect(inner!.style.backgroundColor).toBe('var(--color-success-bg-subtle)');
    expect(inner!.textContent).toBe('x');
  });
});

it('renders an attachment block as a contenteditable=false figure', () => {
  const doc = {
    blocks: [
      {
        id: 'a',
        type: 'attachment' as const,
        status: 'ready' as const,
        src: 'http://u/p.png',
        mime: 'image/png',
        name: 'p.png',
        inlines: [],
      },
    ],
  };
  const { container } = render(
    <I18nProvider locale="en">{renderDoc(doc, { editable: true })}</I18nProvider>,
  );
  const fig = container.querySelector('figure[data-block-id="a"]');
  expect(fig).toBeTruthy();
  expect(fig).toHaveAttribute('contenteditable', 'false');
  expect(fig).toHaveAttribute('data-attachment');
});

it('stamps data-align on a centered attachment figure', () => {
  const doc = {
    blocks: [
      {
        id: 'a',
        type: 'attachment' as const,
        status: 'ready' as const,
        src: 'http://u/p.png',
        mime: 'image/png',
        name: 'p',
        align: 'center' as const,
        inlines: [],
      },
    ],
  };
  const { container } = render(
    <I18nProvider locale="en">{renderDoc(doc, { editable: true })}</I18nProvider>,
  );
  expect(container.querySelector('figure[data-block-id="a"]')).toHaveAttribute(
    'data-align',
    'center',
  );
});

describe('renderDoc per-block memoization', () => {
  // renderDoc returns the array of top-level block elements; cast for ref checks.
  const blockEls = (doc: RichDoc, opts?: RenderDocOptions): ReactElement[] =>
    renderDoc(doc, opts) as unknown as ReactElement[];

  it('returns the SAME element reference for an unchanged block across renders (cache hit)', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('paragraph', 'one', { id: 'p1' }),
        createBlock('heading', 'two', { level: 2, id: 'h1' }),
      ],
    };
    const a = blockEls(doc);
    const b = blockEls(doc); // same doc → same block refs → same opts → cache hit
    expect(a[0]).toBe(b[0]);
    expect(a[1]).toBe(b[1]);
  });

  it('rebuilds only the changed block; an unchanged sibling keeps its element reference', () => {
    const p1 = createBlock('paragraph', 'one', { id: 'p1' });
    const p2 = createBlock('paragraph', 'two', { id: 'p2' });
    const out1 = blockEls({ blocks: [p1, p2] });

    // Edit p1 → a NEW object; p2 keeps its reference (immutable-engine invariant).
    const p1b = createBlock('paragraph', 'one-edited', { id: 'p1' });
    const out2 = blockEls({ blocks: [p1b, p2] });

    expect(out2[0]).not.toBe(out1[0]); // changed block → new element
    expect(out2[1]).toBe(out1[1]); // unchanged sibling → same element (cache hit)
  });

  it('caches the COMPLETE top-level element including its React key', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'x', { id: 'pk' })] };
    const el = blockEls(doc)[0];
    expect(el.key).toBe('pk'); // the cached element carries its key
    expect(blockEls(doc)[0]).toBe(el); // and the same keyed instance is reused
  });

  it('a different renderLink identity invalidates the cache (options are part of the key)', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'x', { id: 'p1' })] };
    const a = blockEls(doc, { renderLink: (_l, def) => def });
    const b = blockEls(doc, { renderLink: (_l, def) => def }); // different fn identity
    expect(a[0]).not.toBe(b[0]);
  });

  it('a different renderMention identity invalidates the cache', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'x', { id: 'p1' })] };
    const a = blockEls(doc, { renderMention: (_m, def) => def });
    const b = blockEls(doc, { renderMention: (_m, def) => def }); // different fn identity
    expect(a[0]).not.toBe(b[0]);
  });

  it('the editable flag is part of the cache key', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'x', { id: 'p1' })] };
    const ro = blockEls(doc);
    const ed = blockEls(doc, { editable: true });
    expect(ro[0]).not.toBe(ed[0]);
  });

  it('does NOT cache list items: a sibling depth change rebuilds the list with correct nesting', () => {
    // `c` keeps its reference across both docs, but its nesting changes when `b`'s
    // depth changes — proving the list path is rebuilt every render, never reused.
    const a = createBlock('bullet_item', 'a', { id: 'l1', depth: 0 });
    const c = createBlock('bullet_item', 'c', { id: 'l3', depth: 1 });

    const b1 = createBlock('bullet_item', 'b', { id: 'l2', depth: 1 });
    expect(html({ blocks: [a, b1, c] })).toBe('<ul><li>a<ul><li>b</li><li>c</li></ul></li></ul>');

    // Change ONLY b's depth (new b object); a and c keep their references.
    const b2 = createBlock('bullet_item', 'b', { id: 'l2', depth: 0 });
    expect(html({ blocks: [a, b2, c] })).toBe('<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>');
  });

  it('inline run keys fold in the mark signature (clean remount on a formatting change)', () => {
    // Two runs that differ only by formatting. Their React keys must carry the mark
    // signature, not just the array index — so when a run gains/loses a mark in the
    // editor, React replaces its subtree instead of re-wrapping a live
    // contentEditable text node in place (the cause of stray leftover text / colors
    // resetting on numeric content).
    const doc: RichDoc = {
      blocks: [
        {
          id: 'b1',
          type: 'paragraph',
          inlines: [
            { text: '42', marks: [{ type: 'bold' }] },
            { text: '43', marks: [] },
          ],
        },
      ],
    };
    const out = renderDoc(doc, { editable: true }) as ReactElement<{
      children: ReactElement[];
    }>[];
    const runs = out[0].props.children;
    expect(runs.map((r) => r.key)).toEqual(['0:bold', '1:']);
    // Same run text but different marks ⇒ a different key (forces remount).
    const colored = renderDoc(
      { blocks: [{ id: 'b1', type: 'paragraph', inlines: [{ text: '42', marks: [] }] }] },
      { editable: true },
    ) as ReactElement<{ children: ReactElement[] }>[];
    const plainKey = colored[0].props.children[0].key;
    expect(plainKey).toBe('0:');
    expect(plainKey).not.toBe('0:bold');
  });
});

describe('renderDoc — wave 2 blocks (DS-99/101/104)', () => {
  it('divider: read-only <hr> (separator), editable void figure', () => {
    const doc: RichDoc = { blocks: [createBlock('divider', '', { id: 'd1' })] };
    const { container, getByRole, unmount } = render(<>{renderDoc(doc)}</>);
    expect(getByRole('separator')).toBe(container.firstElementChild);
    expect(container.innerHTML).toBe('<hr>');
    unmount();
    expect(render(<>{renderDoc(doc, { editable: true })}</>).container.innerHTML).toBe(
      '<figure data-block-id="d1" contenteditable="false"><hr></figure>',
    );
  });

  it('checklist checkbox: named by its text, reflects checked, disabled without a handler', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('checklist_item', 'Buy milk', { id: 'c1', checked: true }),
        createBlock('checklist_item', 'Walk dog', { id: 'c2' }),
      ],
    };
    const { getByRole, container } = render(<>{renderDoc(doc)}</>);
    expect(container.querySelector('ul')).toHaveAttribute('data-type', 'checklist');
    const milk = getByRole('checkbox', { name: 'Buy milk' });
    expect(milk).toBeChecked();
    expect(milk).toBeDisabled();
    expect(getByRole('checkbox', { name: 'Walk dog' })).not.toBeChecked();
  });

  it.each([false, true])(
    'checklist <ul> keeps list semantics (role="list", editable=%s)',
    (editable) => {
      const doc: RichDoc = { blocks: [createBlock('checklist_item', 'a', { id: 'c1' })] };
      const { getByRole } = render(<>{renderDoc(doc, { editable })}</>);
      expect(getByRole('list')).toHaveAttribute('data-type', 'checklist');
      expect(getByRole('list').getAttribute('role')).toBe('list');
    },
  );

  it('empty checklist item falls back to the i18n label', () => {
    const doc: RichDoc = { blocks: [createBlock('checklist_item', '', { id: 'c1' })] };
    const { getByRole } = render(<I18nProvider locale="en">{renderDoc(doc)}</I18nProvider>);
    expect(getByRole('checkbox', { name: 'Checklist item' })).toBeInTheDocument();
  });

  it('clicking an operable checkbox calls onToggleCheck(id, !checked)', async () => {
    const onToggleCheck = vi.fn();
    const doc: RichDoc = {
      blocks: [createBlock('checklist_item', 'Done', { id: 'id', checked: true })],
    };
    const { getByRole } = render(<>{renderDoc(doc, { onToggleCheck })}</>);
    const box = getByRole('checkbox', { name: 'Done' });
    expect(box).toBeEnabled();
    await userEvent.click(box);
    expect(onToggleCheck).toHaveBeenCalledWith('id', false);
  });

  it('editable checkbox sits in a non-editable widget outside the text span', () => {
    const doc: RichDoc = { blocks: [createBlock('checklist_item', 'T', { id: 'c1' })] };
    const { container } = render(<>{renderDoc(doc, { editable: true })}</>);
    const li = container.querySelector('li[data-block-id="c1"]')!;
    expect(li.querySelector('input')!.parentElement).toHaveAttribute('contenteditable', 'false');
    expect(li.querySelector('#c1-label')).toHaveTextContent('T');
  });

  it('editable checkbox: disabled without a handler, enabled with one', () => {
    const doc: RichDoc = { blocks: [createBlock('checklist_item', 'T', { id: 'c1' })] };
    const bare = render(<>{renderDoc(doc, { editable: true })}</>);
    expect(bare.getByRole('checkbox')).toBeDisabled();
    bare.unmount();
    const wired = render(<>{renderDoc(doc, { editable: true, onToggleCheck: () => {} })}</>);
    expect(wired.getByRole('checkbox')).toBeEnabled();
  });

  it('a checklist between two ordered runs yields ol, ul, ol', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('ordered_item', 'a', { id: 'o1' }),
        createBlock('checklist_item', 'b', { id: 'c1' }),
        createBlock('ordered_item', 'c', { id: 'o2' }),
      ],
    };
    const { container } = render(<>{renderDoc(doc)}</>);
    expect([...container.children].map((el) => el.tagName)).toEqual(['OL', 'UL', 'OL']);
  });

  it('a type switch at a nested depth keeps both nested lists under their parent', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('bullet_item', 'p', { id: 'b1' }),
        createBlock('bullet_item', 'x', { id: 'b2', depth: 1 }),
        createBlock('checklist_item', 'y', { id: 'c1', depth: 1 }),
      ],
    };
    const { container } = render(<>{renderDoc(doc)}</>);
    const parent = container.querySelector('ul > li')!;
    expect([...parent.children].map((el) => el.tagName)).toEqual(['UL', 'UL']);
    expect(parent.children[1]).toHaveAttribute('data-type', 'checklist');
  });

  // Review Focus 3: literal innerHTML captured at 4567eda6 (before wave-2 rendering).
  it('pre-existing block types render byte-identical to before wave 2', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: 'p1',
          type: 'paragraph',
          inlines: [
            { text: 'a ', marks: [] },
            { text: 'x', marks: [{ type: 'code' }, { type: 'bold' }] },
          ],
        },
        createBlock('bullet_item', 'b', { id: 'l1', depth: 0 }),
        createBlock('ordered_item', 'o', { id: 'l2', depth: 0 }),
        createBlock('heading', 'H', { id: 'h1', level: 2 }),
      ],
    };
    expect(html(doc)).toBe(
      '<p>a <strong><code>x</code></strong></p><ul><li>b</li></ul><ol><li>o</li></ol><h2>H</h2>',
    );
    expect(render(<>{renderDoc(doc, { editable: true })}</>).container.innerHTML).toBe(
      '<p data-block-id="p1">a <strong><code>x</code></strong></p><ul><li data-block-id="l1">b</li></ul><ol><li data-block-id="l2">o</li></ol><h2 data-block-id="h1">H</h2>',
    );
  });

  it('a language-less code block keeps its <pre><code> (read-only only adds Copy)', () => {
    const doc: RichDoc = { blocks: [createBlock('code_block', 'let a = 1;\nb', { id: 'c1' })] };
    expect(render(<>{renderDoc(doc, { editable: true })}</>).container.innerHTML).toBe(
      '<pre data-block-id="c1"><code>let a = 1;\nb</code></pre>',
    );
    const { container } = render(<>{renderDoc(doc)}</>);
    expect(container.querySelector('pre')!.outerHTML).toBe('<pre><code>let a = 1;\nb</code></pre>');
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelector('[data-block-id]')).toBeNull();
  });
});

describe('renderDoc — callout and toggle (DS-100/102)', () => {
  const callout = (id: string, extra: Partial<Block> = {}): Block => ({
    ...createBlock('callout', '', { id }),
    ...extra,
  });
  const toggle = (id: string, summary: string, extra: Partial<Block> = {}): Block => ({
    ...createBlock('toggle', summary, { id }),
    ...extra,
  });
  const ed = (doc: RichDoc) => render(<>{renderDoc(doc, { editable: true })}</>).container;
  const ro = (doc: RichDoc) => render(<>{renderDoc(doc)}</>).container;

  it.each([
    ['info', 'Note:'],
    ['success', 'Tip:'],
    ['neutral', 'Important:'],
    ['warning', 'Warning:'],
    ['danger', 'Caution:'],
  ] as const)(
    'read-only %s callout: aside with hidden "%s" label + decorative icon',
    (tone, label) => {
      const c = ro({
        blocks: [
          callout('c', { tone }),
          createBlock('paragraph', 'Body', { id: 'p', parent: 'c' }),
        ],
      });
      const aside = c.querySelector(`aside[data-tone="${tone}"]`)!;
      expect(aside).not.toBeNull();
      expect(aside.textContent).toBe(`${label}Body`);
      expect(aside.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(aside.querySelector('p')).toHaveTextContent('Body');
    },
  );

  it('a callout without tone reads as info; an emoji replaces the tone icon', () => {
    const c = ro({
      blocks: [
        callout('c', { icon: '🔥' }),
        createBlock('paragraph', 'B', { id: 'p', parent: 'c' }),
      ],
    });
    const aside = c.querySelector('aside')!;
    expect(aside).toHaveAttribute('data-tone', 'info');
    expect(aside.querySelector('svg')).toBeNull();
    expect(aside.querySelector('[aria-hidden="true"]')).toHaveTextContent('🔥');
    expect(aside.textContent).toBe('🔥Note:B');
  });

  it('read-only toggle: native details/summary, open from defaultOpen', () => {
    const c = ro({
      blocks: [
        toggle('t1', 'Open me', { defaultOpen: true }),
        createBlock('paragraph', 'inside', { id: 'p1', parent: 't1' }),
        toggle('t2', 'Closed'),
        createBlock('paragraph', 'hidden', { id: 'p2', parent: 't2' }),
      ],
    });
    const [d1, d2] = [...c.querySelectorAll('details')];
    expect(d1).toHaveAttribute('open');
    expect(d2).not.toHaveAttribute('open');
    expect(d1.querySelector('summary')).toHaveTextContent('Open me');
    expect(d1.querySelector('summary svg')).toHaveAttribute('aria-hidden', 'true');
    expect(d1).toHaveTextContent('inside');
    expect(d2).toHaveTextContent('hidden');
    expect(c.children).toHaveLength(2);
  });

  it('a list inside a callout nests by its own depths and does not merge with the list after', () => {
    const c = ro({
      blocks: [
        callout('c'),
        createBlock('bullet_item', 'a', { id: 'a', parent: 'c', depth: 0 }),
        createBlock('bullet_item', 'b', { id: 'b', parent: 'c', depth: 1 }),
        createBlock('bullet_item', 'z', { id: 'z', depth: 0 }),
      ],
    });
    const aside = c.querySelector('aside')!;
    expect(aside.querySelector('ul > li > ul > li')).toHaveTextContent('b');
    expect(aside.querySelectorAll('li')).toHaveLength(2);
    expect([...c.children].map((el) => el.tagName)).toEqual(['ASIDE', 'UL']);
    expect(c.lastElementChild).toHaveTextContent('z');
  });

  it('nested containers render inside their parent', () => {
    const c = ro({
      blocks: [
        toggle('t', 'S', { defaultOpen: true }),
        callout('c', { parent: 't', tone: 'warning' }),
        createBlock('paragraph', 'deep', { id: 'p', parent: 'c' }),
        createBlock('paragraph', 'after', { id: 'q', parent: 't' }),
      ],
    });
    expect(c.querySelector('details aside p')).toHaveTextContent('deep');
    expect(c.querySelector('details > div > p')).toHaveTextContent('after');
    expect(c.children).toHaveLength(1);
  });

  it('editable markup: callout and toggle wrappers carry data-container-id', () => {
    const c = ed({
      blocks: [
        callout('c', { tone: 'success' }),
        createBlock('paragraph', 'x', { id: 'p', parent: 'c' }),
        toggle('t', 'Sum'),
        createBlock('paragraph', 'y', { id: 'q', parent: 't' }),
      ],
    });
    // The callout's chrome (icon island, tone name) is covered in RichTextEditor tests.
    const aside = c.querySelector('aside')!;
    expect(aside).toHaveAttribute('data-container-id', 'c');
    expect(aside).toHaveAttribute('data-tone', 'success');
    expect(aside.querySelector(':scope > [data-callout-body]')!.innerHTML).toBe(
      '<p data-block-id="p">x</p>',
    );
    expect(c.querySelector('div[data-container-id="t"]')!.outerHTML).toBe(
      '<div data-container-id="t"><p data-block-id="t" id="t-label">Sum</p>' +
        '<div id="t-body"><p data-block-id="q">y</p></div></div>',
    );
  });

  it('editable toggle body id uses idPrefix', () => {
    const { container } = render(
      <>{renderDoc({ blocks: [toggle('t', 'S')] }, { editable: true, idPrefix: 'r1' })}</>,
    );
    expect(container.querySelector('#r1-t-body')).not.toBeNull();
  });

  // Review Focus 2: malformed docs from a peer.
  it('empty containers: read-only renders the chrome only, editable adds a virtual empty paragraph', () => {
    const doc: RichDoc = { blocks: [callout('c'), toggle('t', 'S')] };
    const r = ro(doc);
    expect(r.querySelector('aside')!.textContent).toBe('Note:');
    expect(r.querySelector('details')).toHaveTextContent('S');
    expect(r.querySelectorAll('p')).toHaveLength(0);
    const e = ed(doc);
    expect(e.querySelector('aside > div > p:not([data-block-id])')!.innerHTML).toBe('<br>');
    expect(e.querySelector('#t-body > p:not([data-block-id])')!.innerHTML).toBe('<br>');
  });

  it('orphans (deleted parent, or separated from the container) render at top level', () => {
    const c = ro({
      blocks: [
        createBlock('paragraph', 'orphan', { id: 'o', parent: 'gone' }),
        callout('c'),
        createBlock('paragraph', 'in', { id: 'i', parent: 'c' }),
        createBlock('paragraph', 'between', { id: 'b' }),
        createBlock('paragraph', 'separated', { id: 's', parent: 'c' }),
        createBlock('bullet_item', 'li', { id: 'l', parent: 'p-not-container' }),
      ],
    });
    expect([...c.children].map((el) => el.tagName)).toEqual(['P', 'ASIDE', 'P', 'P', 'UL']);
    expect(c.querySelector('aside')).toHaveTextContent('in');
    expect(c.querySelector('aside')).not.toHaveTextContent('separated');
  });

  it('read-only callout is a role="note" aside, not an unnamed landmark', () => {
    const c = ro({
      blocks: [callout('c'), createBlock('paragraph', 'B', { id: 'p', parent: 'c' })],
    });
    expect(c.querySelector('aside')).toHaveAttribute('role', 'note');
  });

  it('an empty read-only toggle summary still has an accessible name', () => {
    const c = ro({ blocks: [toggle('t', ''), toggle('u', 'Named')] });
    const [empty, named] = [...c.querySelectorAll('summary')];
    expect(empty.textContent).toBe('Toggle');
    expect(named.textContent).toBe('Named');
  });

  it('read-only toggle summary renders links and mentions non-interactively', () => {
    const renderLink = vi.fn(() => <button type="button">chip</button>);
    const renderMention = vi.fn(() => <button type="button">who</button>);
    const doc: RichDoc = {
      blocks: [
        {
          ...toggle('t', ''),
          inlines: [
            { text: 'see ', marks: [] },
            { text: 'docs', marks: [{ type: 'link', href: 'https://e.x' }] },
            { text: '@Ann', marks: [{ type: 'mention', id: 'u1', label: 'Ann' }] },
          ],
        },
      ],
    };
    const { container } = render(<>{renderDoc(doc, { renderLink, renderMention })}</>);
    const summary = container.querySelector('summary')!;
    expect(summary.querySelector('a, button')).toBeNull();
    expect(summary).toHaveTextContent('see docs@Ann');
    expect(summary.querySelector('[data-mention-id="u1"]')).not.toBeNull();
    expect(renderLink).not.toHaveBeenCalled();
    expect(renderMention).not.toHaveBeenCalled();
    // Editable mode keeps the normal inline rendering.
    const e = render(<>{renderDoc(doc, { editable: true })}</>).container;
    expect(e.querySelector('[data-block-id="t"] a')).toHaveAttribute('href', 'https://e.x');
  });

  // 200 deep proves the cap (render never nests past it); the engine's 10,000-deep
  // hostile chains are covered cheaply in containers / containersSerialize tests.
  it('a 200-deep container chain renders in both modes nested no deeper than the cap', () => {
    const N = 200;
    const blocks: Block[] = [];
    for (let k = 0; k < N; k += 1) blocks.push(callout(`c${k}`, k ? { parent: `c${k - 1}` } : {}));
    blocks.push(createBlock('paragraph', 'leaf', { id: 'leaf', parent: `c${N - 1}` }));
    const doc: RichDoc = { blocks };
    const notes = (leaf: Element | null) => {
      let n = 0;
      for (let el = leaf?.parentElement; el; el = el.parentElement)
        if (el.tagName === 'ASIDE') n += 1;
      return n;
    };
    const r = ro(doc);
    const roLeaf = [...r.querySelectorAll('p')].find((p) => p.textContent === 'leaf') ?? null;
    expect(roLeaf).not.toBeNull();
    expect(notes(roLeaf)).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
    const edLeaf = ed(doc).querySelector('[data-block-id="leaf"]');
    expect(edLeaf).not.toBeNull();
    expect(notes(edLeaf)).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
  });

  // Review Focus 5: literal innerHTML captured at 6e1e8aad (before wave-3 rendering).
  it('pre-existing documents render byte-identical to before wave 3', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: 'p1',
          type: 'paragraph',
          inlines: [
            { text: 'a ', marks: [] },
            { text: 'x', marks: [{ type: 'bold' }, { type: 'link', href: 'https://e.x' }] },
          ],
        },
        createBlock('heading', 'H', { id: 'h1', level: 2 }),
        createBlock('bullet_item', 'b', { id: 'l1' }),
        createBlock('bullet_item', 'b2', { id: 'l2', depth: 3 }),
        createBlock('checklist_item', 'c', { id: 'c1', checked: true }),
        createBlock('ordered_item', 'o', { id: 'o1' }),
        createBlock('blockquote', 'Q', { id: 'q1' }),
        createBlock('divider', '', { id: 'd1' }),
        createBlock('paragraph', '', { id: 'p2' }),
        {
          id: 'm1',
          type: 'paragraph',
          inlines: [
            { text: 'hi ', marks: [] },
            { text: '@Ann', marks: [{ type: 'mention', id: 'u1', label: 'Ann' }] },
          ],
        },
        {
          id: 'a1',
          type: 'attachment',
          inlines: [],
          status: 'ready',
          src: 'https://x.test/chart.png',
          mime: 'image/png',
          name: 'chart.png',
          alt: 'Q3 chart',
          width: 320,
        },
      ],
    };
    expect(render(<>{renderDoc(doc, { idPrefix: 'x' })}</>).container.innerHTML).toBe(
      '<p>a <a href="https://e.x" rel="noopener noreferrer"><strong>x</strong></a></p><h2>H</h2><ul><li>b<ul><li>b2</li></ul></li></ul><ul data-type="checklist" role="list"><li><input disabled="" aria-labelledby="x-c1-label" type="checkbox" checked=""><span id="x-c1-label">c</span></li></ul><ol><li>o</li></ol><blockquote>Q</blockquote><hr><p></p>' +
        '<p>hi <span data-mention="true" data-mention-id="u1" data-mention-label="Ann">@Ann</span></p><figure contenteditable="false" data-attachment=""><img class="_attachmentImg_438fdb" alt="Q3 chart" width="320" src="https://x.test/chart.png"></figure>',
    );
    expect(
      render(<>{renderDoc(doc, { editable: true, idPrefix: 'x' })}</>).container.innerHTML,
    ).toBe(
      '<p data-block-id="p1">a <a href="https://e.x" rel="noopener noreferrer"><strong>x</strong></a></p><h2 data-block-id="h1">H</h2><ul><li data-block-id="l1">b<ul><li data-block-id="l2">b2</li></ul></li></ul><ul data-type="checklist" role="list"><li data-block-id="c1"><span contenteditable="false"><input disabled="" aria-labelledby="x-c1-label" type="checkbox" checked=""></span><span id="x-c1-label">c</span></li></ul><ol><li data-block-id="o1">o</li></ol><blockquote data-block-id="q1">Q</blockquote><figure data-block-id="d1" contenteditable="false"><hr></figure><p data-block-id="p2"><br></p>' +
        '<p data-block-id="m1">hi <span data-mention="true" data-mention-id="u1" data-mention-label="Ann">@Ann</span></p><figure data-block-id="a1" contenteditable="false" data-attachment=""><img class="_attachmentImg_438fdb" alt="Q3 chart" width="320" src="https://x.test/chart.png"></figure>',
    );
  });
});

// Wave 3b (DS-97) — tables. renderDoc owns the read-only and the editable markup.
describe('renderDoc — tables (DS-97)', () => {
  const table = (id: string, extra: Partial<Block> = {}): Block => ({
    ...createBlock('table', '', { id }),
    rowIds: ['r1', 'r2'],
    colIds: ['c1', 'c2'],
    ...extra,
  });
  const cellP = (id: string, text: string, cell: string | undefined, parent = 't') =>
    createBlock('paragraph', text, { id, parent, ...(cell === undefined ? {} : { cell }) });
  const ro = (doc: RichDoc) => render(<>{renderDoc(doc)}</>).container;
  const ed = (doc: RichDoc) => render(<>{renderDoc(doc, { editable: true })}</>).container;
  const grid = (c: Element) =>
    [...c.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => td.textContent));

  // Literal innerHTML captured at 9857320e, before table rendering.
  it('callout and toggle docs render byte-identical to before tables', () => {
    const doc: RichDoc = {
      blocks: [
        { ...createBlock('callout', '', { id: 'c' }), tone: 'warning' },
        createBlock('paragraph', 'in', { id: 'p', parent: 'c' }),
        createBlock('bullet_item', 'li', { id: 'l', parent: 'c' }),
        { ...createBlock('toggle', 'Sum', { id: 't' }), defaultOpen: true },
        createBlock('paragraph', 'body', { id: 'q', parent: 't' }),
        createBlock('callout', '', { id: 'e' }),
      ],
    };
    expect(ro(doc).innerHTML).toBe(
      '<aside role=\"note\" data-tone=\"warning\"><span data-callout-icon=\"\" aria-hidden=\"true\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-triangle-alert\" aria-hidden=\"true\"><path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"></path><path d=\"M12 9v4\"></path><path d=\"M12 17h.01\"></path></svg></span><div data-callout-body=\"\"><span class=\"_root_ee69b9\" data-rich-text-chrome=\"\">Warning:</span><p>in</p><ul><li>li</li></ul></div></aside><details open=\"\"><summary><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-chevron-right\" aria-hidden=\"true\" data-toggle-chevron=\"\"><path d=\"m9 18 6-6-6-6\"></path></svg>Sum</summary><div data-toggle-body=\"\"><p>body</p></div></details><aside role=\"note\" data-tone=\"info\"><span data-callout-icon=\"\" aria-hidden=\"true\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-info\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M12 16v-4\"></path><path d=\"M12 8h.01\"></path></svg></span><div data-callout-body=\"\"><span class=\"_root_ee69b9\" data-rich-text-chrome=\"\">Note:</span></div></aside>',
    );
    expect(
      render(<>{renderDoc(doc, { editable: true, idPrefix: 'x' })}</>).container.innerHTML,
    ).toBe(
      '<aside role=\"note\" aria-label=\"Warning:\" data-container-id=\"c\" data-tone=\"warning\"><span data-callout-icon=\"\" aria-hidden=\"true\" contenteditable=\"false\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-triangle-alert\" aria-hidden=\"true\"><path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"></path><path d=\"M12 9v4\"></path><path d=\"M12 17h.01\"></path></svg></span><div data-callout-body=\"\"><p data-block-id=\"p\">in</p><ul><li data-block-id=\"l\">li</li></ul></div></aside><div data-container-id=\"t\"><p data-block-id=\"t\" id=\"x-t-label\">Sum</p><div id=\"x-t-body\"><p data-block-id=\"q\">body</p></div></div><aside role=\"note\" aria-label=\"Note:\" data-container-id=\"e\" data-tone=\"info\"><span data-callout-icon=\"\" aria-hidden=\"true\" contenteditable=\"false\"><svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-info\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M12 16v-4\"></path><path d=\"M12 8h.01\"></path></svg></span><div data-callout-body=\"\"><p><br></p></div></aside>',
    );
  });

  /** Make every read-only table box overflow sideways (jsdom has no layout). */
  const overflowing = () => {
    const w = (n: number) =>
      function (this: HTMLElement) {
        return this.hasAttribute('data-table-scroll') ? n : 0;
      };
    const a = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(w(500));
    const b = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(w(100));
    onTestFinished(() => {
      a.mockRestore();
      b.mockRestore();
    });
  };

  it('read-only: a table that fits is a plain box — no region, label or Tab stop', () => {
    const c = ro({ blocks: [table('t'), cellP('a', 'A', 'r1:c1')] });
    const box = c.querySelector('[data-table-scroll]')!;
    expect(box.firstElementChild!.tagName).toBe('TABLE');
    expect(box).not.toHaveAttribute('role');
    expect(box).not.toHaveAttribute('aria-label');
    expect(box).not.toHaveAttribute('tabindex');
  });

  it('read-only: an overflowing table is a labelled, focusable scroll region; header cells scoped', () => {
    overflowing();
    const c = ro({
      blocks: [
        table('t', { headerRow: true }),
        cellP('a', 'A', 'r1:c1'),
        cellP('b', 'B', 'r1:c2'),
        cellP('d', 'D', 'r2:c2'),
        cellP('x', 'X', 'r2:c1'),
      ],
    });
    const region = c.querySelector('[role=region]')!;
    expect(region).toHaveAttribute('aria-label', 'Table');
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region.firstElementChild!.tagName).toBe('TABLE');
    // Cell order in the array is free: rows × columns decide placement.
    expect(grid(c)).toEqual([
      ['A', 'B'],
      ['X', 'D'],
    ]);
    const ths = [...c.querySelectorAll('thead th')];
    expect(ths).toHaveLength(2);
    ths.forEach((th) => expect(th).toHaveAttribute('scope', 'col'));
    expect(c.querySelectorAll('tbody td')).toHaveLength(2);
    expect(c.querySelector('[data-block-id], [data-cell], [data-container-id]')).toBeNull();
  });

  it('without headerRow every row is a body row of td cells', () => {
    const c = ro({ blocks: [table('t'), cellP('a', 'A', 'r1:c1')] });
    expect(c.querySelector('thead, th')).toBeNull();
    expect(c.querySelectorAll('tbody td')).toHaveLength(4);
  });

  it('the region label is translated', () => {
    overflowing();
    const { container } = render(
      <I18nProvider locale="ru" messages={ru}>
        {renderDoc({ blocks: [table('t')] })}
      </I18nProvider>,
    );
    expect(container.querySelector('[role=region]')).toHaveAttribute('aria-label', 'Таблица');
  });

  it('colWidths render as a colgroup of percentages; invalid or missing ones share the rest (as toHtml)', () => {
    const c = ro({
      blocks: [
        table('t', { colIds: ['c1', 'c2', 'c3'], colWidths: { c1: 0.25, c2: 2, gone: 0.5 } }),
      ],
    });
    const cols = [...c.querySelectorAll('colgroup > col')] as HTMLElement[];
    expect(cols.map((col) => col.style.width)).toEqual(['25%', '37.5%', '37.5%']);
    expect(ro({ blocks: [table('t')] }).querySelector('colgroup')).toBeNull();
  });

  it('cells hold rich content: lists group per cell and nested containers recurse', () => {
    const c = ro({
      blocks: [
        table('t'),
        createBlock('bullet_item', 'i1', { id: 'l1', parent: 't', cell: 'r1:c1' }),
        createBlock('bullet_item', 'o1', { id: 'o1', parent: 't', cell: 'r1:c2' }),
        createBlock('bullet_item', 'i2', { id: 'l2', parent: 't', cell: 'r1:c1' }),
        { ...createBlock('callout', '', { id: 'co', parent: 't', cell: 'r2:c1' }), tone: 'info' },
        createBlock('paragraph', 'inside', { id: 'ci', parent: 'co' }),
      ],
    });
    const first = c.querySelector('td')!;
    expect(first.querySelectorAll('ul')).toHaveLength(1);
    expect(first.querySelector('ul')!.textContent).toBe('i1i2');
    expect(c.querySelectorAll('tr')[1].querySelector('td aside')).toHaveTextContent('inside');
  });

  // Review Focus 1: peer-made grids.
  it('tolerant: stale cells hidden, cell-less child in the first cell, duplicate ids once, empty grids', () => {
    const c = ro({
      blocks: [
        table('t', { rowIds: ['r1', 'r1', 'r2'], colIds: ['c1'] }),
        cellP('s', 'stale', 'gone:c1'),
        createBlock('callout', '', { id: 'sc', parent: 't', cell: 'r9:c1' }),
        cellP('si', 'stale-inner', undefined, 'sc'),
        cellP('n', 'nocell', undefined),
        cellP('b', 'B', 'r2:c1'),
      ],
    });
    expect(grid(c)).toEqual([['nocell'], ['B']]);
    expect(c).not.toHaveTextContent('stale');
    for (const t of [
      table('t', { rowIds: [] }),
      table('t', { colIds: [] }),
      table('t', { rowIds: 'x' as never }),
    ]) {
      expect(() => ro({ blocks: [t, cellP('a', 'A', undefined)] })).not.toThrow();
      expect(() => ed({ blocks: [t, cellP('a', 'A', undefined)] })).not.toThrow();
    }
    expect(ro({ blocks: [table('t', { rowIds: [] })] }).querySelector('table')).toBeNull();
  });

  it('editable markup: data-table container → scroll wrapper → table with data-cell cells', () => {
    const c = ed({
      blocks: [table('t', { headerRow: true }), cellP('a', 'A', 'r1:c1'), cellP('d', 'D', 'r2:c2')],
    });
    const box = c.querySelector('div[data-container-id=t]')!;
    expect(box).toHaveAttribute('data-table');
    expect(box.firstElementChild!.firstElementChild!.tagName).toBe('TABLE');
    expect(
      [...c.querySelectorAll('[data-cell]')].map(
        (el) => `${el.tagName}:${el.getAttribute('data-cell')}`,
      ),
    ).toEqual(['TH:r1:c1', 'TH:r1:c2', 'TD:r2:c1', 'TD:r2:c2']);
    expect(c.querySelector('th')).toHaveAttribute('scope', 'col');
    // Each cell's blocks sit in one body wrapper (the gap between them is its flex gap).
    expect(c.querySelector('[data-cell="r1:c1"]')!.innerHTML).toBe(
      '<div data-cell-body=""><p data-block-id="a">A</p></div>',
    );
    // An empty cell: a virtual empty paragraph with no block anchor.
    expect(c.querySelector('[data-cell="r1:c2"]')!.innerHTML).toBe(
      '<div data-cell-body=""><p><br></p></div>',
    );
    // Not a region / Tab stop inside the editing surface.
    expect(c.querySelector('[role=region], [tabindex]')).toBeNull();
  });

  it('read-only: an empty header cell is still named (axe empty-table-header); body cells are not', () => {
    const doc: RichDoc = {
      blocks: [
        table('t', { headerRow: true, colIds: ['c1', 'c2', 'c3'] }),
        cellP('e', '', 'r1:c2'),
        cellP('h', 'Name', 'r1:c3'),
      ],
    };
    const c = ro(doc);
    expect([...c.querySelectorAll('th')].map((th) => th.textContent)).toEqual([
      'Empty column',
      'Empty column',
      'Name',
    ]);
    expect(c.querySelector('th [data-rich-text-chrome]')).not.toBeNull();
    expect(c.querySelector('td [data-rich-text-chrome]')).toBeNull();
    const ruC = render(
      <I18nProvider locale="ru" messages={ru}>
        {renderDoc(doc)}
      </I18nProvider>,
    ).container;
    expect(ruC.querySelector('th')!.textContent).toBe('Пустой столбец');
    // Editable: no placeholder text inside the editing surface; the name is an attribute.
    const edC = ed(doc);
    expect(edC.querySelector('[data-rich-text-chrome]')).toBeNull();
    expect([...edC.querySelectorAll('th')].map((th) => th.getAttribute('aria-label'))).toEqual([
      'Empty column',
      'Empty column',
      null,
    ]);
  });

  it('SCSS: every block after the first in a cell gets the same gap, surface blocks included', () => {
    const scss = readFileSync(resolve(__dirname, '../_prose.scss'), 'utf8');
    const body = scss.match(/:where\(\[data-cell-body\]\) \{[\s\S]*?\n {2}\}/)![0];
    expect(body).toMatch(/display: flex;/);
    expect(body).toMatch(/flex-direction: column;/);
    expect(body).toMatch(/gap: var\(--rich-text-table-cell-gap\);/);
    expect(scss).not.toMatch(/padding-block-start: var\(--rich-text-table-cell-gap\)/);
  });

  // Review Focus 4: jsdom has no layout, so the stylesheet carries the guarantee.
  it('SCSS: the scroll region scrolls horizontally inside its parent and rings on keyboard focus', () => {
    const scss = readFileSync(resolve(__dirname, '../_prose.scss'), 'utf8');
    const wrap = scss.match(/:where\(\[data-table-scroll\]\) \{[\s\S]*?\n {2}\}/)![0];
    expect(wrap).toMatch(/overflow-x: auto;/);
    expect(wrap).toMatch(/max-inline-size: 100%;/);
    expect(wrap).toMatch(/contain: inline-size;/);
    expect(scss).toMatch(/:where\(\[data-table-scroll\]\):focus-visible \{\s*@include focus-ring/);
  });
});

describe('renderDoc — list type boundaries (DS-107)', () => {
  it('closes the list on a bullet/ordered switch at the same depth', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('ordered_item', 'a', { id: 'a', depth: 0 }),
        createBlock('bullet_item', 'b', { id: 'b', depth: 0 }),
      ],
    };
    const { container } = render(<>{renderDoc(doc)}</>);
    expect(container.querySelectorAll('ol')).toHaveLength(1);
    expect(container.querySelectorAll('ul')).toHaveLength(1);
    expect(container.querySelector('ol')!.textContent).toBe('a');
  });
});
