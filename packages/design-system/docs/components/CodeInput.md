# `<CodeInput>` — one-line formula field with highlighting, marked errors and autocomplete

A compact field for a formula or another short code, made for tables with dozens of them. It looks like `<Input>`, grows with its text, and knows no language: you supply `tokens`, `errors` and `suggest`. Controlled only (`value` + `onChange`).

```tsx
import { useState } from 'react';
import { CodeInput, type CodeInputSuggest, type CodeInputToken } from '@eocrm/design-system';

const NAMES = ['height', 'width', 'depth'];
const FUNCTIONS = ['if', 'sum'];

function tokenize(value: string): CodeInputToken[] {
  return [...value.matchAll(/(\d+(?:\.\d+)?)|([a-z]\w*)|([-+*/<>=]+)/gi)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    kind: m[1]
      ? 'number'
      : m[3]
        ? 'operator'
        : FUNCTIONS.includes(m[0])
          ? 'function'
          : NAMES.includes(m[0])
            ? 'name'
            : 'unknown',
  }));
}

const suggest: CodeInputSuggest = (value, caret, { explicit }) => {
  const typed = /\w*$/.exec(value.slice(0, caret))![0];
  if (!typed && !explicit) return null;
  const rest = /^\w*/.exec(value.slice(caret))![0];
  return {
    // The whole word at the caret is replaced, also when the caret is inside it.
    from: caret - typed.length,
    to: caret + rest.length,
    options: [
      ...NAMES.map((n) => ({ insert: n, label: n, group: 'Sizes' })),
      // `caret: n.length + 1` leaves the caret between the brackets.
      ...FUNCTIONS.map((n) => ({
        insert: `${n}()`,
        label: n,
        group: 'Functions',
        caret: n.length + 1,
      })),
    ].filter((o) => o.label.startsWith(typed)),
  };
};

function WidthFormula() {
  const [value, setValue] = useState('if(height >= 900, 3, 2)');
  return (
    <CodeInput
      aria-label="Width"
      value={value}
      onChange={setValue}
      tokens={tokenize(value)}
      suggest={suggest}
    />
  );
}
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `value` | `string` | yes | The text. Controlled only. Line breaks in it are shown as they are, also without `multiline`. |
| `onChange` | `(value: string) => void` | yes | Called with the new text on every edit: typing, paste, undo, an accepted suggestion. |
| `tokens` | `readonly CodeInputToken[]` | no | Coloured pieces of `value`, in any order. Where two overlap, the one that starts first wins. Default: none. |
| `errors` | `readonly CodeInputError[]` | no | Errors to underline. Any entry also sets `aria-invalid` and the error visual. Default: none. |
| `suggest` | `CodeInputSuggest` | no | Supplies the suggestion list and makes the field an ARIA combobox. Called on typed text, on deleting while the list is open, on Ctrl+Space and on Alt+ArrowDown; never on focus or paste. Default: none. |
| `size` | `'sm' \| 'md' \| 'lg'` | no | Height of one line and type scale, the same as `<Input>`'s. Default `'md'`. - `'sm'` — 24px; dense tables. - `'md'` — 32px; forms. - `'lg'` — 40px. |
| `multiline` | `boolean` | no | Allow line breaks: Enter adds one and pasted ones stay. Default `false`: Enter does nothing and pasted line breaks become spaces. |
| `invalid` | `boolean` | no | Error visual (red border and focus ring) and `aria-invalid`, for an error that has no place in the text. Default `false`. |
| …native | | | plus native `<textarea>` attributes |

<!-- props:end -->

- **Refs and props:** `ref` and native attributes (`id`, `name`, `placeholder`, `maxLength`, `readOnly`, `disabled`, `aria-*`) go to the `<textarea>`; `className` and `style` go to the root.
- **Spans may be late.** `tokens` and `errors` can be computed behind the typing: an end past the text is clamped, a span wholly past it is not drawn, and no text is lost.
- **Line breaks:** without `multiline`, Enter adds none and does not submit a form, and pasted ones become spaces (text dropped with the mouse keeps them). A stored value that has them is shown as it is.
- **In a table** a long formula wraps instead of widening its column, in both `Table` layouts, as in `Textarea`.

#### Suggestions

`suggest(value, caret, { explicit })` returns `{ from, to, options }`, or `null` for no list. It is synchronous: filter data you already have.

**`explicit`** is `true` when the user asked for the list with Ctrl+Space or Alt+ArrowDown, and `false` while typing. Use it to return every name for an explicit request at an empty spot, and `null` after a typed space or digit.

- ArrowUp / ArrowDown move, Enter or Tab accepts, Escape closes. Tab leaves the field when the option is already typed in full; Shift+Tab always leaves.
- The list opens on typed text or on request, never on focus, paste or undo. Moving the caret, leaving the field or a new `value` from outside closes it.
- An option that would make the text longer than `maxLength` is not offered.
- Undo takes back an accepted option.

#### Errors in a `Field`

Each of `errors` is underlined and sets `aria-invalid`. Its `message` is added to the field's description, which screen readers read on focus; it is not announced while the user types. When a `<Field error>` already shows the text, leave `message` out, or it is read twice:

```tsx
<Field label="Width" error={problem?.text}>
  <CodeInput
    value={value}
    onChange={setValue}
    errors={problem ? [{ start: problem.start, end: problem.end }] : []}
  />
</Field>
```

#### When NOT to use

- ❌ A Liquid template: use `LiquidEditor`.
- ❌ Read-only code: use `CodeBlock`.
- ❌ Prose: use `Textarea`.
- ❌ One of a few fixed values: use `Select`.

#### Anti-patterns

- ❌ `errors` with neither a `message` nor visible text elsewhere: the underline alone does not say what is wrong.
- ❌ `kind: 'unknown'` as the only sign of a wrong name: it is visual only and does not set `aria-invalid`. Add an entry to `errors` too.

**Touch devices:** On touch devices (`pointer: coarse`) the field is 44px high with 16px text at every size. Override `--code-input-height-*` and `--code-input-font-size-*` in your own `@media (pointer: coarse)` block to opt out.
