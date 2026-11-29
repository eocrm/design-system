import { mdToHtml } from './mdToHtml';

describe('mdToHtml — blocks', () => {
  it('converts ATX headings', () => {
    expect(mdToHtml('# A\n## B')).toBe('<h1>A</h1><h2>B</h2>');
  });
  it('converts paragraphs (wrapped lines joined)', () => {
    expect(mdToHtml('one\ntwo\n\nthree')).toBe('<p>one two</p><p>three</p>');
  });
  it('converts fenced code verbatim and escaped', () => {
    expect(mdToHtml('```\na <b>\n```')).toBe('<pre><code>a &lt;b&gt;</code></pre>');
  });
  it('converts blockquotes', () => {
    expect(mdToHtml('> quoted')).toBe('<blockquote><p>quoted</p></blockquote>');
  });
  it('converts unordered and ordered lists', () => {
    expect(mdToHtml('- a\n- b')).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(mdToHtml('1. a\n2. b')).toBe('<ol><li>a</li><li>b</li></ol>');
  });
  it('nests lists by indentation', () => {
    expect(mdToHtml('- a\n  - b')).toBe('<ul><li>a<ul><li>b</li></ul></li></ul>');
  });
});

describe('mdToHtml — inline', () => {
  it('converts bold/italic/strike/code', () => {
    expect(mdToHtml('**b** *i* ~~s~~ `c`')).toBe(
      '<p><strong>b</strong> <em>i</em> <del>s</del> <code>c</code></p>',
    );
  });
  it('converts triple markers to bold+italic', () => {
    expect(mdToHtml('***x***')).toBe('<p><strong><em>x</em></strong></p>');
    expect(mdToHtml('___y___')).toBe('<p><strong><em>y</em></strong></p>');
  });
  it('`_` never opens or closes emphasis between word characters (CommonMark)', () => {
    expect(mdToHtml('use my_var_name here')).toBe('<p>use my_var_name here</p>');
    expect(mdToHtml('snake_case and some__double__under')).toBe(
      '<p>snake_case and some__double__under</p>',
    );
    expect(mdToHtml('_foo_bar')).toBe('<p>_foo_bar</p>');
    expect(mdToHtml('call __init__ now')).toBe('<p>call <strong>init</strong> now</p>');
    expect(mdToHtml('_a_ and __b__ and ___c___')).toBe(
      '<p><em>a</em> and <strong>b</strong> and <strong><em>c</em></strong></p>',
    );
    // `*` is unaffected.
    expect(mdToHtml('a*b*c')).toBe('<p>a<em>b</em>c</p>');
  });
  it('many unclosed intraword `_` stay linear', () => {
    const src = ' _a'.repeat(30000);
    const t0 = performance.now();
    expect(mdToHtml(src)).toBe('<p>' + src.trim() + '</p>');
    expect(performance.now() - t0).toBeLessThan(500);
  });
  it('does not wrap whitespace in emphasis (flanking)', () => {
    expect(mdToHtml('a _ b _ c')).toBe('<p>a _ b _ c</p>');
  });
  it('converts links but not images', () => {
    expect(mdToHtml('[t](/u)')).toBe('<p><a href="/u">t</a></p>');
    expect(mdToHtml('![alt](/img.png)')).toBe('<p>alt</p>');
  });
  it('honors backslash escapes and escapes HTML in text', () => {
    expect(mdToHtml('a \\* b')).toBe('<p>a * b</p>');
    expect(mdToHtml('a < b & c')).toBe('<p>a &lt; b &amp; c</p>');
  });
  it('escapes quotes in a link href so it cannot break out of the attribute', () => {
    expect(mdToHtml('[x](https://a" onmouseover="y)')).toBe(
      '<p><a href="https://a&quot; onmouseover=&quot;y">x</a></p>',
    );
  });
});

describe('mdToHtml — hostile nesting depth', () => {
  const run = (md: string) => {
    let html = '';
    expect(() => {
      html = mdToHtml(md);
    }).not.toThrow();
    return html;
  };

  it('blockquote `>` x20000 keeps the text', () => {
    expect(run('>'.repeat(20_000) + ' deep text')).toContain('deep text');
  });

  it('a list indented one more space per line (5000 lines) keeps every item', () => {
    const md = Array.from({ length: 5000 }, (_, i) => `${' '.repeat(i)}- item${i}`).join('\n');
    const html = run(md);
    expect(html).toContain('item0<');
    expect(html).toContain('item4999');
  });

  it('nested <details> x5000 keeps the text', () => {
    const md = '<details>\n'.repeat(5000) + 'deep text\n' + '</details>\n'.repeat(5000);
    expect(run(md)).toContain('deep text');
  });

  it('nested GitHub alerts keep the text', () => {
    const md = '> [!NOTE]\n' + '> '.repeat(5000) + '> [!NOTE]\n> deep text';
    expect(run('> [!NOTE]\n'.repeat(1) + '>'.repeat(5000) + ' deep text')).toContain('deep text');
    expect(run(md)).toContain('deep text');
  });

  it('keeps structure below the cap (60 nested quotes)', () => {
    const html = run('>'.repeat(60) + ' x');
    expect(html.match(/<blockquote>/g)).toHaveLength(60);
  });
});

describe('pre-push r1: raw <summary> passthrough', () => {
  it.each([
    'plaintext',
    'xmp',
    'textarea',
    'style',
    'script',
    'title',
    'iframe',
    'noembed',
    'noframes',
    'noscript',
  ])('<%s> inside a summary is escaped, not passed through', (tag) => {
    const html = mdToHtml(`<details>\n<summary><${tag}>x</summary>\n\nbody\n\n</details>\n\nafter`);
    expect(html).not.toMatch(new RegExp(`<${tag}`, 'i'));
    expect(html).toContain(`&lt;${tag}>x</summary>`);
    expect(html).toContain('<p>after</p>');
  });
  it('keeps plain inline formatting tags', () => {
    expect(
      mdToHtml('<details>\n<summary>a <b>b</b> <a href="/x">c</a><!-- d</summary>\n</details>'),
    ).toContain('<summary>a <b>b</b> <a href="/x">c</a>&lt;!-- d</summary>');
  });
  it('<b/> opens bold in HTML, so it is closed at the summary end and never leaks', () => {
    const html = mdToHtml('<details>\n<summary>s <b/>x</summary>\n\nbody\n\n</details>\n\nafter');
    expect(html).toContain('<summary>s <b/>x</b></summary>');
    expect(html).toMatch(/<p>body<\/p>/);
    expect(html).toContain('<p>after</p>');
  });
  it('closes inline tags still open at the summary end', () => {
    const html = mdToHtml(
      '<details>\n<summary>s <a href="https://e.x"><b>open</summary>\n\nbody\n\n</details>\n\nafter',
    );
    expect(html).toContain('<summary>s <a href="https://e.x"><b>open</b></a></summary>');
    // A stray close tag with nothing open is dropped, not emitted.
    expect(mdToHtml('<details>\n<summary>a</b> c</summary>\n</details>')).toContain(
      '<summary>a c</summary>',
    );
  });
});

describe('mdToHtml — breaks option', () => {
  it('off: paragraph lines join with a space', () => {
    expect(mdToHtml('a\nb')).toBe('<p>a b</p>');
  });
  it('on: each paragraph line is its own paragraph, also inside a quote', () => {
    expect(mdToHtml('Hi Bob,\nThanks\n\nRegards,\nAlice', { breaks: true })).toBe(
      '<p>Hi Bob,</p><p>Thanks</p><p>Regards,</p><p>Alice</p>',
    );
    expect(mdToHtml('> a\n> b', { breaks: true })).toBe(
      '<blockquote><p>a</p><p>b</p></blockquote>',
    );
  });
  it('on: emphasis wrapping across a line closes and reopens around the break', () => {
    expect(mdToHtml('**a\nb** c\n*d* [x\ny](u)', { breaks: true })).toBe(
      '<p><strong>a</strong></p><p><strong>b</strong> c</p>' +
        '<p><em>d</em> <a href="u">x</a></p><p><a href="u">y</a></p>',
    );
  });
});

describe('inline markers are linear (DS-109)', () => {
  const timed = <T>(f: () => T): T => {
    const t0 = performance.now();
    const r = f();
    expect(performance.now() - t0).toBeLessThan(500);
    return r;
  };
  it('100000 unclosed `[`', () => {
    expect(timed(() => mdToHtml('['.repeat(100000)))).toBe('<p>' + '['.repeat(100000) + '</p>');
  });
  it('50000 unclosed `![`', () => {
    expect(timed(() => mdToHtml('!['.repeat(50000)))).toBe('<p>' + '!['.repeat(50000) + '</p>');
  });
  it('links and images still parse mid-string', () => {
    expect(mdToHtml('x [a](u) ![b](v) [c]')).toBe('<p>x <a href="u">a</a> b [c]</p>');
  });
});

describe('mdToHtml — line and paragraph separators never hang a block', () => {
  // U+2028 / U+2029 match `\s` but not `.`: a block test that accepts a line
  // its parser then rejects used to loop forever.
  it.each([
    ['heading', '# ( \n\n]', '<h1>'],
    ['heading (U+2029)', '## a b', '<h2>'],
    ['list', '- a b', '<ul>'],
    ['quote', '> a b', '<blockquote>'],
    ['details', '<details>a b', '<details>'],
    ['fence', '``` x\n```', '<pre>'],
  ])('%s', (_name, md, open) => {
    expect(mdToHtml(md)).toContain(open);
  });
  // CommonMark: only \n and \r end a line, so U+2028 is content inside the block.
  it('- a<U+2028>b is ONE list item holding the separator', () => {
    expect(mdToHtml('- a\u2028b')).toBe('<ul><li>a\u2028b</li></ul>');
  });
  it('# a<U+2028>b is ONE heading holding the separator', () => {
    expect(mdToHtml('# a\u2028b')).toBe('<h1>a\u2028b</h1>');
  });
});
