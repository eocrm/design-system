// @vitest-environment jsdom
import { fromHtml } from './fromHtml';
import { toHtml } from './toHtml';
import { fromMarkdown } from './fromMarkdown';
import { MAX_CONTAINER_DEPTH } from './containers';
import { runsText } from './inlines';
import type { Block, RichDoc } from './model';

const text = (b: Block) => runsText(b.inlines);

describe('fromHtml — blocks', () => {
  it('maps headings (h4–h6 clamp to level 3) and paragraphs', () => {
    const d = fromHtml('<h1>A</h1><h2>B</h2><h5>C</h5><p>D</p>');
    expect(d.blocks.map((b) => [b.type, b.level, text(b)])).toEqual([
      ['heading', 1, 'A'],
      ['heading', 2, 'B'],
      ['heading', 3, 'C'],
      ['paragraph', undefined, 'D'],
    ]);
  });

  it('maps a blockquote (inner paragraphs → blockquote blocks)', () => {
    const d = fromHtml('<blockquote><p>one</p><p>two</p></blockquote>');
    expect(d.blocks.map((b) => [b.type, text(b)])).toEqual([
      ['blockquote', 'one'],
      ['blockquote', 'two'],
    ]);
  });

  it('maps pre/code to a code_block preserving whitespace', () => {
    const d = fromHtml('<pre><code>a\n  b</code></pre>');
    expect(d.blocks[0].type).toBe('code_block');
    expect(text(d.blocks[0])).toBe('a\n  b');
  });

  it('maps nested lists to flat items with depth', () => {
    const d = fromHtml('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
    expect(d.blocks.map((b) => [b.type, b.depth, text(b)])).toEqual([
      ['bullet_item', 0, 'a'],
      ['bullet_item', 1, 'b'],
      ['bullet_item', 0, 'c'],
    ]);
  });

  it('uses ordered_item for <ol>', () => {
    const d = fromHtml('<ol><li>a</li></ol>');
    expect(d.blocks[0].type).toBe('ordered_item');
  });

  it('unwraps unknown containers and wraps loose text in a paragraph', () => {
    const d = fromHtml('<div><p>x</p></div>loose');
    expect(d.blocks.map((b) => [b.type, text(b)])).toEqual([
      ['paragraph', 'x'],
      ['paragraph', 'loose'],
    ]);
  });

  it('drops script/style', () => {
    const d = fromHtml('<p>a</p><script>bad()</script><style>x{}</style><p>b</p>');
    expect(d.blocks.map(text)).toEqual(['a', 'b']);
  });

  it('splits a <br> into separate blocks', () => {
    const d = fromHtml('<p>a<br>b</p>');
    expect(d.blocks.map((b) => [b.type, text(b)])).toEqual([
      ['paragraph', 'a'],
      ['paragraph', 'b'],
    ]);
  });

  it('returns emptyDoc for empty/whitespace input', () => {
    expect(fromHtml('').blocks).toEqual([
      { id: expect.any(String), type: 'paragraph', inlines: [{ text: '', marks: [] }] },
    ]);
    expect(fromHtml('   \n  ').blocks.length).toBe(1);
    expect(runsText(fromHtml('   ').blocks[0].inlines)).toBe('');
  });

  it('drops SVG and MathML foreign content (including embedded script text)', () => {
    expect(
      fromHtml('<p>a</p><svg><text>x</text><script>bad()</script></svg><p>b</p>').blocks.map(text),
    ).toEqual(['a', 'b']);
    expect(fromHtml('<p>a</p><math><mn>42</mn></math><p>b</p>').blocks.map(text)).toEqual([
      'a',
      'b',
    ]);
  });

  it('drops <noscript> content', () => {
    expect(fromHtml('<p>a</p><noscript><p>hidden</p></noscript><p>b</p>').blocks.map(text)).toEqual(
      ['a', 'b'],
    );
  });
});

describe('fromHtml — inline marks', () => {
  it('maps semantic inline tags to marks', () => {
    const d = fromHtml('<p><strong>b</strong><em>i</em><u>u</u><s>s</s><code>c</code></p>');
    expect(d.blocks[0].inlines).toEqual([
      { text: 'b', marks: [{ type: 'bold' }] },
      { text: 'i', marks: [{ type: 'italic' }] },
      { text: 'u', marks: [{ type: 'underline' }] },
      { text: 's', marks: [{ type: 'strike' }] },
      { text: 'c', marks: [{ type: 'code' }] },
    ]);
  });

  it('combines nested marks', () => {
    const d = fromHtml('<p><strong><em>x</em></strong></p>');
    expect(d.blocks[0].inlines).toEqual([
      { text: 'x', marks: [{ type: 'bold' }, { type: 'italic' }] },
    ]);
  });

  it('maps a[href] to a link via safeHref, dropping unsafe hrefs but keeping text', () => {
    const ok = fromHtml('<p><a href="/x">t</a></p>');
    expect(ok.blocks[0].inlines).toEqual([{ text: 't', marks: [{ type: 'link', href: '/x' }] }]);
    const bad = fromHtml('<p><a href="javascript:alert(1)">t</a></p>');
    expect(bad.blocks[0].inlines).toEqual([{ text: 't', marks: [] }]);
  });

  it('drops a tab-obfuscated javascript: href but keeps the text', () => {
    const d = fromHtml('<p><a href="java\tscript:alert(1)">x</a></p>');
    expect(d.blocks[0].inlines).toEqual([{ text: 'x', marks: [] }]);
  });

  it('recovers bold/italic/underline/strike from inline CSS (Word/Docs)', () => {
    const d = fromHtml(
      '<p><span style="font-weight:700">b</span><span style="font-style:italic">i</span><span style="text-decoration:underline">u</span><span style="text-decoration:line-through">s</span></p>',
    );
    expect(d.blocks[0].inlines).toEqual([
      { text: 'b', marks: [{ type: 'bold' }] },
      { text: 'i', marks: [{ type: 'italic' }] },
      { text: 'u', marks: [{ type: 'underline' }] },
      { text: 's', marks: [{ type: 'strike' }] },
    ]);
  });

  it('collapses whitespace and trims block edges', () => {
    const d = fromHtml('<p>  a   b  </p>');
    expect(text(d.blocks[0])).toBe('a b');
  });

  it('recovers a textColor mark from an inline color: var() declaration (default)', () => {
    // 'red' is a DEFAULT — round-trips via the semantic danger token.
    const d = fromHtml('<p><span style="color: var(--color-danger)">x</span></p>');
    expect(d.blocks[0].inlines).toEqual([
      { text: 'x', marks: [{ type: 'textColor', color: 'red' }] },
    ]);
  });

  it('recovers a palette-extra color mark from inline var() declarations', () => {
    const fg = fromHtml('<p><span style="color: var(--color-palette-coral-fg)">x</span></p>');
    expect(fg.blocks[0].inlines).toEqual([
      { text: 'x', marks: [{ type: 'textColor', color: 'coral' }] },
    ]);
    const bg = fromHtml(
      '<p><span style="background-color:var(--color-palette-coral-bg)">y</span></p>',
    );
    expect(bg.blocks[0].inlines).toEqual([
      { text: 'y', marks: [{ type: 'bgColor', color: 'coral' }] },
    ]);
  });

  it('recovers a bgColor mark from an inline background-color var() declaration', () => {
    const d = fromHtml(
      '<p><span style="background-color:var(--color-danger-bg-subtle)">y</span></p>',
    );
    expect(d.blocks[0].inlines).toEqual([
      { text: 'y', marks: [{ type: 'bgColor', color: 'red' }] },
    ]);
  });

  it('ignores a color outside the palette (no color mark)', () => {
    const d = fromHtml('<p><span style="color:#123456">z</span></p>');
    expect(d.blocks[0].inlines).toEqual([{ text: 'z', marks: [] }]);
  });

  it('recovers BOTH bgColor and textColor from one combined style attr', () => {
    // Guards the `(?:^|;|\s)color` lookbehind: the `color` regex must match the real
    // `color:` declaration, not the `-color` inside `background-color`.
    const d = fromHtml(
      '<p><span style="background-color:var(--color-danger-bg-subtle);color:var(--color-accent)">x</span></p>',
    );
    expect(d.blocks[0].inlines).toEqual([
      {
        text: 'x',
        marks: [
          { type: 'textColor', color: 'blue' },
          { type: 'bgColor', color: 'red' },
        ],
      },
    ]);
  });

  it('a text (fg) palette var used as a background never becomes a color mark', () => {
    // `--color-palette-coral-fg` is the TEXT token. As a `background-color` it fails the
    // bg suffix check (fg ≠ bg → no bgColor), and the `color` lookbehind keeps it from
    // being mis-read as textColor inside `background-color`.
    const d = fromHtml(
      '<p><span style="background-color:var(--color-palette-coral-fg)">z</span></p>',
    );
    expect(d.blocks[0].inlines).toEqual([{ text: 'z', marks: [] }]);
    expect(d.blocks[0].inlines[0].marks.some((m) => m.type === 'textColor')).toBe(false);
  });
});

it('parses a data-mention-id span into a mention mark', () => {
  const doc = fromHtml(
    '<p>cc <span data-mention-id="u1" data-mention-label="Alice">@Alice</span></p>',
  );
  const run = doc.blocks[0].inlines.find((r) => r.text === '@Alice');
  expect(run?.marks).toEqual([{ type: 'mention', id: 'u1', label: 'Alice' }]);
});

it('round-trips a mention through toHtml → fromHtml', () => {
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
  const back = fromHtml(toHtml(doc));
  const run = back.blocks[0].inlines.find((r) => r.text === '@Alice');
  expect(run?.marks).toEqual([{ type: 'mention', id: 'u1', label: 'Alice' }]);
});

it('round-trips a mention with special chars in id/label through toHtml → fromHtml', () => {
  const doc: RichDoc = {
    blocks: [
      {
        id: 'b',
        type: 'paragraph',
        inlines: [{ text: '@A&<>"B', marks: [{ type: 'mention', id: 'a&b"<', label: 'A&<>"B' }] }],
      },
    ],
  };
  const back = fromHtml(toHtml(doc));
  const run = back.blocks[0].inlines.find((r) => r.marks.some((m) => m.type === 'mention'));
  expect(run?.marks).toEqual([{ type: 'mention', id: 'a&b"<', label: 'A&<>"B' }]);
  expect(run?.text).toBe('@A&<>"B');
});

it('a plain span without data-mention-id is not a mention', () => {
  const doc = fromHtml('<p><span>plain</span></p>');
  expect(doc.blocks[0].inlines.every((r) => r.marks.every((m) => m.type !== 'mention'))).toBe(true);
});

it('a span with an empty data-mention-id is treated as plain text', () => {
  const doc = fromHtml('<p><span data-mention-id="">@x</span></p>');
  expect(doc.blocks[0].inlines.every((r) => r.marks.every((m) => m.type !== 'mention'))).toBe(true);
});

describe('fromHtml — attachments', () => {
  it('parses a block-level <img> into a ready image attachment block', () => {
    const doc = fromHtml('<p>x</p><img src="http://u/p.png" alt="Chart">');
    const att = doc.blocks.find((b) => b.type === 'attachment')!;
    expect(att).toBeTruthy();
    expect(att.src).toBe('http://u/p.png');
    expect(att.alt).toBe('Chart');
    expect(att.mime).toBe('image/*');
    expect(att.status).toBe('ready');
  });

  it('parses a <figure><img> into an attachment block', () => {
    const doc = fromHtml('<figure><img src="http://u/p.png" alt="Pic"></figure>');
    expect(doc.blocks.some((b) => b.type === 'attachment' && b.src === 'http://u/p.png')).toBe(
      true,
    );
  });

  it('drops an <img> with an unsafe src', () => {
    const doc = fromHtml('<img src="javascript:alert(1)" alt="x">');
    expect(doc.blocks.some((b) => b.type === 'attachment')).toBe(false);
  });
  it('hoists an <img> inside a <blockquote> out as an attachment (not an empty quote)', () => {
    const doc = fromHtml('<blockquote><img src="http://u/p.png" alt="Pic"></blockquote>');
    const att = doc.blocks.find((b) => b.type === 'attachment');
    expect(att?.src).toBe('http://u/p.png');
    // no text-less blockquote block was emitted
    expect(doc.blocks.some((b) => b.type === 'blockquote' && b.inlines.length === 0)).toBe(false);
  });
  it('parses figure text-align + img width into align/width', () => {
    const doc = fromHtml(
      '<figure style="text-align:center"><img src="http://u/p.png" alt="C" width="320"></figure>',
    );
    const att = doc.blocks.find((b) => b.type === 'attachment')!;
    expect(att.align).toBe('center');
    expect(att.width).toBe(320);
  });
  it('ignores an unknown text-align value', () => {
    const doc = fromHtml(
      '<figure style="text-align:justify"><img src="http://u/p.png" alt="C"></figure>',
    );
    expect(doc.blocks.find((b) => b.type === 'attachment')!.align).toBeUndefined();
  });
});

describe('fromHtml — checklist shapes', () => {
  const items = (html: string) =>
    fromHtml(html).blocks.map((b) => [b.type, b.checked, b.inlines.map((r) => r.text).join('')]);

  it('reads a checkbox that opens the first <p> of a loose GitHub task item', () => {
    expect(items('<ul><li><p><input type="checkbox" checked> Done</p></li></ul>')).toEqual([
      ['checklist_item', true, 'Done'],
    ]);
  });

  it('reads TipTap task lists (data-type="taskItem" + data-checked)', () => {
    const html =
      '<ul data-type="taskList">' +
      '<li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked></label><div><p>A</p></div></li>' +
      '<li data-type="taskItem" data-checked="false"><label><input type="checkbox"></label><div><p>B</p></div></li>' +
      '</ul>';
    expect(items(html)).toEqual([
      ['checklist_item', true, 'A'],
      ['checklist_item', false, 'B'],
    ]);
  });

  it('reads data-checked on <li> without a checkbox (our own toHtml attribute)', () => {
    expect(items('<ul data-type="checklist"><li data-checked="true">X</li></ul>')).toEqual([
      ['checklist_item', true, 'X'],
    ]);
  });

  it('treats every item of a <ul data-type="taskList"> as a checklist item', () => {
    expect(items('<ul data-type="taskList"><li>Y</li></ul>')).toEqual([
      ['checklist_item', false, 'Y'],
    ]);
  });
});

describe('fromHtml — hostile nesting depth', () => {
  const N = 1000;
  const deep = (open: string, close: string, core: string) =>
    open.repeat(N) + core + close.repeat(N);
  const allText = (d: RichDoc) => d.blocks.map(text).join('|');

  // 1,000 levels is far past the 64-level guard but cheap to parse. Without the
  // guard nothing overflows at this depth, so each case asserts what the guard
  // does (flatten past it) — each fails with the guard removed.
  const marksOf = (d: RichDoc, t: string) =>
    d.blocks.flatMap((b) => b.inlines.filter((r) => r.text.includes(t)).flatMap((r) => r.marks));
  it.each([
    ['div', deep('<div>', '</div>', '<p>deep</p><p>text</p>')],
    ['blockquote', deep('<blockquote>', '</blockquote>', '<p>deep</p><p>text</p>')],
  ])(
    '%s ×1,000: no throw, text kept, the subtree past the guard flattens to one block',
    (_n, html) => {
      let d!: RichDoc;
      expect(() => {
        d = fromHtml(html);
      }).not.toThrow();
      expect(allText(d)).toMatch(/deep\s*text/);
      expect(d.blocks).toHaveLength(1);
    },
    60_000,
  ); // jsdom's own parse is super-linear at this depth

  it('details ×1,000: no throw, text kept, nesting past the guard flattens', () => {
    const d = fromHtml(deep('<details><summary>s</summary>', '</details>', 'deep text'));
    expect(allText(d)).toContain('deep text');
    expect(d.blocks.length).toBeLessThan(100); // one block per level would be 1,001
  }, 60_000);

  it('b ×1,000: no throw, text kept, marks past the guard are dropped', () => {
    const d = fromHtml('<p>' + deep('<b>', '</b>', '<i>deep text</i>') + '</p>');
    expect(allText(d)).toContain('deep text');
    expect(marksOf(d, 'deep text')).toEqual([{ type: 'bold' }]); // the deep <i> is flattened
  }, 60_000);

  it.each(['ul', 'ol'])(
    '%s>li x1000: no throw, text kept, list depth stays under the guard',
    (tag) => {
      const html = `<${tag}><li>`.repeat(1000) + 'deep text' + `</li></${tag}>`.repeat(1000);
      let d!: RichDoc;
      expect(() => {
        d = fromHtml(html);
      }).not.toThrow();
      expect(allText(d)).toContain('deep text');
      expect(Math.max(...d.blocks.map((b) => b.depth ?? 0))).toBeLessThan(64);
    },
    60_000,
  );

  it('keeps list nesting below the cap (60 nested lists)', () => {
    const d = fromHtml('<ul><li>x'.repeat(60) + '</li></ul>'.repeat(60));
    expect(Math.max(...d.blocks.map((b) => b.depth ?? 0))).toBe(59);
  });
});

describe('pre-push r1: imported container nesting is capped', () => {
  const storedDepth = (d: RichDoc) => {
    const parentOf = new Map(d.blocks.map((b) => [b.id, b.parent]));
    return Math.max(
      ...d.blocks.map((b) => {
        let n = 0;
        for (let q = b.parent; q !== undefined && n < 100; q = parentOf.get(q)) n += 1;
        return n;
      }),
    );
  };
  it('40 nested <aside> import no deeper than MAX_CONTAINER_DEPTH, text kept', () => {
    const d = fromHtml('<aside>'.repeat(40) + '<p>deep</p>' + '</aside>'.repeat(40));
    expect(storedDepth(d)).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
    expect(d.blocks.map(text).join('')).toContain('deep');
  });
  it('the same holds through fromMarkdown (nested <details>)', () => {
    const md =
      '<details>\n<summary>s</summary>\n\n'.repeat(40) + 'deep\n' + '\n</details>'.repeat(40);
    const d = fromMarkdown(md);
    expect(storedDepth(d)).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
    expect(d.blocks.map(text).join('')).toContain('deep');
  });
});

describe('pre-push r3: <b/> in a Markdown summary', () => {
  it('bolds only the summary; body and the following block import unmarked', () => {
    const d = fromMarkdown('<details>\n<summary>s <b/>x</summary>\n\nbody\n\n</details>\n\nafter');
    const marks = (t: string) =>
      d.blocks.find((b) => text(b) === t)!.inlines.flatMap((r) => r.marks);
    expect(marks('body')).toEqual([]);
    expect(marks('after')).toEqual([]);
  });
});

describe('list type round trip (DS-107)', () => {
  it.each([
    [
      [
        ['ordered_item', 0],
        ['ordered_item', 1],
        ['ordered_item', 2],
        ['bullet_item', 0],
      ],
    ],
    [
      [
        ['ordered_item', 0],
        ['bullet_item', 1],
        ['ordered_item', 1],
      ],
    ],
  ] as const)('keeps every item type: %j', (spec) => {
    const blocks = spec.map(([t, depth], i) => ({
      id: `b${i}`,
      type: t,
      depth,
      inlines: [{ text: `i${i}`, marks: [] }],
    })) as import('./model').Block[];
    const back = fromHtml(toHtml({ blocks })).blocks;
    expect(back.map((b) => [b.type, b.depth])).toEqual(spec.map((s) => [s[0], s[1]]));
  });
});

describe('large imports are linear (DS-109)', () => {
  // Wall-clock bounds flake on slow CI runners, so the size-scaling cases assert
  // GROWTH instead: 4× the input must cost well under 16× (quadratic) the time.
  // Linear is ~4×; the bound of 8× leaves room for noise. Best of 3 per size.
  // Up to 7 imports per case (warm-up + 3 × 5000 + 3 × 20000): allow a slow runner.
  const SLOW_RUNNER_MS = 30_000;
  const best = <T>(f: () => T): { ms: number; result: T } => {
    let ms = Infinity;
    let result!: T;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      result = f();
      ms = Math.min(ms, performance.now() - t0);
    }
    return { ms, result };
  };
  /** Asserts linear growth and returns the n = 20000 result for correctness checks. */
  const scalesLinearly = <T>(make: (n: number) => () => T): T => {
    make(2000)(); // warm-up (JIT)
    const small = best(make(5000));
    const large = best(make(20000));
    expect(large.ms / Math.max(small.ms, 1)).toBeLessThan(8);
    return large.result;
  };
  // Deep nesting is dominated by jsdom's own parser, so it keeps a generous
  // absolute bound instead of a growth ratio.
  const timed = <T>(f: () => T): T => {
    const t0 = performance.now();
    const r = f();
    expect(performance.now() - t0).toBeLessThan(5000);
    return r;
  };
  it(
    'an HTML list scales linearly',
    () => {
      const d = scalesLinearly((n) => () => fromHtml('<ul>' + '<li>a</li>'.repeat(n) + '</ul>'));
      expect(d.blocks.length).toBe(20000);
      expect(d.blocks[19999]).toMatchObject({ type: 'bullet_item', inlines: [{ text: 'a' }] });
    },
    SLOW_RUNNER_MS,
  );
  it(
    'a Markdown list scales linearly',
    () => {
      expect(scalesLinearly((n) => () => fromMarkdown('- a\n'.repeat(n))).blocks.length).toBe(
        20000,
      );
    },
    SLOW_RUNNER_MS,
  );
  it(
    'a paragraph body scales linearly',
    () => {
      expect(scalesLinearly((n) => () => fromHtml('<p>a</p>'.repeat(n))).blocks.length).toBe(20000);
    },
    SLOW_RUNNER_MS,
  );
  // Deep nesting: jsdom's parse5 is itself quadratic here (5000 <b><i> take ~6 s,
  // 3000 <table><tr><td> ~10 s, all of it in DOMParser; our walk is capped at
  // MAX_HTML_DEPTH). Sized so the parse stays well inside the bound.
  it('1000 nested <b><i> wrappers', () => {
    const d = timed(() => fromHtml('<p>' + '<b><i>'.repeat(1000) + 'x</p>'));
    expect(d.blocks[0].inlines.map((r) => r.text).join('')).toBe('x');
  });
  it('500 nested <table><tr><td>', () => {
    const d = timed(() => fromHtml('<table><tr><td>'.repeat(500) + 'x'));
    expect(d.blocks.some((b) => b.inlines.some((r) => r.text.includes('x')))).toBe(true);
  });
});
