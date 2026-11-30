# `<TreeView>` — lazily loaded hierarchy, as a file list or an org chart

TL;DR: a WAI-ARIA tree for hierarchies the app loads level by level (organization units, folders, categories). Two views of the same data: `list` (file-explorer rows) and `chart` (classic top-down org chart). The app owns fetching, caching and errors; TreeView owns rendering, keyboard, focus, selection and the loading / error / "N more" rows.

```tsx
import { TreeView, type TreeViewNode } from '@eocrm/design-system';

const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
const children = useQueries({ queries: [...expanded].map((id) => unitsQuery({ parent: id })) });
const byId = new Map([...expanded].map((id, i) => [id, children[i]]));

<TreeView
  aria-label="Organization structure"
  view="list" // or "chart"
  roots={roots.map(toNode)}
  childrenOf={(id) => {
    const q = byId.get(id);
    // No data yet: failed (and not retrying) → error row, otherwise → loading row.
    if (!q?.data) return q?.isError && !q.isFetching ? { error: true } : undefined;
    return q.data.units.map(toNode); // loaded data stays even if a background refetch fails
  }}
  expandedIds={expanded}
  onExpandedChange={(id, open) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    })
  }
  selectedId={selectedId}
  onSelect={openDrawer}
  onRetry={(id) => byId.get(id)?.refetch()}
  overflowOf={(parentId) =>
    hiddenCount(parentId) > 0 ? { label: t('more', { count: hiddenCount(parentId) }) } : null
  }
/>;
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `aria-label` | `string` | yes | Accessible name of the tree, e.g. "Organization structure". Required. |
| `view` | `'list' \| 'chart'` | no | Presentation. Default `'list'`. - `'list'` — file-explorer rows indented per level with a chevron; ↑/↓ walk rows, →/← expand/collapse. - `'chart'` — classic top-down org chart of boxes with connector lines; scrolls horizontally inside itself when wider than its container. Spatial keys: ↓ expands or enters, ↑ collapses or goes to the parent, ←/→ between siblings. |
| `roots` | `TreeViewNode[]` | yes | Top-level nodes. |
| `childrenOf` | `(id: string) => TreeViewChildren` | yes | Children of an expanded node: the array once loaded, `undefined` while loading, `{ error: true }` on failure. Called only for expanded nodes. |
| `expandedIds` | `ReadonlySet<string>` | yes | Ids of expanded nodes (controlled). Fetch a node's children when it appears here. |
| `onExpandedChange` | `(id: string, expanded: boolean) => void` | yes | Called when the user expands or collapses a node. |
| `selectedId` | `string \| null` | no | Selected node id (controlled). Ignored when `onSelect` is absent. |
| `onSelect` | `((id: string) => void)` | no | Called on click / Enter / Space on a node. Omit for a tree without selection (no `aria-selected`). Selection never follows focus. |
| `onRetry` | `((id: string) => void)` | no | Makes a failed level's "Couldn't load. Retry" row actionable; called with the parent id. Without it the row is inert text. |
| `overflowOf` | `((parentId: string \| null) => TreeViewOverflow \| null)` | no | "N more not shown" row at the end of a level (`parentId` `null` = root level), or `null` for none. Pass `onLoadMore` to make it actionable. |
| `highlightedIds` | `ReadonlySet<string>` | no | Ids to paint as a path, e.g. the selected node's ancestor ids plus its own id (TreeView cannot derive ancestors: `childrenOf` is only called for expanded nodes). Visual only — no ARIA, no effect on selection or focus. Ids not rendered are ignored. List view: accent edge on the rows; chart view: accent boxes and the connector lines between highlighted parents and children. |
| `onHoverChange` | `((id: string \| null) => void)` | no | Pointer entered/left a node's row (list) or box (chart); `null` on leave. Pointer only — no ARIA, focus or selection effect. Pair with `highlightedIds` to paint a hover chain. |
| `onMove` | `((move: TreeViewMove) => void)` | no | Opt in to moving nodes (list view only). Fires after a pointer / touch drop (drag a row: top quarter of a row drops before it, bottom quarter after it, the middle inside it; touch drags after a long press) or a keyboard move (Ctrl/Cmd+Shift+↑/↓ reorder, → into the previous sibling, ← out to the grandparent). TreeView stays controlled: update `roots` / `childrenOf`. A no-op never fires. `index` counts the new parent's loaded children after the node left its old place; `null` = append (omit the position in your API call). After a move into a collapsed node or a leaf, `onExpandedChange(parent, true)` follows: set `hasChildren: true` on the new parent. |
| `canDrop` | `((id: string, targetParentId: string \| null) => boolean)` | no | App veto for a candidate new parent (`null` = root level), checked for every move. Default: allow. |
| `rowActions` | `((node: TreeViewNode) => TreeViewRowAction[])` | no | Per-row actions (both views), called per rendered node; `[]` = none. Every action is in the row menu, opened by the row's "⋯" button, a right-click on the row, or Shift+F10 / the ContextMenu key on the focused row (the tree stays one Tab stop). `inline` actions also show as icon buttons on hover / focus. The buttons are pointer-only conveniences, hidden from assistive tech; the menu holds them all. A button press never selects, toggles or drags the row. |
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

- **Nodes.** `TreeViewNode = { id: string; label: string; hasChildren: boolean; content?: ReactNode }`. `hasChildren` drives the chevron / toggle and `aria-expanded` even before the children load; `label` is the accessible name and the typeahead text.
- **Lazy by contract.** `childrenOf(id)` is called only for expanded nodes: return the array once loaded, `undefined` while loading, including a query that is pending but not fetching (a "Loading…" row), `{ error: true }` on failure (a "Couldn't load. Retry" row; actionable only with `onRetry`). `childrenOf` must also return `undefined` while a retry is in flight (react-query v5 keeps `isError` true while refetching after an error: return the error only when there is no data and nothing is fetching), otherwise there is no loading row and a second failure is silent. Start the fetch when an id appears in `expandedIds`. A tree already in memory is fine too: return arrays immediately, don't fake loading.
- **Controlled.** `expandedIds` / `onExpandedChange` and `selectedId` / `onSelect` are controlled. Omit `onSelect` for a tree without selection. Selection never follows focus: arrows move, Enter / Space / click select.
- **Overflow.** `overflowOf(parentId)` (`null` = root level) returns `{ label, onLoadMore?, loading? }` (or `null`) and adds a muted "N more not shown" row at the end of a level. `onLoadMore` makes it actionable, `loading` marks the fetch in flight; focus then moves to the first new item (if nothing new arrives it stays on the overflow row).
- **Rows** are named by `label`; `content` is visual only and must not contain buttons, links or inputs (a treeitem's content is not separately reachable). Per-row actions go in `rowActions` (below).
- **Keyboard — list:** ↑/↓ move, → expands or enters, ← collapses or goes to the parent, Home/End, Enter/Space select, type to jump (the typeahead buffer resets after 500ms). **Chart:** ↓ expands or enters, ↑ collapses or goes to the parent, ←/→ move between siblings; the tree describes these keys to screen readers (merged with your own `aria-describedby`).
- **Screen readers:** one tab stop; levels, positions and expanded state come from ARIA. A slow (≥ 300ms) user-triggered load is announced once ("Loading…"), a failure is announced; success is silent. After Retry focus stays on the status row while loading and moves to the first child when children arrive (if the retry fails again it stays on the Retry row).
- **Empty tree.** An empty tree is not useful and not valid ARIA (a `tree` needs items): until roots load render a `Skeleton`, `EmptyState` or `ErrorState` instead of `<TreeView roots={[]}>`. A node whose loaded children are `[]` renders no group.
- **Highlighted path.** Pass `highlightedIds` the selected unit's ancestor ids plus its own id to paint the reporting line: list rows get an accent inline-start edge; chart boxes, and the connectors between a highlighted parent and its highlighted children, turn accent. TreeView cannot derive ancestors itself (`childrenOf` is only called for expanded nodes), so build the set from your data's parent map. Ids not rendered are ignored.

  ```tsx
  <TreeView
    view="chart"
    selectedId={selected}
    onSelect={setSelected}
    highlightedIds={pathTo(selected)} // selected id + its ancestor ids, from your parent map
    {...rest}
  />
  ```

- **Hover.** `onHoverChange(id | null)` fires when the pointer enters or leaves a node's whole row (list) or box (chart); `null` on leave. Status rows (loading / error / overflow) don't fire; pointer only, with no effect on focus, selection or ARIA. Pair it with `highlightedIds` to paint the hovered node's chain. If the hovered node unmounts (collapsed or removed) no `null` is emitted, so clear your hover state when you collapse or remove nodes.

  ```tsx
  const [hovered, setHovered] = useState<string | null>(null);

  <TreeView
    onHoverChange={setHovered}
    highlightedIds={pathTo(hovered)} // hovered id + its ancestor ids, from your parent map
    onExpandedChange={(id, open) => {
      toggle(id, open);
      setHovered(null); // the hovered node may have just unmounted
    }}
    {...rest}
  />;
  ```

- **Sizing.** `list` grows with its content — put it in a scrolling parent for long trees. `chart` fills its parent's width and scrolls horizontally inside itself when the chart is wider; it opens centred on the selected (or first) item (when the view is chosen or the first items appear), and the focused box scrolls into view.

## Moving nodes (`onMove`)

Opt in with `onMove` (list view only). TreeView stays controlled: it never reorders itself, it reports the move and you update `roots` / `childrenOf`. A no-op never fires.

```tsx
// One state: tree.pages (id -> { id, label, parentId, hasChildren }) and tree.kids (parent id or 'root' ->
// LOADED child ids; absent = not loaded, so childrenOf returns undefined and you fetch it).
const kidsOf = (id: string) => tree.kids[id]?.map((k) => tree.pages[k]);

// Cycle check against YOUR data (parentId from the server), so unloaded branches count too.
const isAncestorOrSelf = (id: string, targetParentId: string | null) => {
  for (let p = targetParentId; p !== null; p = tree.pages[p].parentId) if (p === id) return true;
  return false; // null = root level: never a cycle
};

function applyMove(t: Tree, { id, parentId, index }: TreeViewMove): Tree {
  const from = t.pages[id].parentId ?? 'root';
  const to = parentId ?? 'root';
  const kids = { ...t.kids, [from]: t.kids[from]?.filter((k) => k !== id) };
  // Splice only into a LOADED list. An unloaded one stays absent (refetched after the API call): creating it
  // here would make the parent look loaded and its other children would never be fetched.
  const list = kids[to];
  if (list) {
    const at = index ?? list.length;
    kids[to] = [...list.slice(0, at), id, ...list.slice(at)];
  }
  const pages = { ...t.pages, [id]: { ...t.pages[id], parentId } };
  // TreeView calls onExpandedChange(parent, true) next: a collapsed or leaf parent must now be expandable.
  if (parentId !== null) pages[parentId] = { ...pages[parentId], hasChildren: true };
  // Only when you hold the old parent's FULL child list (not a paginated slice), or let the refetch decide.
  if (from !== 'root' && kids[from]?.length === 0)
    pages[from] = { ...pages[from], hasChildren: false };
  return { pages, kids };
}

<TreeView
  aria-label="Wiki"
  roots={kidsOf('root') ?? []}
  childrenOf={kidsOf}
  expandedIds={expanded}
  onExpandedChange={onExpandedChange}
  canDrop={(id, targetParentId) => canEdit(id) && !isAncestorOrSelf(id, targetParentId)}
  onMove={(move) => {
    const previous = tree;
    setTree(applyMove(tree, move)); // optimistic
    const loaded = !!tree.kids[move.parentId ?? 'root'];
    api
      .movePage(move.id, {
        parent_id: move.parentId,
        ...(move.index === null ? {} : { position: move.index }), // null = append: omit position
      })
      // refetchChildren(null) = the root list
      .then(() => (!loaded || move.index === null) && refetchChildren(move.parentId))
      .catch(() => setTree(previous)); // rollback / undo is yours
  }}
/>;
```

`TreeViewMove` is `{ id, parentId: string | null, index: number | null }`. `parentId` `null` is the root level. `index` counts the new parent's **loaded** children, taken **after** the node is removed from its old place (moving the 1st of 3 siblings to the end gives `2`). `index` `null` means append at the end, because the true end is unknown (the target is collapsed, loading, failed or has an overflow row): omit `position` in your API call. After a move into a collapsed node **or a leaf**, `onExpandedChange(parent, true)` fires after `onMove`, so set `hasChildren: true` on the new parent or it cannot show the moved node.

TreeView refuses moves onto itself, onto its rendered descendants and onto loading / error / overflow rows. Everything else (cycles through branches that are not loaded, permissions) is yours via `canDrop(id, targetParentId)`.

Keyboard shortcuts (the tree's `aria-description` is not announced by every screen reader, notably VoiceOver, so list them in your UI too). Refusals and list boundaries are announced.

| Keys                   | Action                                                  |
| ---------------------- | ------------------------------------------------------- |
| Ctrl/⌘ + Shift + ↑ / ↓ | Reorder among siblings                                  |
| Ctrl/⌘ + Shift + →     | Move into the previous sibling (as its last child)      |
| Ctrl/⌘ + Shift + ←     | Move out to the grandparent, right after the old parent |

Pointer and touch: drag a row (mouse / pen after 4 px; touch after a 250 ms long press). A line before / after a row marks a sibling drop (top / bottom quarter), highlighting the row marks "inside" (middle). Hovering a collapsed node for ~700 ms expands it, even if `canDrop` refuses dropping into it. About one row below the last row drops at the end of the root level. Escape cancels.

## Row actions (`rowActions`)

`rowActions(node)` returns the row's `TreeViewRowAction[]` (`[]` = none), in both views. Every action is listed in the row menu; `inline: true` actions also render as icon buttons at the row's inline end, shown on hover and on keyboard focus.

```tsx
<TreeView
  aria-label="Wiki"
  /* … */
  rowActions={(node) => [
    {
      id: 'new',
      label: `New page in ${node.label}`, // name the row: it is the menu text and the tooltip
      icon: <Plus />,
      inline: true,
      onSelect: () => createPage(node.id),
    },
    { id: 'move', label: 'Move…', onSelect: () => openMoveDialog(node.id) },
    { id: 'archive', label: 'Archive', tone: 'danger', onSelect: () => archive(node.id) },
  ]}
/>
```

`TreeViewRowAction` is `{ id, label, icon?, onSelect, inline?, tone?: 'danger', disabled? }`. `icon` is required with `inline`.

- **Opening the menu:** the row's "⋯" button, a right-click on the row (opens at the pointer; rows without actions keep the browser menu), or **Shift+F10 / the ContextMenu key** on the focused row. Macs have neither key: keyboard users there reach actions through the right-click menu (VoiceOver: VO+Shift+M on the row, which TreeView opens like Shift+F10, at the row with the first item focused), so offer the same actions elsewhere too (e.g. the selected item's detail pane). The tree stays a single Tab stop. Escape or choosing an item returns focus to the row; Tab closes the menu and leaves the tree.
- **Screen readers:** rows with actions get an `aria-description` naming Shift+F10. The inline and "⋯" buttons are pointer conveniences, hidden from assistive tech and never Tab stops; the menu holds every action. Not every screen reader announces `aria-description` (notably VoiceOver), so mention the shortcut in your UI too. The menu is portaled, but React still bubbles its focus and key events to the tree's `onFocus` / `onBlur` / `onKeyDown`: check `event.currentTarget.contains(event.target)` in those handlers if that matters to you.
- **Pointer:** a button press runs the action (or opens the menu) and never selects, toggles, focuses or drags the row. On touch (`pointer: coarse`) "⋯" is always visible; ＋ and every action are in the menu. Buttons keep a 44px hit area. On Android, a long press on a row that isn't movable opens the menu at the finger, like a right-click; iOS Safari fires no `contextmenu` on a long press, so there "⋯" is the way in. On a movable row (`onMove`) a long press is a drag, never the menu.

#### When NOT to use

- ❌ App navigation → `Rail` (with `Rail.Group`).
- ❌ A flat or two-level list → `Card.List`, `Table`, `Accordion`.
- ❌ Multi-select / checkbox trees — not supported.
- ❌ Moving nodes in the `chart` view (`onMove` is ignored there), moving several nodes at once, or moving between two trees. Undo is the app's job.

#### Anti-patterns

- ❌ Buttons, links or menus inside `content` — use `rowActions`.
- ❌ Building your own per-row "⋯" or `DropdownMenu` around `content`: it is unreachable by keyboard and its clicks select the row.
- ❌ Labels that don't name the row ("New page" × 40 rows): write "New page in Sales".
- ❌ Returning `undefined` forever on a failed fetch — return `{ error: true }`.
- ❌ Selecting on focus (opening a drawer on every arrow key).
- ❌ Using `highlightedIds` as selection — it is visual only and sets no ARIA; keep `selectedId` for the selected node.
- ❌ Wrapping the chart view in a fixed-width scroller — it scrolls itself.
