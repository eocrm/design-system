import {
  forwardRef,
  useCallback,
  useId,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type FocusEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react';
import clsx from 'clsx';
import { DndContext, DragOverlay } from '@dnd-kit/core';
import { ChevronDown, ChevronRight, Ellipsis, Minus } from 'lucide-react';
import { Button } from '../Button';
import { CircularProgress } from '../CircularProgress';
import { DropdownMenu } from '../DropdownMenu';
import { DropdownMenuInternalContext } from '../DropdownMenu/context';
import { LiveRegion } from '../LiveRegion';
import { VisuallyHidden } from '../VisuallyHidden';
import { chain, mergeRefs } from '../_internal/refs';
import { useTranslation } from '../../i18n/useTranslation';
import {
  buildTree,
  flatten,
  keyAction,
  nodeKey,
  typeaheadMatch,
  type TreeAction,
  type TreeItem,
  type TreeViewChildren,
  type TreeViewNode,
  type TreeViewOverflow,
  type TreeViewView,
} from './treeModel';
import { keyboardMove, type MoveDirection, type TreeViewMove } from './treeMove';
import { DragRow, useTreeDrag } from './useTreeDrag';
import styles from './TreeView.module.scss';

/** One action of a row's `rowActions`: listed in the row menu, and optionally also an inline icon button. */
export interface TreeViewRowAction {
  /** Stable key within the row. */
  id: string;
  /** Menu item text; also the inline button's tooltip. Name the row in it ("New page in Sales"). */
  label: string;
  /** Icon: the inline button's face (required with `inline`) and the menu item's leading icon. */
  icon?: ReactNode;
  /** Runs the action. Never selects, toggles or focuses the row. */
  onSelect: () => void;
  /** Also show as an icon-only button in the row (on hover / focus). Default `false`: menu only. */
  inline?: boolean;
  /** `'danger'` for destructive actions (Archive, Delete): red menu item. */
  tone?: 'danger';
  /** Shown but not runnable. */
  disabled?: boolean;
}

export interface TreeViewProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onSelect' | 'children'
> {
  /** Accessible name of the tree, e.g. "Organization structure". Required. */
  'aria-label': string;
  /**
   * Presentation. Default `'list'`.
   * - `'list'` — file-explorer rows indented per level with a chevron; ↑/↓ walk rows, →/← expand/collapse.
   * - `'chart'` — classic top-down org chart of boxes with connector lines; scrolls horizontally inside itself
   *   when wider than its container. Spatial keys: ↓ expands or enters, ↑ collapses or goes to the parent, ←/→ between siblings.
   */
  view?: TreeViewView;
  /** Top-level nodes. */
  roots: TreeViewNode[];
  /** Children of an expanded node: the array once loaded, `undefined` while loading, `{ error: true }` on failure. Called only for expanded nodes. */
  childrenOf: (id: string) => TreeViewChildren;
  /** Ids of expanded nodes (controlled). Fetch a node's children when it appears here. */
  expandedIds: ReadonlySet<string>;
  /** Called when the user expands or collapses a node. */
  onExpandedChange: (id: string, expanded: boolean) => void;
  /** Selected node id (controlled). Ignored when `onSelect` is absent. */
  selectedId?: string | null;
  /** Called on click / Enter / Space on a node. Omit for a tree without selection (no `aria-selected`). Selection never follows focus. */
  onSelect?: (id: string) => void;
  /** Makes a failed level's "Couldn't load. Retry" row actionable; called with the parent id. Without it the row is inert text. */
  onRetry?: (id: string) => void;
  /** "N more not shown" row at the end of a level (`parentId` `null` = root level), or `null` for none. Pass `onLoadMore` to make it actionable. */
  overflowOf?: (parentId: string | null) => TreeViewOverflow | null;
  /**
   * Ids to paint as a path, e.g. the selected node's ancestor ids plus its own id (TreeView cannot derive
   * ancestors: `childrenOf` is only called for expanded nodes). Visual only — no ARIA, no effect on
   * selection or focus. Ids not rendered are ignored. List view: accent edge on the rows; chart view: accent
   * boxes and the connector lines between highlighted parents and children.
   */
  highlightedIds?: ReadonlySet<string>;
  /** Pointer entered/left a node's row (list) or box (chart); `null` on leave. Pointer only — no ARIA, focus or selection effect. Pair with `highlightedIds` to paint a hover chain. */
  onHoverChange?: (id: string | null) => void;
  /**
   * Opt in to moving nodes (list view only). Fires after a pointer / touch drop (drag a row: top quarter of a row
   * drops before it, bottom quarter after it, the middle inside it; touch drags after a long press) or a keyboard
   * move (Ctrl/Cmd+Shift+↑/↓ reorder, → into the previous sibling, ← out to the grandparent). TreeView stays
   * controlled: update `roots` / `childrenOf`.
   * A no-op never fires. `index` counts the new parent's loaded children after the node left its old place;
   * `null` = append (omit the position in your API call). After a move into a collapsed node or a leaf,
   * `onExpandedChange(parent, true)` follows: set `hasChildren: true` on the new parent.
   */
  onMove?: (move: TreeViewMove) => void;
  /** App veto for a candidate new parent (`null` = root level), checked for every move. Default: allow. */
  canDrop?: (id: string, targetParentId: string | null) => boolean;
  /**
   * Per-row actions (both views), called per rendered node; `[]` = none. Every action is in the row menu, opened
   * by the row's "⋯" button, a right-click on the row, or Shift+F10 / the ContextMenu key on the focused row
   * (the tree stays one Tab stop). `inline` actions also show as icon buttons on hover / focus. The buttons are
   * pointer-only conveniences, hidden from assistive tech; the menu holds them all. A button press never
   * selects, toggles or drags the row.
   */
  rowActions?: (node: TreeViewNode) => TreeViewRowAction[];
}

const MOVE_KEYS: Record<string, MoveDirection> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'indent',
  ArrowLeft: 'outdent',
};
const BOUNDARY = {
  up: 'treeView.moveBoundaryUp',
  down: 'treeView.moveBoundaryDown',
  indent: 'treeView.moveBoundaryIn',
  outdent: 'treeView.moveBoundaryOut',
} as const;

type RowMenu = { key: string; point?: { x: number; y: number }; keyboard?: boolean } | null;

/** A row's inline action buttons and its "⋯" menu (rowActions). */
function RowActions({
  itemKey,
  label,
  acts,
  menu,
  setMenu,
  itemEls,
  onClose,
}: {
  itemKey: string;
  label: string;
  acts: TreeViewRowAction[];
  menu: RowMenu;
  setMenu: Dispatch<SetStateAction<RowMenu>>;
  itemEls: RefObject<Map<string, HTMLDivElement>>;
  /** The menu closed (Escape, an item, an outside click); not called when the row unmounts. */
  onClose: () => void;
}) {
  const t = useTranslation();
  const menuOpen = menu?.key === itemKey;
  const keyboard = menuOpen && !!menu.keyboard;
  // On close, focus goes straight back to the row (its treeitem), never to the hidden "⋯".
  const returnFocusRef = useMemo(
    () => ({
      get current() {
        return itemEls.current.get(itemKey) ?? null;
      },
    }),
    [itemEls, itemKey],
  );
  // Shift+F10 is a keyboard open: focus the first item, as a Trigger keyboard open does.
  const internal = useMemo(
    () => ({ openIntent: keyboard ? ('first' as const) : undefined, returnFocusRef }),
    [keyboard, returnFocusRef],
  );
  // The row unmounted (its parent collapsed, or it was removed): forget its menu, so re-expanding the
  // parent doesn't reopen it.
  useEffect(() => () => setMenu((m) => (m?.key === itemKey ? null : m)), [itemKey, setMenu]);
  return (
    <span
      className={styles.actions}
      aria-hidden="true"
      onPointerDown={(e) => e.stopPropagation()}
      // dnd-kit's TouchSensor starts on touchstart: a long press here (or on the open menu) is not a drag.
      onTouchStart={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        // A right-click inside our open menu (or on its buttons) does nothing: no re-anchor,
        // and no native browser menu stacked over ours.
        e.stopPropagation();
        e.preventDefault();
      }}
      // Own buttons only: the portaled menu's events bubble here through React too.
      onMouseDown={(e) => {
        if (e.currentTarget.contains(e.target as Node)) e.preventDefault();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {acts
        .filter((a) => a.inline)
        .map((a) => (
          <Button
            key={a.id}
            size="xs"
            variant="ghost"
            iconOnly
            tabIndex={-1}
            aria-label={a.label}
            title={a.label}
            disabled={a.disabled}
            onClick={a.onSelect}
          >
            {a.icon}
          </Button>
        ))}
      <DropdownMenuInternalContext.Provider value={internal}>
        <DropdownMenu
          open={menuOpen}
          onOpenChange={(open) => {
            setMenu((m) => (open ? { key: itemKey } : m?.key === itemKey ? null : m));
            if (!open) onClose();
          }}
          anchorPoint={menuOpen ? menu.point : null}
        >
          <DropdownMenu.Trigger>
            <Button
              size="xs"
              variant="ghost"
              iconOnly
              tabIndex={-1}
              aria-label={t('treeView.moreActions', { label })}
              title={t('treeView.moreActions', { label })}
              data-row-more=""
            >
              <Ellipsis />
            </Button>
          </DropdownMenu.Trigger>
          {/* A right-click menu opens from the pointer; "⋯" / Shift+F10 align it to the row end. */}
          <DropdownMenu.Content align={menuOpen && menu.point ? 'start' : 'end'}>
            {acts.map((a) => (
              <DropdownMenu.Item
                key={a.id}
                icon={a.icon}
                tone={a.tone}
                disabled={a.disabled}
                onSelect={a.onSelect}
              >
                {a.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu>
      </DropdownMenuInternalContext.Provider>
    </span>
  );
}

const has = (flat: TreeItem[], key: string | null) =>
  key !== null && flat.some((i) => i.key === key);

const parentKey = (item: TreeItem) => (item.parentId === null ? null : nodeKey(item.parentId));

/** Visible node children of a level (`null` = roots), in order. */
const levelNodes = (flat: TreeItem[], parentId: string | null) =>
  flat.filter((i) => i.kind === 'node' && i.parentId === parentId);

/** Chart: write each highlighted path's accent segment (parent centre → farthest highlighted child centre). */
function measurePaths(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-highlighted-path]').forEach((group) => {
    const left = group.getBoundingClientRect().left;
    const centre = (row: Element | null | undefined) => {
      const r = row?.getBoundingClientRect();
      return r ? r.left + r.width / 2 - left : 0;
    };
    const xs = [
      centre(group.parentElement?.firstElementChild),
      ...Array.from(group.children, (child) =>
        child.hasAttribute('data-highlighted') ? centre(child.firstElementChild) : null,
      ).filter((x) => x !== null),
    ];
    const start = Math.min(...xs);
    group.style.setProperty('--tree-view-path-start', `${start}px`);
    group.style.setProperty('--tree-view-path-width', `${Math.max(...xs) - start}px`);
  });
}

/**
 * Lazily loaded hierarchical tree (WAI-ARIA tree) in a file-explorer list or a top-down org-chart view.
 * @see docs/components/TreeView.md
 */
export const TreeView = forwardRef<HTMLDivElement, TreeViewProps>(function TreeView(
  {
    view = 'list',
    roots,
    childrenOf,
    expandedIds,
    onExpandedChange,
    selectedId = null,
    onSelect,
    onRetry,
    overflowOf,
    highlightedIds,
    onHoverChange,
    onMove,
    canDrop,
    rowActions,
    className,
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const t = useTranslation();
  const hintId = useId();
  const items = buildTree({ roots, childrenOf, expandedIds, overflowOf });
  const flat = flatten(items);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const itemEls = useRef(new Map<string, HTMLDivElement>());
  const typeahead = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: '',
    timer: null,
  });
  const rootEl = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const parents = useRef(new Map<string, string | null>());
  // The load the user last started. `count` (retry / load-more): node children of the level when it fired;
  // the node at that index gets focus once it arrives.
  const watch = useRef<{
    parentId: string | null;
    kind: 'expand' | 'retry' | 'more';
    count?: number;
    seenPending?: boolean;
  } | null>(null);
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState('');
  // Bumped per move attempt so an identical message (same refusal twice) is announced again.
  const [announceKey, setAnnounceKey] = useState(0);
  // The node a keyboard move is carrying: re-focused once the app renders it in its new place.
  const pendingFocus = useRef<string | null>(null);
  // The open row menu: its item key, the pointer point for a right-click, and whether the keyboard opened it.
  const [menu, setMenu] = useState<RowMenu>(null);
  // A finger is down on a row: Android fires contextmenu on the long press that also starts a touch drag.
  const touching = useRef(false);
  // The last right-button press (or Mac Ctrl+click) on a row. A contextmenu with no pointerType (Safari) and
  // no recent press is keyboard-initiated (VoiceOver's VO+Shift+M, which Safari sends at the row's centre).
  const rightPress = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    const ta = typeahead.current;
    return () => {
      if (ta.timer) clearTimeout(ta.timer);
      if (announceTimer.current) clearTimeout(announceTimer.current);
      // Null them so a reconnect (StrictMode, Activity) can start fresh timers.
      ta.timer = null;
      ta.buffer = '';
      announceTimer.current = null;
    };
  }, []);

  const selectedKey = onSelect && selectedId !== null ? nodeKey(selectedId) : null;
  const tabStop = has(flat, focusedKey)
    ? focusedKey
    : has(flat, selectedKey)
      ? selectedKey
      : (flat[0]?.key ?? null);

  const chart = view === 'chart';
  // Open the chart centred on the tab-stop box, scrolling only the tree's own container (never the page).
  // Keyed on view and on the tree gaining its first items (late roots); re-running on every render would
  // fight the user's scrolling.
  const hasItems = flat.length > 0;
  useLayoutEffect(() => {
    const box = tabStop ? itemEls.current.get(tabStop) : undefined;
    const root = rootEl.current;
    if (!chart || !box || !root) return;
    const b = box.getBoundingClientRect();
    const c = root.getBoundingClientRect();
    root.scrollLeft += b.left + b.width / 2 - (c.left + c.width / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, hasItems]);
  // Chart: the horizontal accent segment of a highlighted path runs from the parent box centre to the
  // farthest highlighted child centre; CSS can't know those offsets, so measure them (physical px, RTL-safe).
  // One observer per chart view; re-measure on render only when the rendered items or highlights change
  // (`flat` and a consumer's inline Set are new every render, e.g. on each arrow-key focus move).
  useLayoutEffect(() => {
    const root = rootEl.current;
    if (!chart || !root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measurePaths(root));
    observer.observe(root);
    // The chart's top level is max-content wide: it resizes when boxes do without a re-render (late fonts).
    if (root.firstElementChild) observer.observe(root.firstElementChild);
    // Limit: only the root and top level are observed. A deeper box resizing without changing the top
    // level's width or pathKey leaves its segment stale until the next path change.
    return () => observer.disconnect();
  }, [chart]);
  const pathKey = chart
    ? flat
        .map((i) => (i.kind === 'node' && highlightedIds?.has(i.node.id) ? `*${i.key}` : i.key))
        .join('\n')
    : '';
  useLayoutEffect(() => {
    if (chart && rootEl.current) measurePaths(rootEl.current);
  }, [chart, pathKey]);

  const focusKey = useCallback(
    (key: string) => {
      setFocusedKey(key);
      const el = itemEls.current.get(key);
      if (!el) return;
      if (!chart) return el.focus();
      // The chart scrolls inside itself: bring the box into view without the browser's own jump.
      el.focus({ preventScroll: true });
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    },
    [chart],
  );

  // Focus is in the tree, or was until the focused row unmounted (activeElement falls back to body).
  const inTree = useCallback(
    () =>
      !!rootEl.current?.contains(document.activeElement) ||
      (document.activeElement === document.body && hadFocus.current),
    [],
  );

  /** The user started a load: track it by item keys (never array identity) for focus and announcements. */
  const startWatch = (
    parentId: string | null,
    kind: 'expand' | 'retry' | 'more',
    count?: number,
  ) => {
    if (announceTimer.current) clearTimeout(announceTimer.current);
    announceTimer.current = null;
    watch.current = { parentId, kind, count };
    setMessage('');
  };

  const expand = (id: string) => {
    startWatch(id, 'expand');
    onExpandedChange(id, true);
  };

  const activate = (item: TreeItem) => {
    if (item.kind === 'node') onSelect?.(item.node.id);
    else if (item.kind === 'error' && onRetry) {
      startWatch(item.parentId, 'retry', 0);
      onRetry(item.parentId);
    } else if (item.kind === 'overflow' && item.overflow.onLoadMore && !item.overflow.loading) {
      startWatch(item.parentId, 'more', levelNodes(flat, item.parentId).length);
      item.overflow.onLoadMore();
    }
  };

  useLayoutEffect(() => {
    const w = watch.current;
    // 1. Retry / load-more: focus the first newly arrived node.
    let moved = false;
    if (w?.count !== undefined) {
      const nodes = levelNodes(flat, w.parentId);
      if (nodes.length > w.count) {
        const key = nodes[w.count].key;
        w.count = undefined;
        if (inTree()) {
          focusKey(key);
          moved = true;
        }
      }
    }
    // 2. Focus repair: the focused row vanished → a status row now in its level (error ↔ loading, overflow
    //    still there), else the nearest visible ancestor, else the first item.
    if (!moved && focusedKey !== null && !has(flat, focusedKey)) {
      if (inTree()) {
        const parent = parents.current.get(focusedKey) ?? null;
        const status = flat.find((i) => i.kind !== 'node' && parentKey(i) === parent);
        let key = parent;
        while (key !== null && !has(flat, key)) key = parents.current.get(key) ?? null;
        const target = status?.key ?? key ?? flat[0]?.key;
        if (target) focusKey(target);
        else setFocusedKey(null);
      } else setFocusedKey(null);
    }
    parents.current = new Map(flat.map((i) => [i.key, parentKey(i)]));
    // 3. Announcements: "Loading…" once the load is pending 300ms, "Couldn't load" on failure, success silent.
    if (!w) return;
    const pending =
      w.kind === 'more'
        ? flat.some((i) => i.kind === 'overflow' && i.parentId === w.parentId && i.overflow.loading)
        : has(flat, `loading:${w.parentId}`);
    if (pending) {
      w.seenPending = true;
      announceTimer.current ??= setTimeout(() => setMessage(t('treeView.loading')), 300);
      return;
    }
    const failed = has(flat, `error:${w.parentId}`);
    // The consumer may start loading a render or a tick later (react-query): the row the user activated is
    // still there and nothing is pending yet — keep waiting rather than reading it as the outcome.
    const notStarted =
      !w.seenPending &&
      (w.kind === 'retry'
        ? failed
        : w.kind === 'more' &&
          flat.some((i) => i.kind === 'overflow' && i.parentId === w.parentId));
    if (notStarted) return;
    if (failed) setMessage(t('treeView.loadError'));
    watch.current = null;
    if (announceTimer.current) clearTimeout(announceTimer.current);
    announceTimer.current = null;
  }, [flat, focusedKey, focusKey, inTree, t]);

  useLayoutEffect(() => {
    const key = pendingFocus.current;
    const el = key ? itemEls.current.get(key) : undefined;
    if (el && document.activeElement !== el && inTree()) {
      focusKey(key!);
      // Re-focused in its new place: done, so a later data refresh can't pull focus back to it.
      pendingFocus.current = null;
    }
  }, [flat, focusKey, inTree]);

  const noteRightPress = (e: MouseEvent<HTMLDivElement>, key: string) => {
    if (e.button === 2 || (e.button === 0 && e.ctrlKey))
      rightPress.current = { key, at: Date.now() };
  };

  // A row menu closed. Escape / an item return focus to the row; an outside click leaves it wherever the click
  // put it (often body), and no blur reaches the tree root from the unmounted menu: let go of tree focus then,
  // or a later refresh would pull focus back. (A row unmounting with its menu open doesn't come here.)
  const menuClosed = () =>
    queueMicrotask(() => {
      if (!rootEl.current?.contains(document.activeElement)) hadFocus.current = false;
    });

  const announce = (text: string) => {
    setAnnounceKey((k) => k + 1);
    setMessage(text);
  };

  /** Announce, keep focus on the node, fire `onMove`: shared by keyboard moves and pointer drops. */
  const commitMove = (item: TreeItem & { kind: 'node' }, move: TreeViewMove) => {
    const parent = flat.find((i) => i.kind === 'node' && i.node.id === move.parentId);
    const name = item.node.label;
    const total =
      (parent?.kind === 'node' ? parent.children : flat.filter((i) => i.parentId === null)).filter(
        (i) => i.kind === 'node',
      ).length + (move.parentId === item.parentId ? 0 : 1);
    const at = move.index === null ? null : { position: move.index + 1, total };
    if (parent?.kind === 'node') {
      const p = parent.node.label;
      announce(
        at
          ? t('treeView.movedInto', { name, parent: p, ...at })
          : t('treeView.movedIntoNoPosition', { name, parent: p }),
      );
    } else {
      announce(
        at
          ? t('treeView.movedToRoot', { name, ...at })
          : t('treeView.movedToRootNoPosition', { name }),
      );
    }
    pendingFocus.current = item.key;
    setFocusedKey(item.key);
    onMove!(move);
  };

  const moveNode = (item: TreeItem & { kind: 'node' }, dir: MoveDirection) => {
    const r = keyboardMove(flat, item.node.id, dir, canDrop);
    if ('refusal' in r) {
      announce(t(r.refusal === 'boundary' ? BOUNDARY[dir] : 'treeView.moveRefused'));
      return;
    }
    commitMove(item, r.move);
    if (r.expand) onExpandedChange(r.expand, true);
  };

  const dnd = !!onMove && !chart;
  const drag = useTreeDrag({
    flat,
    rootEl,
    itemEls,
    canDrop,
    onExpandedChange,
    announce,
    // Like the keyboard indent: a drop into a collapsed node (or leaf) expands it after onMove, so the moved
    // node stays visible and keeps focus.
    onDrop: (item, move) => {
      commitMove(item, move);
      const parent = flat.find((i) => i.kind === 'node' && i.node.id === move.parentId);
      if (parent?.kind === 'node' && !parent.expanded) onExpandedChange(parent.node.id, true);
    },
  });

  const run = (action: TreeAction) => {
    if (action.type === 'focus') focusKey(action.key);
    else if (action.type === 'expand') expand(action.id);
    else if (action.type === 'collapse') onExpandedChange(action.id, false);
    else {
      const target = flat.find((i) => i.key === action.key);
      if (target) activate(target);
    }
  };

  const onItemKeyDown = (event: KeyboardEvent<HTMLDivElement>, item: TreeItem) => {
    if (event.target !== event.currentTarget) return;
    const ta = typeahead.current;
    // Space continues a running typeahead ("Team B"); on its own it selects.
    if (
      event.key.length === 1 &&
      (event.key !== ' ' || ta.timer) &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      if (ta.timer) clearTimeout(ta.timer);
      ta.buffer += event.key;
      ta.timer = setTimeout(() => {
        ta.buffer = '';
        ta.timer = null;
      }, 500);
      const match = typeaheadMatch(flat, item.key, ta.buffer);
      if (match) focusKey(match);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (
      onMove &&
      !chart &&
      item.kind === 'node' &&
      (event.ctrlKey || event.metaKey) &&
      event.shiftKey &&
      !event.altKey &&
      MOVE_KEYS[event.key]
    ) {
      event.preventDefault();
      event.stopPropagation();
      // A pointer drag owns the move until it ends.
      if (!drag.dragging) moveNode(item, MOVE_KEYS[event.key]);
      return;
    }
    if (
      item.kind === 'node' &&
      ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') &&
      rowActions?.(item.node).length
    ) {
      event.preventDefault();
      event.stopPropagation();
      setMenu({ key: item.key, keyboard: true });
      return;
    }
    const action = keyAction(flat, item.key, event.key, view);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    run(action);
  };

  const onItemClick = (event: MouseEvent<HTMLDivElement>, item: TreeItem) => {
    event.stopPropagation();
    focusKey(item.key);
    activate(item);
  };

  const onToggleClick = (event: MouseEvent<HTMLSpanElement>, item: TreeItem & { kind: 'node' }) => {
    event.stopPropagation();
    focusKey(item.key);
    if (item.expanded) onExpandedChange(item.node.id, false);
    else expand(item.node.id);
  };

  // Click lives on the row, not the treeitem: in chart view the item also wraps its subtree and connector space.
  const rowClick = (item: TreeItem) => ({
    onClick: (e: MouseEvent<HTMLDivElement>) => onItemClick(e, item),
  });

  const common = (item: TreeItem) => ({
    ref: (el: HTMLDivElement | null) => {
      if (el) itemEls.current.set(item.key, el);
      else itemEls.current.delete(item.key);
    },
    role: 'treeitem',
    'aria-level': item.level,
    tabIndex: tabStop === item.key ? 0 : -1,
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => onItemKeyDown(e, item),
    // Chart items wrap their subtree: a press on that space must not natively focus the ancestor item.
    onMouseDown: (e: MouseEvent<HTMLDivElement>) => {
      if (e.button === 0 && !(e.target as Element).closest('[data-row]')) e.preventDefault();
    },
    onFocus: (e: FocusEvent<HTMLDivElement>) => {
      if (e.target !== e.currentTarget) return;
      if (pendingFocus.current !== item.key) pendingFocus.current = null;
      setFocusedKey(item.key);
    },
    style: { '--tree-view-level': item.level - 1 } as CSSProperties,
  });

  const renderItem = (item: TreeItem): ReactNode => {
    if (item.kind === 'node') {
      const { node } = item;
      const highlighted = !!highlightedIds?.has(node.id);
      const ind = drag.target?.indicator.key === item.key ? drag.target.indicator : null;
      const acts = rowActions?.(node) ?? [];
      const menuOpen = menu?.key === item.key;
      const rowProps = {
        className: styles.row,
        'data-row': '',
        'data-actions': acts.length ? '' : undefined,
        'data-menu-open': menuOpen ? '' : undefined,
        ...rowClick(item),
        onTouchStartCapture: dnd
          ? () => {
              touching.current = true;
              const end = () => {
                touching.current = false;
                window.removeEventListener('touchend', end, true);
                window.removeEventListener('touchcancel', end, true);
              };
              window.addEventListener('touchend', end, true);
              window.addEventListener('touchcancel', end, true);
            }
          : undefined,
        onPointerDownCapture: (e: PointerEvent<HTMLDivElement>) => noteRightPress(e, item.key),
        onMouseDownCapture: (e: MouseEvent<HTMLDivElement>) => noteRightPress(e, item.key),
        onContextMenu: acts.length
          ? (e: MouseEvent<HTMLDivElement>) => {
              e.preventDefault();
              // A long press on a movable row is a drag (pending or active), not a menu request.
              if (dnd && (touching.current || drag.dragging)) return;
              focusKey(item.key);
              // Pointer or keyboard? A touch / pen contextmenu (a long press on a row that isn't movable)
              // opens at the point. 'mouse', '' or no pointerType can't be trusted: Safari 18.2+ sends a
              // PointerEvent (WebKit bug 218665) whose pointerType is 'mouse' even for non-mouse input
              // (WebKit bug 282988), and older Safari a MouseEvent. Those are a pointer open only after a right
              // press (or Mac Ctrl+click) on this row in the last 3 s (Windows fires contextmenu on mouseup);
              // a real right-click always records one first. Otherwise it is keyboard-initiated (Shift+F10
              // elsewhere, VoiceOver's VO+Shift+M; macOS has no Shift+F10): open it like Shift+F10, at the row,
              // first item focused.
              const type = (e.nativeEvent as globalThis.PointerEvent).pointerType;
              const press = rightPress.current;
              rightPress.current = null; // one press, one menu
              const keyboard =
                type === 'touch' || type === 'pen'
                  ? false
                  : (e.clientX === 0 && e.clientY === 0) ||
                    !(press?.key === item.key && Date.now() - press.at < 3000);
              setMenu({
                key: item.key,
                point: keyboard ? undefined : { x: e.clientX, y: e.clientY },
                keyboard,
              });
            }
          : undefined,
        onPointerEnter: () => onHoverChange?.(node.id),
        onPointerLeave: () => onHoverChange?.(null),
      };
      const rowKids = (
        <>
          <span
            className={styles.toggle}
            aria-hidden="true"
            data-toggle={node.hasChildren ? '' : undefined}
            data-expanded={item.expanded || undefined}
            onClick={node.hasChildren ? (e) => onToggleClick(e, item) : undefined}
          >
            {node.hasChildren &&
              (chart ? (
                item.expanded ? (
                  <Minus className={styles.chevron} />
                ) : (
                  <ChevronDown className={styles.chevron} />
                )
              ) : (
                <ChevronRight className={styles.chevron} />
              ))}
          </span>
          <span className={styles.content}>{node.content ?? node.label}</span>
          {acts.length > 0 && (
            <RowActions
              itemKey={item.key}
              label={node.label}
              acts={acts}
              menu={menu}
              setMenu={setMenu}
              itemEls={itemEls}
              onClose={menuClosed}
            />
          )}
        </>
      );
      const path =
        chart &&
        highlighted &&
        item.children.some((c) => c.kind === 'node' && !!highlightedIds?.has(c.node.id));
      return (
        <div
          key={item.key}
          {...common(item)}
          className={styles.item}
          aria-label={node.label}
          aria-description={acts.length ? t('treeView.actionsHint') : undefined}
          aria-setsize={item.setSize}
          aria-posinset={item.posInSet}
          aria-expanded={node.hasChildren ? item.expanded : undefined}
          aria-selected={onSelect ? selectedId === node.id : undefined}
          data-kind="node"
          data-highlighted={highlighted ? '' : undefined}
          data-dragging={drag.activeId === node.id ? '' : undefined}
          // "After" an expanded node lands as its first child: draw that line under the row, not the subtree.
          data-drop={
            ind
              ? ind.zone === 'after' && ind.level > item.level
                ? 'first-child'
                : ind.zone
              : undefined
          }
        >
          {dnd ? (
            <DragRow dragId={node.id} {...rowProps}>
              {rowKids}
            </DragRow>
          ) : (
            <div {...rowProps}>{rowKids}</div>
          )}
          {item.expanded && item.children.length > 0 && (
            <div
              role="group"
              className={clsx(styles.group, chart && styles.level)}
              data-highlighted-path={path ? '' : undefined}
            >
              {item.children.map(renderItem)}
            </div>
          )}
        </div>
      );
    }
    const loading =
      item.kind === 'loading' || (item.kind === 'overflow' && !!item.overflow.loading);
    let name = t('treeView.loading');
    let text: ReactNode = name;
    let actionable = false;
    if (item.kind === 'error') {
      actionable = !!onRetry;
      name = actionable
        ? `${t('treeView.loadError')}. ${t('treeView.retry')}`
        : t('treeView.loadError');
      text = actionable ? (
        <>
          {t('treeView.loadError')}. <span data-action="">{t('treeView.retry')}</span>
        </>
      ) : (
        name
      );
    } else if (item.kind === 'overflow' && !loading) {
      actionable = !!item.overflow.onLoadMore;
      name = text = item.overflow.label;
    }
    return (
      <div
        key={item.key}
        {...common(item)}
        className={styles.item}
        aria-label={name}
        aria-disabled={actionable ? undefined : 'true'}
        data-kind="status"
      >
        <div className={styles.row} data-row="" {...rowClick(item)}>
          <span className={styles.toggle} aria-hidden="true">
            {loading && <CircularProgress size="sm" aria-hidden="true" />}
          </span>
          <span
            className={styles.status}
            data-error={item.kind === 'error' ? '' : undefined}
            data-action={item.kind === 'overflow' && actionable ? '' : undefined}
          >
            {text}
          </span>
        </div>
      </div>
    );
  };

  const tree = (
    // {...rest} first (Pattern B): role, aria-label, data-view and the key handling must win.
    <div
      {...rest}
      ref={mergeRefs(ref, rootEl)}
      role="tree"
      aria-describedby={
        chart
          ? [rest['aria-describedby'], hintId].filter(Boolean).join(' ')
          : rest['aria-describedby']
      }
      aria-description={onMove && !chart ? t('treeView.moveHint') : undefined}
      data-view={view}
      className={clsx(styles.root, className)}
      onFocus={chain(() => {
        hadFocus.current = true;
      }, onFocus)}
      onBlur={chain((e: FocusEvent<HTMLDivElement>) => {
        const to = e.relatedTarget as Element | null;
        if (e.currentTarget.contains(to)) return;
        // Into a row's open menu (portaled, so outside the root): focus is still the tree's. React bubbles
        // the menu's own focus / blur here too; a blur from the menu to outside the tree resets as usual.
        if (menu && to?.closest('[data-dropdown-menu-content]')) return;
        // Some browsers blur a focused row as it unmounts; that is not focus leaving the tree.
        const left = e.target;
        queueMicrotask(() => {
          if (left.isConnected) hadFocus.current = false;
        });
      }, onBlur)}
    >
      {chart ? <div className={styles.level}>{items.map(renderItem)}</div> : items.map(renderItem)}
    </div>
  );

  return (
    <>
      {dnd ? (
        <DndContext {...drag.dndProps}>
          {tree}
          {/* Outside the tree (a tree may own only groups and treeitems); a visual copy of the row's label. */}
          <DragOverlay dropAnimation={null}>
            {drag.activeLabel !== undefined && (
              <div className={styles.dragOverlay} aria-hidden="true">
                {drag.activeLabel}
              </div>
            )}
          </DragOverlay>
        </DndContext>
      ) : (
        tree
      )}
      {/* Outside the tree: a tree may own only groups and treeitems. */}
      {chart && <VisuallyHidden id={hintId}>{t('treeView.chartHint')}</VisuallyHidden>}
      <LiveRegion announceKey={announceKey}>{message}</LiveRegion>
    </>
  );
});
