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
    expect(looksLikeMarkdown('- [ ] todo\n- [x] done')).toBe(true);
    expect(looksLikeMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toBe(true);
    expect(looksLikeMarkdown('# Title\nbody\n###### Small')).toBe(true);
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
});
