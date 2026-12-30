# `<LiquidEditor>` — Liquid template editor

Liquid template editor: syntax highlighting, line-number gutter, variable-insert menu, tag-insert menu (`if`/`case`/`assign`… snippets), caret autocomplete, client-side unknown-variable flagging, and a controlled preview pane. Controlled only (`value` + `onChange`). It never parses or renders Liquid — backend syntax errors arrive via `invalid`/`error`; the rendered preview arrives via `preview`/`previewStatus`.

```tsx
const VARS = [
  { code: 'first_name', label: 'First name', type: 'text', group: 'Built-in' },
  { code: 'last_name', label: 'Last name', type: 'text', group: 'Built-in' },
];

<LiquidEditor value={formula} onChange={setFormula} variables={VARS} />;
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `value` | `string` | yes | Controlled template source. |
| `onChange` | `(value: string) => void` | yes | Fires on every edit (typing, paste, variable insert, autocomplete accept). |
| `variables` | `LiquidVariable[]` | no | Available variables → insert menu, autocomplete, unknown flagging. |
| `variablePathLabels` | `Record<string, string>` | no | Labels for undeclared intermediate nodes in the nested Insert variable menu, keyed by dotted path — e.g. `{ 'record.cf': 'Custom fields' }` names the `record.cf` sub-menu without declaring `record.cf` as an insertable variable. A declared variable's `label` at the same path wins. A merged single-child chain (shown as `a.b`) is keyed by its full path (`a.b`). Menu-only: inserted text and autocomplete are unchanged. |
| `flagUnknownVariables` | `boolean` | no | Underline `{{ vars }}` not present in `variables`. Default `true` (no-op when `variables` empty). |
| `invalid` | `boolean` | no | External error visual (red border) — set from a backend Liquid syntax error. Default `false`. |
| `error` | `ReactNode` | no | External error message shown in the footer. Pairs with `invalid`. |
| `preview` | `ReactNode` | no | Consumer-rendered preview output. When set (or `previewStatus` ≠ 'idle'), the pane shows. |
| `previewStatus` | `'idle' \| 'loading' \| 'error'` | no | Preview pane chrome. Default `'idle'`. |
| `previewPlacement` | `'bottom' \| 'right'` | no | Preview pane position. Default `'bottom'`. |
| `showLineNumbers` | `boolean` | no | Show the line-number gutter. Default `true`. |
| `showToolbar` | `boolean` | no | Show the toolbar (Insert tag and Insert variable menus). Default `true`. |
| `toolbarActions` | `ReactNode` | no | Custom action buttons rendered in the toolbar, right-aligned just before the "Insert tag" and "Insert variable" buttons (e.g. a Docs / Help link). Pass `<Button size="sm">` elements (or a fragment of them); a `ghost` variant pairs well next to the bordered "Insert variable" button. Only renders when `showToolbar` is true. |
| `tags` | `readonly LiquidTag[]` | no | Liquid tags offered by the "Insert tag" toolbar menu (and `{%` autocomplete). Default: all six (`if`, `unless`, `case`, `assign`, `capture`, `comment`). `[]` hides the menu and disables `{%` autocomplete. Loop tags (`for`) are never offered. |
| `filters` | `readonly string[]` | no | Filter names offered in autocomplete after `\|`. Replaces the defaults, so to add to them spread `DEFAULT_LIQUID_FILTERS`: `filters={[...DEFAULT_LIQUID_FILTERS, 'local_date']}`. Default: `DEFAULT_LIQUID_FILTERS` (`upcase`, `downcase`, `date`, `default`, …). |
| `minRows` | `number` | no | Minimum visible rows. Default `4`. |
| `maxRows` | `number` | no | Maximum visible rows before the editor scrolls internally. Default unbounded. |
| `readOnly` | `boolean` | no | Read-only: caret + selection allowed, no edits. Default `false`. |
| `disabled` | `boolean` | no | Disabled: non-interactive + dimmed. Default `false`. |
| `id` | `string` | no | Optional id forwarded to the textarea (for `<Field>` / label association). |
| `name` | `string` | no | Optional name forwarded to the textarea. |
| `placeholder` | `string` | no | Placeholder shown when empty. |
| `aria-label` | `string` | no | Accessible label (defaults to the i18n `liquidEditor.editorLabel` when omitted OR empty — an empty string is not an explicit name). |
| `aria-labelledby` | `string` | no | Id of an external label element. |
| `aria-describedby` | `string` | no | Id(s) of external description element(s). Merged with the component's own footer description (the `error` / unknown-variable message), so a screen reader announces both. You usually don't need this — the footer is wired automatically; pass it only to add an extra external description. |
| `className` | `string` | no | Extra class on the root wrapper. |

<!-- props:end -->

**Toolbar:** the right-aligned "Insert variable" dropdown is a bordered `secondary` `sm` button. Pass `toolbarActions` (a `ReactNode`, e.g. `<Button variant="ghost" size="sm">…</Button>` for a Docs/Help link) to add extra buttons right-aligned just before it. Hidden when `showToolbar={false}`.

**Gutter:** `showLineNumbers={false}` hides the line-number gutter (default `true`) — right for single-line formula inputs and dense forms; combine with `showToolbar={false}` for the most minimal chrome.

**Grouped/dotted palettes (`group`, `description`, `collection`):** each `variables` entry can carry a `group` (a section label in the insert menu, first-seen order — ungrouped entries render unlabeled), a `description` (a muted second line in the insert menu and autocomplete list, and — when the caret sits inside that exact reference — the footer, as `label — description`), and `collection: true` (an autocomplete/menu "list" tag; inserting it drops a `{% for item in code %}{{ item }}{% endfor %}` snippet with the caret left after `{{ item }}`, instead of `{{ code }}`). Unknown-variable flagging matches on the dotted `code` **root** (a variable coded `event.type` still validates inside `event.type.sub` — nested-field codes don't false-flag as unknown); autocomplete prefix-matches the full dotted `code` (typing `ev` or `event.t` suggests `event.type`).

```tsx
const VARS = [
  {
    code: 'event.type',
    label: 'Event type',
    group: 'Event',
    description: 'The journal event type',
  },
  {
    code: 'record.associations',
    label: 'Associations',
    group: 'Record',
    collection: true,
    description: "The record's links — iterate with for",
  },
];

<LiquidEditor value={tpl} onChange={setTpl} variables={VARS} />;
```

**Extending the filter autocomplete:** `filters` replaces the built-in list. To keep the defaults and add your own, spread the exported `DEFAULT_LIQUID_FILTERS`: `<LiquidEditor filters={[...DEFAULT_LIQUID_FILTERS, 'local_date']} />`.

**Insert tag menu + `tags`:** next to "Insert variable" the toolbar shows an "Insert tag" menu: `if`, `if … else`, `if … elsif … else`, `unless`, `case`, `assign`, `capture`, `comment`. Choosing one inserts the full block with the caret in the condition/name slot (for `comment`, in the body); a non-empty selection becomes the block body (for `assign`, the value). `tags` filters which tags are offered (`'if' | 'unless' | 'case' | 'assign' | 'capture' | 'comment'`, default all six); `tags={[]}` hides the menu and disables `{%` autocomplete. Loop tags are never offered — a `collection` variable already inserts a `for` loop from "Insert variable".

```tsx
<LiquidEditor value={tpl} onChange={setTpl} variables={VARS} tags={['if', 'assign']} />
```

**`{%` tag autocomplete:** typing `{%` suggests the allowed tags (first word only), including inside `{% comment %}` / `{% raw %}` bodies; accepting expands the full snippet, consuming a `%}` right after the caret and keeping a `{%-` dash. It does not open inside an already-complete tag such as `{% if x %}`.

**Undo:** the browser's Undo and Redo take an accepted suggestion, or an insert from either menu, back and forth like typed text.

**Nested variables:** dotted codes (`record.status.name`) render in "Insert variable" as nested sub-menus (`record › status › name`) within their group. Single-child chains are flattened: a node with one child and no declared variable of its own merges into it, so a lone `event.type` is a plain top-level item and `record.status.id` + `record.status.name` is one `record.status` sub-menu. A declared parent (`record.status` declared alongside `record.status.name`) is the first item inside its own sub-menu, and its human `label` (when set) names that sub-menu. Autocomplete still prefix-matches the full dotted code. A dotted root whose variables sit in different `group`s appears under each group. In a **named** group whose variables all share one undeclared root (every Record variable is `record.*`), that root hop is dropped and its children list directly under the group label (`RECORD › id, title, status ›`) — the label already names it; unnamed groups and a declared root keep the root sub-menu. To name an undeclared intermediate sub-menu without making it insertable, pass `variablePathLabels` keyed by dotted path (`{ 'record.cf': 'Custom fields' }`; a merged chain is keyed by its full path, and a declared variable's `label` wins). Inserted text and autocomplete always use the full code (`{{ record.status.name }}`).

When NOT to use: a formula or another language that is not Liquid → `CodeInput`; plain prose → `Textarea`; static read-only code → playground `CodeBlock`. Don't expect it to validate syntax (feed `error` from the backend) or to produce its own preview (preview is consumer-rendered).

Inside a `<Field>`, the label is associated automatically (`id` / `aria-labelledby`):

```tsx
<Field label="Message">
  <LiquidEditor value={message} onChange={setMessage} variables={VARS} />
</Field>
```

- ❌ Adding `margin`/positioning hoping the editor self-places — that is the parent's job (`<Stack>` / `<Cluster>` / a wrapper `className`).
- ❌ Building a tag inserter via `toolbarActions` — the editor exposes no caret API; use the built-in "Insert tag" menu and `tags`.
- ❌ Passing `'for'` (or other loop tags) in `tags` to offer loops — unsupported; mark the variable `collection: true` instead.

**Touch devices:** On touch devices (`pointer: coarse`) the editor text is 16px so iOS does not zoom on focus; the textarea and highlight layer share the one token, so they stay glyph-aligned.
