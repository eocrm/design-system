# TreeView — per-row actions (DS-108)

Requested for the eocrm wiki (EO-296). The Wiki screen is one TreeView: spaces
are top-level folders and pages sit under them. Each row needs actions, as in
Notion or Confluence: a "＋" to create a page under that row, and a "⋯" menu
(Move…, Archive). Approved by dpws on 2026-11-29; the keyboard model was dpws's
choice.

## Approaches

1. **Data-driven `rowActions`, with a row menu on Shift+F10 or the Context-menu
   key (chosen).** The tree stays a single Tab stop, as WAI-ARIA tree requires,
   and this is the VS Code / Explorer convention. The DS owns naming, keyboard
   access and drag safety.
2. Tab from a row into its buttons. Rejected by dpws: it breaks "Tab leaves the
   tree" and makes long trees slow to tab past.
3. Free-form `renderRowActions(node) => ReactNode`. Rejected as my call: the DS
   could no longer guarantee naming, keyboard reach, or that a click never
   selects or drags.

## API

`rowActions?: (node: TreeViewNode) => TreeViewRowAction[]` on `TreeViewProps`.

`TreeViewRowAction` is
`{ id: string; label: string; icon?: ReactNode; onSelect: () => void; inline?: boolean; tone?: 'danger'; disabled?: boolean }`.

- The consumer writes each label per node, e.g. "New page in Customer
  Success". An empty array means the row has no actions.
- `inline: true` actions render as small icon-only buttons in the row: the
  icon is required, and the label is the button's accessible name and
  tooltip. They show on row hover and while the row has focus. Every action,
  inline or not, is also listed in the row menu.
- A "⋯" button opens the row menu. It is shown with the inline buttons when the
  row has at least one action. Its accessible name is i18n "More actions for
  {label}" / "Ещё действия: {label}".
- Works in both the `list` and `chart` views.

## Behaviour

- **Keyboard.** On a focused row, Shift+F10 or the ContextMenu key opens that
  row's menu (DS `DropdownMenu`, anchored to the row). Arrow keys,
  Enter/Escape and focus return to the row follow the existing menu behaviour.
  The tree's own keys (arrows, Enter/Space select, the move keys) are
  unchanged.
- **Screen readers.** Each row with actions gets an `aria-description` (i18n)
  that mentions the Shift+F10 shortcut. The inline buttons and "⋯" are
  pointer conveniences: they sit inside the row with `tabIndex=-1` and are
  hidden from the accessibility tree, so screen readers never announce them as
  extra tree items. Their content is reachable through the menu.
- **Pointer and touch.** Clicking or tapping a button runs that action, or
  opens the menu for "⋯". It never selects, toggles, focuses-and-selects or
  starts a drag. Under `(pointer: coarse)` the "⋯" stays visible on the
  selected row, or on every row, since there is no hover. Buttons keep the
  44px touch hit area (`touch-hit-area` mixin).
- **Context-menu click.** A right-click on a row opens the same menu at the
  pointer. This is a consumer expectation from file explorers. It is
  suppressed when the row has no actions, so the browser menu stays.
- **Visual.** Tokens only. Actions sit at the row's inline end and don't move
  the label. The row doesn't change height. Focus rings use `:focus-visible`.

## Docs / tests / demo

JSDoc and `docs/components/TreeView.md` (with an anti-pattern: don't nest
interactive content in `content`, use `rowActions`). Add i18n en + ru. Add
tests:

- menu keys open the menu, and focus returns to the row afterwards;
- `onSelect` fires;
- clicking an inline button doesn't select, toggle or drag;
- the buttons aren't in the a11y tree;
- right-click opens the menu, or doesn't when the row has no actions;
- works in both views.

Playground: in the Wiki-like example, add "＋" and "⋯" (Move…, Archive).

## Left to the builder

Exact layout and placement CSS, the icon set for "⋯" (an existing DS icon),
and how the row anchors the menu in chart view.
