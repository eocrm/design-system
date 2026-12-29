# CodeInput — design (DS-130)

Approved by dpws on 2026-12-29.

## Why

eocrm Designer's product editor is made of tables whose cells hold formulas in its own small
language (`if(height >= 900, 3, 2)`, `sum(sections.width)`), often 20 to 50 on a screen. Today a cell
is `Textarea minRows={1}`. dpws asked for highlighting, marked errors and autocomplete. The consumer
is one component, `FormulaCell` in `services/designer/ui/src/products/editor/cells.tsx`.

## Goals

- A controlled one-line field that grows with its text, looks like `Input`, and knows no language:
  the consumer supplies tokens, errors and suggestions.
- Works in `Field` and with `aria-label`; `readOnly`, `disabled`, `maxLength`, `id`.
- Combobox keyboard pattern; browser undo, input methods and paste keep working.
- 50 on a page stay quick. The list is not clipped by a scrolling table.

## Non-goals

Gutter, toolbar, hover tooltips on errors, async suggestions, any grammar of our own. The change in
eocrm is not part of this work.

## Approaches

1. **New component; the highlighted text is in flow and sets the height, a transparent textarea fills
   it (picked).** No height measured in JS, so no layout thrash with 50 fields, and wrapping, column
   resize and print follow from CSS.
2. A "no language" mode in `LiquidEditor`: its state, menus and footer are built around `{{ }}`.
3. `contenteditable`: breaks undo, input methods and plain-text paste.

Only LiquidEditor's popup list is language-free. It moves to `_internal/SuggestionMenu`, used by
both; LiquidEditor looks and behaves as before and its `--liquid-editor-menu-*` tokens keep working.

## API

```ts
type CodeInputTokenKind =
  | 'number'
  | 'text'
  | 'name'
  | 'function'
  | 'keyword'
  | 'operator'
  | 'unknown';
interface CodeInputToken {
  start: number;
  end: number;
  kind: CodeInputTokenKind;
}
interface CodeInputError {
  start: number;
  end: number;
  message?: string;
}
interface CodeInputSuggestion {
  insert: string;
  label: string;
  description?: string;
  group?: string;
  /** Caret offset within `insert`. Default: its end. */ caret?: number;
}
interface CodeInputSuggestions {
  from: number;
  to: number;
  options: readonly CodeInputSuggestion[];
}
type CodeInputSuggest = (
  value: string,
  caret: number,
  context: { explicit: boolean },
) => CodeInputSuggestions | null;

interface CodeInputProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'defaultValue' | 'onChange' | 'rows' | 'cols' | 'wrap'
> {
  value: string;
  onChange: (value: string) => void;
  tokens?: readonly CodeInputToken[];
  errors?: readonly CodeInputError[];
  suggest?: CodeInputSuggest;
  size?: 'sm' | 'md' | 'lg';
  multiline?: boolean;
  invalid?: boolean;
}
```

`ref` and the rest go to the textarea; `className` and `style` to the root.

## Decisions

Changes to what DS-130 asked, agreed with dpws:

1. `suggest` gets `{ explicit }`: true for Ctrl+Space and Alt+ArrowDown, false while typing. Without
   it a callback cannot tell a typed space from a request for the full list.
2. `errors[].message` is optional: inside a `Field` that already shows the text, passing it again
   makes a screen reader read it twice.
3. Error spans may be late (Designer calculates behind the typing) or empty (`[length, length]` for an
   unfinished formula). Spans are clamped to the text; an empty one is widened to one character.
4. Tab leaves the field when accepting would change nothing (`height` already typed in full). Enter
   then only closes the list.
5. Pasted line breaks become spaces unless `multiline`; trailing ones are dropped. A stored value
   that has line breaks is shown as it is, never rewritten.
6. A suggestion that would make the text longer than `maxLength` is not offered: the browser would
   cut the name short.

Calls left to the builder and made here:

- The list opens on typed text only, never on focus, deletion, paste or undo. Deleting while it is
  open updates it. Moving the caret, blur, or a `value` that changes from outside closes it.
- Inserting goes through `document.execCommand('insertText')`, the only way to stay in the browser's
  undo stack (checked in Chromium: undo and redo both work). Where it is missing: `setRangeText` and
  an `input` event.
- Keys pressed during an input method's composition are not handled. Shift+Tab always leaves.
- Enter without a list does nothing unless `multiline`; it does not submit a form.
- Errors are a wavy underline, so not by colour alone. `invalid` or any error sets `aria-invalid`.
- Colours are CodeBlock's syntax colours: they are already gated at AA on `--color-bg-subtle`.
  No weight or style differs per kind, since that could move glyphs.
