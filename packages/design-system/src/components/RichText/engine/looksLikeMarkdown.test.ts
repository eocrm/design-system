import { looksLikeMarkdown } from './looksLikeMarkdown';

describe('looksLikeMarkdown', () => {
  it('accepts a ChatGPT-style answer (headings, lists, bold)', () => {
    const answer = [
      '## Summary',
      '',
      'Here is what changed:',
      '',
      '1. **Faster** imports',
      '2. Fewer bugs',
      '   - nested detail',
      '',
      '### Next steps',
    ].join('\n');
    expect(looksLikeMarkdown(answer)).toBe(true);
  });

  it('accepts a complete fenced code block', () => {
    expect(looksLikeMarkdown('Run this:\n```bash\nnpm test\n```')).toBe(true);
    expect(looksLikeMarkdown('~~~\ncode\n~~~')).toBe(true);
  });

  it('accepts two lines of any block marker', () => {
    expect(looksLikeMarkdown('- one\n- two')).toBe(true);
    expect(looksLikeMarkdown('* one\n+ two')).toBe(true);
    expect(looksLikeMarkdown('1) one\n2) two')).toBe(true);
    expect(looksLikeMarkdown('> quoted\n> more')).toBe(true);
    expect(looksLikeMarkdown('- one\n  - nested')).toBe(true);
    expect(looksLikeMarkdown('- [ ] todo\n- [x] done')).toBe(true);
    expect(looksLikeMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toBe(true);
    expect(looksLikeMarkdown('# Title\n\nbody\n###### Small')).toBe(true);
  });

  it('accepts Windows line endings', () => {
    expect(looksLikeMarkdown('- one\r\n- two')).toBe(true);
  });

  it('rejects one line, even with markers', () => {
    expect(looksLikeMarkdown('# heading')).toBe(false);
    expect(looksLikeMarkdown('- item')).toBe(false);
    expect(looksLikeMarkdown('```code```')).toBe(false);
  });

  it('rejects prose with stray emphasis characters', () => {
    expect(looksLikeMarkdown('This is **really** important.\nAnd 2*3 = 6, *maybe*.')).toBe(false);
  });

  it('rejects a single marker line among prose', () => {
    expect(looksLikeMarkdown('Dear team,\n- one point\nThanks')).toBe(false);
  });

  it('rejects markers without the following space and an unclosed fence', () => {
    expect(looksLikeMarkdown('#hashtag\n#another')).toBe(false);
    expect(looksLikeMarkdown('-5 degrees\n-3 degrees')).toBe(false);
    expect(looksLikeMarkdown('2.5 kg\n3.0 kg')).toBe(false);
    expect(looksLikeMarkdown('```js\nconst a = 1;')).toBe(false);
    expect(looksLikeMarkdown('####### seven\n####### hashes')).toBe(false);
  });

  it('accepts list items ending in `;` and key: value list items, in any script', () => {
    expect(
      looksLikeMarkdown('## План\n\n1. Установить пакет;\n2. Подключить компонент;\n3. Проверить.'),
    ).toBe(true);
    expect(looksLikeMarkdown('- install the package;\n- import it;')).toBe(true);
    expect(looksLikeMarkdown('### Contact\n\n- Name: Alice\n- Email: a@x.com\n- Phone: 123')).toBe(
      true,
    );
    expect(looksLikeMarkdown('### Контакт\n\n- Имя: Алиса\n- Почта: a@x.com')).toBe(true);
  });

  it('accepts an H1 followed by a blank line, a list or the end', () => {
    expect(looksLikeMarkdown('# Setup\n\nRun it.\n\n# Usage\n\nCall it.')).toBe(true);
    expect(looksLikeMarkdown('# Steps\n- one\n- two')).toBe(true);
    expect(looksLikeMarkdown('Intro\n# A\n\n# B')).toBe(true);
  });

  it('accepts empty-value labels over lists, and `;` in nested items', () => {
    expect(looksLikeMarkdown('Pros:\n- a\n- b\nCons:\n- c')).toBe(true);
    expect(looksLikeMarkdown('Summary: x\nSteps:\n1. a\n2. b')).toBe(true);
    expect(looksLikeMarkdown('1. Шаг\n   - пункт;\n   - ещё;')).toBe(true);
    expect(looksLikeMarkdown('Плюсы:\n- быстро\n- просто\nМинусы:\n- дорого')).toBe(true);
  });

  it('accepts a fenced block whose code has code signals', () => {
    expect(looksLikeMarkdown('Try:\n```js\nconst a = 1;\nif (a) {\n}\n```')).toBe(true);
  });

  it('accepts inline-only Markdown with two different inline signals', () => {
    expect(looksLikeMarkdown('Use **bold** for emphasis\nand `npm test` to check.')).toBe(true);
    expect(looksLikeMarkdown('See [the docs](https://ex.com/d)\nfor **more**.')).toBe(true);
  });

  it('rejects one inline signal, or inline signals in code', () => {
    expect(looksLikeMarkdown('This is **bold**\nand **also bold**.')).toBe(false);
    expect(looksLikeMarkdown('const s = `a ${b}`;\nconst n = 2 ** 3; // **x**')).toBe(false);
  });

  it('rejects headings, quotes and first list markers off column 0, and `>` without a space', () => {
    expect(looksLikeMarkdown('  # not a heading\n  # nor this')).toBe(false);
    expect(looksLikeMarkdown('  > indented\n  > quote')).toBe(false);
    expect(looksLikeMarkdown('>no space\n>again')).toBe(false);
    expect(looksLikeMarkdown('  - indented\n  - list')).toBe(false);
  });

  const literal: Record<string, string> = {
    yaml: 'name: deploy\non: push\njobs:\n  build:\n    runs-on: ubuntu\n    steps:\n      - uses: actions/checkout\n      - run: npm test',
    diff: 'diff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1,2 +1,2 @@\n- old line\n+ new line',
    jsdoc: '/**\n * Add two numbers.\n * @param a first\n * @param b second\n */',
    pythonRepl: '>>> x = 1\n>>> print(x)\n1\n>>> # done',
    pythonComments: '# compute the total\ntotal = sum(items)\n# show it\nprint(total)',
    shell: '$ npm test\n\n> app@1.0.0 test\n> vitest run\n\n ✓ src/a.test.ts (3 tests)',
    yamlListSemicolons: 'name: deploy\non: push\nsteps:\n- run: npm ci;\n- run: npm test;',
    yamlListKeyValues: 'name: ci\nenv: prod\njobs:\n- name: build\n- name: test',
    yamlCyrillic: 'имя: сервис\nсреда: прод\nшаги:\n- запуск: тест\n- проверка: да',
    headerlessDiff: '- const x = 1;\n+ const x = 2;',
    headerlessDiffCalls: '- foo(bar);\n- baz = 3;\n+ qux();',
    plusItems: '+ install;\n+ import;',
    shellComments: '# install deps\nnpm install\n# build\nnpm run build',
    jsdocSemicolons: '/**\n * @example\n * - foo();\n * - bar();\n */',
    yamlSequences: 'steps:\n- checkout\n- build\nenv:\n- A\n- B',
    yamlNameSteps: 'name: x\nsteps:\n- checkout\n- build',
    yamlItemsKind: 'items:\n- a\n- b\nkind: List',
    js: 'function f() {\n  // - not a list\n  // - really\n  return 1;\n}',
  };
  it.each(Object.entries(literal))('rejects %s', (_name, text) => {
    expect(looksLikeMarkdown(text)).toBe(false);
  });
});
