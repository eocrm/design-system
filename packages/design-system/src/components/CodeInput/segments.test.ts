import { segmentsOf } from './segments';
import type { CodeInputError, CodeInputToken } from './types';

const TOKENS: CodeInputToken[] = [
  { start: 0, end: 1, kind: 'name' },
  { start: 1, end: 2, kind: 'operator' },
  { start: 2, end: 3, kind: 'number' },
];

/** `segmentsOf`, checking on the way that the pieces add up to the value. */
function segments(
  value: string,
  tokens: CodeInputToken[] = [],
  errors: CodeInputError[] = [],
  cut?: number,
) {
  const result = segmentsOf(value, tokens, errors, cut);
  expect(result.map((s) => s.text).join('')).toBe(value);
  let at = 0;
  for (const s of result) {
    expect(s.start).toBe(at);
    at += s.text.length;
  }
  return result;
}

const kinds = (...args: Parameters<typeof segments>) =>
  segments(...args).map((s) => [s.text, s.kind]);
const marked = (...args: Parameters<typeof segments>) =>
  segments(...args)
    .filter((s) => s.error)
    .map((s) => s.text)
    .join('');

describe('segmentsOf', () => {
  it('gives each token its kind, in order, also when they come unsorted', () => {
    const expected = [
      ['a', 'name'],
      ['+', 'operator'],
      ['1', 'number'],
    ];
    expect(kinds('a+1', TOKENS)).toEqual(expected);
    expect(kinds('a+1', [...TOKENS].reverse())).toEqual(expected);
  });

  it('leaves text between tokens without a kind', () => {
    expect(kinds('a + 1', [TOKENS[0], { start: 4, end: 5, kind: 'number' }])).toEqual([
      ['a', 'name'],
      [' + ', undefined],
      ['1', 'number'],
    ]);
  });

  it('lets the earlier start win where tokens overlap', () => {
    const result = segments('abcdef', [
      { start: 2, end: 6, kind: 'number' },
      { start: 0, end: 4, kind: 'name' },
    ]);
    const kindAt = (i: number) =>
      result.find((s) => s.start <= i && i < s.start + s.text.length)?.kind;
    expect([0, 1, 2, 3, 4, 5].map(kindAt)).toEqual([
      'name',
      'name',
      'name',
      'name',
      'number',
      'number',
    ]);
  });

  it.each([
    ['past the end is clamped', { start: 2, end: 99 }, '1'],
    ['empty at the end marks the last character', { start: 3, end: 3 }, '1'],
    ['empty at the start marks the first character', { start: 0, end: 0 }, 'a'],
    ['wholly past the end marks nothing', { start: 7, end: 9 }, ''],
  ])('an error span %s', (_name, error, text) => {
    expect(marked('a+1', TOKENS, [error])).toBe(text);
  });

  it('has no segments for an empty value', () => {
    expect(segments('', [], [{ start: 0, end: 0 }])).toEqual([]);
  });

  it('marks an error across two tokens and keeps their kinds', () => {
    expect(segments('a+1', TOKENS, [{ start: 0, end: 2 }])).toEqual([
      { start: 0, text: 'a', kind: 'name', error: true },
      { start: 1, text: '+', kind: 'operator', error: true },
      { start: 2, text: '1', kind: 'number', error: false },
    ]);
  });

  it('starts a segment at the cut', () => {
    expect(segments('abc', [], [], 1).map((s) => s.start)).toEqual([0, 1]);
  });

  it('never splits a surrogate pair, which would draw two broken characters', () => {
    const result = segments("'😀", [], [{ start: 3, end: 3 }]);
    expect(result.map((s) => [s.text, s.error])).toEqual([
      ["'", false],
      ['😀', true],
    ]);
  });
});
