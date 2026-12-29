import type {
  CodeInputError,
  CodeInputSuggest,
  CodeInputToken,
  CodeInputTokenKind,
} from '@eocrm/design-system';

const NAMES: Record<string, string> = {
  height: 'Cabinet height, mm',
  width: 'Cabinet width, mm',
  depth: 'Cabinet depth, mm',
  'material.thickness': 'Board thickness, mm',
  'sections.count': 'Number of sections',
  'sections.width': 'Width of each section, mm',
};
const FUNCTIONS: Record<string, string> = {
  if: 'if(condition, then, else)',
  max: 'The largest value',
  min: 'The smallest value',
  round: 'To a whole number',
  sum: 'Total of a list',
};
const KEYWORDS = ['and', 'or', 'not'];

function kindOf(text: string): CodeInputTokenKind {
  if (/^\d/.test(text)) return 'number';
  if (text.startsWith("'")) return 'text';
  if (!/^[a-z]/i.test(text)) return 'operator';
  if (KEYWORDS.includes(text)) return 'keyword';
  if (Object.hasOwn(FUNCTIONS, text)) return 'function';
  return Object.hasOwn(NAMES, text) ? 'name' : 'unknown';
}

export function tokenize(value: string): CodeInputToken[] {
  const pieces = value.matchAll(/\d+(?:\.\d+)?|'[^']*'?|[a-z][\w.]*|[-+*/<>=!]+/gi);
  return [...pieces].map(({ 0: text, index }) => ({
    start: index,
    end: index + text.length,
    kind: kindOf(text),
  }));
}

/** The first problem in the formula, or `undefined`. */
export function check(value: string): Required<CodeInputError> | undefined {
  const tokens = tokenize(value);
  const unknown = tokens.find((t) => t.kind === 'unknown');
  if (unknown) {
    const { start, end } = unknown;
    return { start, end, message: `Unknown name "${value.slice(start, end)}"` };
  }
  const open: number[] = [];
  for (const { 0: bracket, index } of value.matchAll(/'[^']*'?|[()]/g)) {
    if (bracket === '(') open.push(index);
    else if (bracket === ')' && open.pop() === undefined)
      return { start: index, end: index + 1, message: 'This bracket closes nothing' };
  }
  const start = open.pop();
  if (start !== undefined) return { start, end: start + 1, message: 'This bracket is not closed' };
}

export const suggest: CodeInputSuggest = (value, caret, { explicit }) => {
  const typed = /[\w.]*$/.exec(value.slice(0, caret))![0];
  // Nothing after a typed space or digit; every name when asked for with Ctrl+Space.
  if (!/^[a-z]/i.test(typed) && !(explicit && typed === '')) return null;
  const rest = /^[\w.]*/.exec(value.slice(caret))![0];
  const names = Object.entries(NAMES).map(([label, description]) => ({
    insert: label,
    label,
    description,
    group: 'Sizes',
  }));
  const functions = Object.entries(FUNCTIONS).map(([label, description]) => ({
    insert: `${label}()`,
    label,
    description,
    group: 'Functions',
    caret: label.length + 1, // between the brackets
  }));
  return {
    from: caret - typed.length,
    to: caret + rest.length,
    options: [...names, ...functions].filter((o) => o.label.startsWith(typed)),
  };
};
