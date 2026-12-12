import { tokenizeLines, highlightedLineSet, LANGUAGE_LABELS } from './highlight';
const text = (lines: ReturnType<typeof tokenizeLines>) =>
  lines.map((l) => l.map((t) => t.content).join(''));

it('json: strings, numbers, punctuation get semantic keys', () => {
  const [line] = tokenizeLines('{"a": 1}', 'json');
  expect(line.find((t) => t.content === '"a"')?.key).toBe('property');
  expect(line.find((t) => t.content === '1')?.key).toBe('number');
  expect(line.find((t) => t.content === '{')?.key).toBe('punctuation');
});
it('bash is registered: curl flag and quoted string are highlighted', () => {
  const [line] = tokenizeLines('curl -H "Authorization: Bearer x"', 'bash');
  expect(line.some((t) => t.key === 'string' && t.content.includes('Authorization'))).toBe(true);
  expect(line.some((t) => t.key !== 'plain')).toBe(true);
});
it.each(['javascript', 'typescript', 'python'])('%s yields a keyword', (lang) => {
  const src = lang === 'python' ? 'import os' : 'const a = 1';
  expect(tokenizeLines(src, lang)[0].some((t) => t.key === 'keyword')).toBe(true);
});
it('unknown or missing language → one plain token per line, no throw', () => {
  expect(tokenizeLines('a <b>\nc', 'ruby')).toEqual([
    [{ content: 'a <b>', key: 'plain' }],
    [{ content: 'c', key: 'plain' }],
  ]);
  expect(tokenizeLines('x')).toEqual([[{ content: 'x', key: 'plain' }]]);
});
it('drops exactly one trailing newline', () =>
  expect(text(tokenizeLines('a\nb\n', 'json'))).toEqual(['a', 'b']));
it('splits CRLF without leaving \\r', () =>
  expect(text(tokenizeLines('a\r\nb', 'bash'))).toEqual(['a', 'b']));
it('blank lines are empty, with no stray newline tokens', () => {
  const lines = tokenizeLines('a\n\nb', 'python');
  expect(text(lines)).toEqual(['a', '', 'b']);
  expect(lines.flat().some((t) => t.content.includes('\n'))).toBe(false);
});
it('empty code → one empty line', () => expect(tokenizeLines('', 'json')).toHaveLength(1));
it('highlightedLineSet normalises reversed ranges and ignores out-of-range', () => {
  expect([...highlightedLineSet([[7, 5], 99, 0, 2], 6)].sort()).toEqual([2, 5, 6]);
  expect(highlightedLineSet(undefined, 6).size).toBe(0);
});

it.each(['ruby', 'cobol', 'extend', 'constructor', '__proto__'])(
  'language %s is not on the allow-list → plain',
  (lang) => {
    expect(tokenizeLines('let a = 1;\nb', lang)).toEqual([
      [{ content: 'let a = 1;', key: 'plain' }],
      [{ content: 'b', key: 'plain' }],
    ]);
  },
);
it('bash: # starts a comment only at line start or after whitespace', () => {
  const [url] = tokenizeLines('curl https://a.io/#frag -H "X"', 'bash');
  expect(url.some((t) => t.key === 'comment')).toBe(false);
  const [note] = tokenizeLines('echo hi # note', 'bash');
  expect(note.some((t) => t.key === 'comment')).toBe(true);
});

it.each([
  ['go', 'func main() { x := "hi" }'],
  ['kotlin', 'fun main() { val s = "hi" }'],
  ['java', 'public static void main(String[] a) { var s = "hi"; }'],
  ['csharp', 'public static void Main() { var s = "hi"; }'],
  ['rust', 'fn main() { let s = "hi"; }'],
])('%s: keyword and string are highlighted', (lang, src) => {
  const [line] = tokenizeLines(src, lang);
  expect(line.some((t) => t.key === 'keyword')).toBe(true);
  expect(line.some((t) => t.key === 'string' && t.content === '"hi"')).toBe(true);
});
it.each([
  ['golang', 'go'],
  ['kt', 'kotlin'],
  ['kts', 'kotlin'],
  ['cs', 'csharp'],
  ['c#', 'csharp'],
  ['rs', 'rust'],
])('alias %s tokenizes exactly like %s', (alias, canonical) => {
  // Each grammar keywords a different subset of `src`, so any wrong mapping changes the output.
  const src = 'fn func fun nameof native let "a"';
  expect(tokenizeLines(src, alias)).toEqual(tokenizeLines(src, canonical));
  for (const other of ['go', 'kotlin', 'csharp', 'rust', 'java', 'typescript']) {
    if (other !== canonical) {
      expect(tokenizeLines(src, alias)).not.toEqual(tokenizeLines(src, other));
    }
  }
});
it('java/C#: PascalCase types are highlighted, ALL_CAPS constants are not', () => {
  const [line] = tokenizeLines('int n = HttpStatus.OK + MAX_SIZE;', 'java');
  expect(line.find((t) => t.content === 'HttpStatus')?.key).toBe('function');
  expect(line.some((t) => t.key === 'function' && /OK|MAX_SIZE/.test(t.content))).toBe(false);
});
it('java annotation, C# attribute and char literals are not plain', () => {
  const [ann] = tokenizeLines("@Override char c = 'x';", 'java');
  expect(ann.find((t) => t.content === '@Override')?.key).toBe('keyword');
  expect(ann.find((t) => t.content === "'x'")?.key).toBe('string');
  expect(tokenizeLines('[HttpGet]', 'csharp')[0][0].key).toBe('keyword');
});
it.each([
  '[HttpGet("{id}")]',
  '[Route("api/[controller]")]',
  '[assembly: InternalsVisibleTo("T")]',
])('C# attribute %s is one keyword token', (src) =>
  expect(tokenizeLines(src, 'csharp')[0]).toEqual([{ content: src, key: 'keyword' }]),
);
it('C# attribute followed by code on the same line', () => {
  const [line] = tokenizeLines('[Obsolete] public void M() {}', 'csharp');
  expect(line[0]).toEqual({ content: '[Obsolete]', key: 'keyword' });
  for (const src of ['[Obsolete] // why', '[HttpGet("x")] /* c */']) {
    expect(tokenizeLines(src, 'csharp')[0][0]).toEqual({
      content: src.split(/ [/]/)[0],
      key: 'keyword',
    });
  }
});
it('C# indexers / collection expressions at line start are not attributes', () => {
  for (const src of ['[0]', '    [One, Two];', '    [Foo, Bar],', '    [Key] = 1,']) {
    expect(tokenizeLines(src, 'csharp')[0].some((t) => t.key === 'keyword')).toBe(false);
  }
});
it('C# raw and @$ strings stay one string token', () => {
  const lines = tokenizeLines('var j = """\n  { "a": 1 }\n  """;', 'csharp');
  expect(lines[1]).toEqual([{ content: '  { "a": 1 }', key: 'string' }]);
  const [v] = tokenizeLines('var p = @$"C:\\{dir}";', 'csharp');
  expect(v.find((t) => t.key === 'string')?.content).toBe('@$"C:\\{dir}"');
});

it.each([
  ['php', '<?php $name = "hi"; echo $name;'],
  ['sql', "SELECT id FROM users WHERE name = 'a';"],
  ['yaml', 'name: "app"\nport: 8080'],
  ['html', '<a href="/x">link</a>'],
  ['css', '.a { color: red; }'],
  ['markdown', '# Title\n\n**bold**'],
])('%s is highlightable (DS-104)', (lang, src) => {
  expect(
    tokenizeLines(src, lang)
      .flat()
      .some((t) => t.key !== 'plain'),
  ).toBe(true);
});
it('php: variables and strings get their own keys', () => {
  const [line] = tokenizeLines('$a = "x"; // note', 'php');
  expect(line.find((t) => t.content === '$a')?.key).toBe('property');
  expect(line.some((t) => t.key === 'string')).toBe(true);
  expect(line.some((t) => t.key === 'comment')).toBe(true);
});

describe('liquid', () => {
  const keyOf = (line: ReturnType<typeof tokenizeLines>[number], content: string) =>
    line.find((t) => t.content.includes(content))?.key;

  it('output: delimiters, variable, filter, string, number', () => {
    const [line] = tokenizeLines(
      'Hi {{ customer.name | default: "friend" | truncate: 20 }}!',
      'liquid',
    );
    expect(line[0]).toEqual({ content: 'Hi ', key: 'plain' });
    expect(keyOf(line, '{{')).toBe('punctuation');
    expect(keyOf(line, 'customer')).toBe('property');
    expect(keyOf(line, 'default')).toBe('function');
    expect(keyOf(line, '"friend"')).toBe('string');
    expect(keyOf(line, '20')).toBe('number');
    expect(line.at(-1)).toEqual({ content: '!', key: 'plain' });
  });

  it('tags: tag name and word operators are keywords, comparison is punctuation', () => {
    const [line] = tokenizeLines('{%- if deal.amount >= 100 and won -%}', 'liquid');
    expect(keyOf(line, 'if')).toBe('keyword');
    expect(keyOf(line, 'and')).toBe('keyword');
    expect(line.some((t) => t.key === 'punctuation' && t.content.includes('>='))).toBe(true);
    // Any tag name is a keyword, custom ones included.
    expect(keyOf(tokenizeLines("{% render 'card' %}", 'liquid')[0], 'render')).toBe('keyword');
  });

  it('comment bodies are comments, across lines and inline `#`', () => {
    const lines = tokenizeLines('{% comment %}\n{{ not.output }}\n{% endcomment %}', 'liquid');
    expect(lines.flat().every((t) => t.key === 'comment')).toBe(true);
    expect(tokenizeLines('{% # note %}', 'liquid')[0]).toEqual([
      { content: '{% # note %}', key: 'comment' },
    ]);
  });

  it('raw bodies stay plain; the raw tags themselves are highlighted', () => {
    const [line] = tokenizeLines('{% raw %}{{ x | upcase }}{% endraw %}', 'liquid');
    expect(line.find((t) => t.content.includes('{{ x'))?.key).toBe('plain');
    expect(keyOf(line, 'endraw')).toBe('keyword');
    const [tags] = tokenizeLines('{% raw %}{% if x %}{% endif %}{% endraw %}', 'liquid');
    expect(tags.find((t) => t.content.includes('{% if x %}{% endif %}'))?.key).toBe('plain');
  });

  it('Liquid inside JSON: only the Liquid parts are coloured', () => {
    const [line] = tokenizeLines('{"id": "{{ contact.id }}"}', 'liquid');
    expect(line[0]).toEqual({ content: '{"id": "', key: 'plain' });
    expect(keyOf(line, 'contact')).toBe('property');
  });

  it('a closing delimiter inside a string does not end the tag', () => {
    const [out] = tokenizeLines('{{ "a }} b" | append: x }}', 'liquid');
    expect(keyOf(out, '"a }} b"')).toBe('string');
    expect(keyOf(out, 'append')).toBe('function');
    const [tag] = tokenizeLines("{% assign s = 'x %} y' %}", 'liquid');
    expect(keyOf(tag, "'x %} y'")).toBe('string');
  });

  it('{% liquid %} blocks: each line starts with a tag name', () => {
    const lines = tokenizeLines('{% liquid\n  assign n = 1\n  echo n | plus: 2\n%}', 'liquid');
    expect(keyOf(lines[1], 'assign')).toBe('keyword');
    expect(keyOf(lines[2], 'echo')).toBe('keyword');
    expect(keyOf(lines[2], 'plus')).toBe('function');
  });

  it('hyphenated names stay one name; ranges and negatives are numbers', () => {
    expect(keyOf(tokenizeLines('{{ x-1 }}', 'liquid')[0], 'x-1')).toBe('property');
    const [path] = tokenizeLines('{{ product.in-stock }}', 'liquid');
    expect(path.some((t) => t.key === 'keyword')).toBe(false);
    const [line] = tokenizeLines('{% for i in (1..5) %}{{ -2 }}', 'liquid');
    expect(keyOf(line, '1')).toBe('number');
    expect(keyOf(line, '-2')).toBe('number');
  });

  it('runs of unclosed `{{` stay fast', () => {
    const t = performance.now();
    tokenizeLines('{{'.repeat(40_000), 'liquid');
    expect(performance.now() - t).toBeLessThan(500);
  });

  it('labels as Liquid', () => expect(LANGUAGE_LABELS.liquid).toBe('Liquid'));
});
