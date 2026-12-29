import type { TextareaHTMLAttributes } from 'react';

/**
 * What a piece of the text is; picks its colour. `'unknown'` is a name the
 * language does not have: danger colour with a dotted underline.
 */
export type CodeInputTokenKind =
  | 'number'
  | 'text'
  | 'name'
  | 'function'
  | 'keyword'
  | 'operator'
  | 'unknown';

/** One coloured piece of the text. Text that no token covers keeps the field's own colour. */
export interface CodeInputToken {
  /** Offset of the first character. */
  start: number;
  /** Offset after the last character. */
  end: number;
  /** What the piece is; picks its colour. */
  kind: CodeInputTokenKind;
}

/** One marked error. The span may be late or empty: an end past the text is clamped, a span wholly past it is not drawn, and an empty one marks one character. */
export interface CodeInputError {
  /** Offset of the first character. */
  start: number;
  /** Offset after the last character. */
  end: number;
  /** Read by screen readers as part of the field's description. Leave it out where the page already shows the text, e.g. in `<Field error>`. */
  message?: string;
}

/** One option of the suggestion list. */
export interface CodeInputSuggestion {
  /** Text that replaces `from`..`to`. */
  insert: string;
  /** Primary text of the option. */
  label: string;
  /** Muted second line. */
  description?: string;
  /** Section heading, shown once per run of options with the same value. */
  group?: string;
  /** Caret offset within `insert` after accepting. Default: its end. */
  caret?: number;
}

/** What `suggest` returns: the options, and the part of the text that the chosen one replaces. */
export interface CodeInputSuggestions {
  /** Offset where the replaced text starts, usually the start of the word at the caret. The list is placed there. */
  from: number;
  /** Offset after the replaced text, usually the end of that word. */
  to: number;
  /** Options in the order to show them. An empty array shows no list. */
  options: readonly CodeInputSuggestion[];
}

/**
 * Returns the suggestions at `caret`, or `null` for none. `explicit` is `true`
 * when the user asked for the list (Ctrl+Space, Alt+ArrowDown) and `false`
 * while typing.
 */
export type CodeInputSuggest = (
  value: string,
  caret: number,
  context: { explicit: boolean },
) => CodeInputSuggestions | null;

/** Height of one line and type scale; pairs with `InputSize`. */
export type CodeInputSize = 'sm' | 'md' | 'lg';

export interface CodeInputProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'defaultValue' | 'onChange' | 'rows' | 'cols' | 'wrap'
> {
  /** The text. Controlled only. Line breaks in it are shown as they are, also without `multiline`. */
  value: string;
  /** Called with the new text on every edit: typing, paste, undo, an accepted suggestion. */
  onChange: (value: string) => void;
  /** Coloured pieces of `value`, in any order. Where two overlap, the one that starts first wins. Default: none. */
  tokens?: readonly CodeInputToken[];
  /** Errors to underline. Any entry also sets `aria-invalid` and the error visual. Default: none. */
  errors?: readonly CodeInputError[];
  /** Supplies the suggestion list and makes the field an ARIA combobox. Called on typed text, on deleting while the list is open, on Ctrl+Space and on Alt+ArrowDown; never on focus or paste. Default: none. */
  suggest?: CodeInputSuggest;
  /**
   * Height of one line and type scale, the same as `<Input>`'s. Default `'md'`.
   * - `'sm'` — 24px; dense tables.
   * - `'md'` — 32px; forms.
   * - `'lg'` — 40px.
   */
  size?: CodeInputSize;
  /** Allow line breaks: Enter adds one and pasted ones stay. Default `false`: Enter does nothing and pasted line breaks become spaces. */
  multiline?: boolean;
  /** Error visual (red border and focus ring) and `aria-invalid`, for an error that has no place in the text. Default `false`. */
  invalid?: boolean;
}
