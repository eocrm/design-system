import type { CodeInputError, CodeInputToken, CodeInputTokenKind } from './types';

/** A run of text drawn as one `<span>`. */
export interface Segment {
  start: number;
  text: string;
  kind?: CodeInputTokenKind;
  error: boolean;
}

/** Clamps an error to the text and widens an empty one to a character: the next, or the last at the end. */
function errorSpan(error: CodeInputError, length: number) {
  const start = Math.max(error.start, 0);
  const end = Math.min(error.end, length);
  if (end > start) return { start, end };
  return start < length ? { start, end: start + 1 } : { start: length - 1, end: length };
}

/**
 * Cuts `value` at every token and error boundary, and at `cut` when given.
 * The texts of the segments always add up to `value`, whatever the spans are:
 * tokens and errors may be computed behind the typing.
 */
export function segmentsOf(
  value: string,
  tokens: readonly CodeInputToken[],
  errors: readonly CodeInputError[],
  cut = 0,
): Segment[] {
  const { length } = value;
  const sorted = [...tokens].sort((a, b) => a.start - b.start);
  const spans = errors.filter((e) => e.start <= length).map((e) => errorSpan(e, length));
  // An offset inside a surrogate pair moves to its start: half a pair draws as a broken glyph.
  const whole = (x: number) => (value.codePointAt(x - 1)! > 0xffff ? x - 1 : x);
  const cuts = [0, cut, ...[...sorted, ...spans].flatMap((s) => [s.start, s.end])];
  const edges = [...new Set(cuts.map(whole))]
    .filter((x) => x >= 0 && x < length)
    .sort((a, b) => a - b);

  let next = 0;
  return edges.map((start, i) => {
    const end = edges[i + 1] ?? length;
    while (next < sorted.length && sorted[next].end <= start) next += 1;
    const token = sorted[next];
    return {
      start,
      text: value.slice(start, end),
      kind: token && token.start <= start ? token.kind : undefined,
      error: spans.some((s) => s.start < end && s.end > start),
    };
  });
}
