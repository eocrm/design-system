# `<Textarea>` — multi-line text

The dumb multi-line companion to `<Input>`. Auto-grows by default; capped by `maxRows`. Optional character counter below the field.

```tsx
import { Textarea } from '@eocrm/design-system';

// Default — auto-grows, 3 min rows, no max.
<Textarea placeholder="Write something…" />

// With counter (Twitter-style).
<Textarea maxLength={140} defaultValue={value} onChange={(e) => setValue(e.target.value)} />

// Fixed rows + drag-to-resize.
<Textarea autoGrow={false} minRows={4} resize="vertical" />

// Capped growth.
<Textarea minRows={2} maxRows={8} />

// Error state.
<Textarea invalid aria-describedby="bio-error" />
<p id="bio-error">Bio is required.</p>
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `invalid` | `boolean` | no | Toggles the error visual (red border + danger focus ring) and sets `aria-invalid="true"`. Pair with a visible error message and an `aria-describedby` pointer at the message id. |
| `size` | `'sm' \| 'md' \| 'lg'` | no | Visual size. Defaults to `'md'`. Affects typography + padding only, not height — that comes from `minRows`. With `minRows={1}` the padding is set so that the field is as tall as an `Input` of the same size. - `'sm'` — tighter padding + `--font-size-sm`. Used in dense forms. - `'md'` — default padding + `--font-size-md`. Most form contexts. - `'lg'` — same padding as md but `--font-size-lg`. Hero / focus textareas. Note: this collapses the native HTML `<textarea size>` attribute. Use `style={{ width }}` or a parent container for explicit width. |
| `disableAutofill` | `boolean` | no | Block browser autofill AND password managers from offering to fill this textarea. Same heuristic as Input — see Input's JSDoc for the full set of opt-out attributes applied. Smart default: when omitted, block iff `autoComplete` is also omitted (or `'off'`). Explicit autocomplete hints opt back IN to autofill. Pass `true` to force-block, `false` to force-allow. |
| `minRows` | `number` | no | Minimum visible rows. The textarea never renders shorter than this, regardless of content. Default: `3`. Also seeds the native `rows` attribute for SSR / no-JS rendering. Use `1` next to single-line controls: the field starts at their height and grows with its text. |
| `maxRows` | `number` | no | Maximum visible rows. Beyond this, content scrolls inside the field instead of expanding further. Only meaningful when `autoGrow` is true. Default: `undefined` (unbounded growth). |
| `autoGrow` | `boolean` | no | When true, height adapts to content between `minRows` and `maxRows`, and follows the field's width as the text re-wraps. Default: `true`. When false, height locks at `minRows` and a scrollbar appears past it. |
| `resize` | `'none' \| 'vertical' \| 'both'` | no | User-drag resize handle direction. Default: `'vertical'`. **Forced to `'none'`** when `autoGrow` is `true` — user-drag fights the auto-grow measurement and produces erratic behavior. To enable a resize handle, opt out of auto-grow with `autoGrow={false}`. |
| `showCount` | `boolean` | no | Show the character counter (`${value.length}` or `${value.length} / ${maxLength}` when both are set). Default: `true` when `maxLength` is set, `false` otherwise. The counter renders as a `<span aria-live="polite" aria-atomic="true">` inside the wrapper, below the textarea. It updates on every input — works for both controlled and uncontrolled textareas. |
| …native | | | plus native `<textarea>` attributes |

<!-- props:end -->

- **Smart autofill blocking** — same heuristic as Input.

#### When NOT to use

- ❌ Single-line input → `<Input>`. For text that may grow, next to single-line controls, use `minRows={1}`: it starts at their height.
- ❌ Choosing from a fixed list → `<Select>`.
- ❌ Rich text editing (bold, lists, mentions) → use `<RichTextEditor>` (toolbar, list toggles, mark shortcuts shipped).
- ❌ Password fields → `<PasswordInput>`.

#### Anti-patterns

- ❌ Using `placeholder` as a label.
- ❌ Setting both `autoGrow={true}` AND expecting `resize="vertical"` to render a drag handle — auto-grow wins; the handle is hidden.
- ❌ Building your own character counter outside the component when `maxLength` / `showCount` would do it.

Forwards the `<textarea>` (not the wrapper `<div>`) via ref. All native textarea attributes pass through except `size` (shadowed by the size prop) and `rows` (computed from `minRows`). It always renders a wrapper `<div>` so the optional counter has somewhere to live, unlike `<Input>`.

**Touch devices:** On touch devices (`pointer: coarse`) text is 16px at every size, so iOS does not zoom on focus, and a one-row field (`minRows={1}`) is 44px tall. Override `--textarea-font-size-*` and `--textarea-single-row-height-*` in your own `@media (pointer: coarse)` block to opt out.
