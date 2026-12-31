import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react';
import { OVERLAY_PORTAL_SELECTOR } from './useInOverlay';

export type OverlayStackMode = 'replace' | 'overlay';

interface Entry {
  id: string;
  mode: OverlayStackMode;
  order: number;
}

interface Floating {
  claims: () => boolean;
  order: number;
  panelRef?: RefObject<Element | null>;
  triggerRef?: RefObject<Element | null>;
}

// Internal list of open overlay entries, sorted by open order: last opened last.
const stack: Entry[] = [];
const listeners = new Set<() => void>();
// Open floating surfaces, by id, with their open order and a check: would it act on an Escape now?
const floating = new Map<string, Floating>();
let lastOrder = 0;
// Escape events already handled (surface closed on them). Order-independent
// complement to the registry: a re-render can re-register a surface's
// document-capture listener AHEAD of its host's (effects re-fire child-
// first), so the surface may close + unregister within the same press —
// the host must still yield to a consumed event. WeakSet: no leaks.
const consumedEscapes = new WeakSet<Event>();
// Escape events a non-floating container inside a host (ToolWindows panel) will
// act on in its bubble handler. Only hosts (Modal/Drawer/Lightbox) consult it;
// element-scoped handlers inside the container still act first.
const heldEscapes = new WeakSet<Event>();

// Open floating surfaces (Select listbox, Popover, DropdownMenu levels,
// date/time popovers, Rail flyout). Hosts' Escape handlers yield while any
// is open so a single press closes the innermost surface, not the host too
// (#274). The registry is global, not host-scoped. A surface that leaves Escape
// alone for now does not count: a Popover or DropdownMenu that a host opened on
// top of, or a non-modal Tour without focus (DS-135).

function notify() {
  for (const fn of listeners) fn();
}

function indexOf(id: string): number {
  return stack.findIndex((e) => e.id === id);
}

function depthOf(id: string): number {
  return indexOf(id);
}

function topEntry(): Entry | null {
  return stack.length === 0 ? null : stack[stack.length - 1]!;
}

/**
 * Module-level singleton tracking open overlay ids in open order: not in the
 * order they register, which for hosts nested and opened in one commit is
 * child-first (DS-136).
 * Each overlay (Modal, Drawer) calls `register` on open and `unregister` on close. Depth is
 * the overlay's index in the open-stack (0 = bottom, length-1 = top).
 * Subscribers are notified after every register/unregister so consumers
 * can re-derive `isTop` / `depth` / `topMode`.
 */
export const overlayStack = {
  /**
   * Register this overlay. If already present, update its mode in place
   * (handles a parent re-render where stackMode prop changed).
   */
  register(id: string, mode: OverlayStackMode, order = ++lastOrder): number {
    const idx = indexOf(id);
    if (idx === -1) {
      const above = stack.findIndex((e) => e.order > order);
      stack.splice(above === -1 ? stack.length : above, 0, { id, mode, order });
    } else {
      stack[idx]!.mode = mode;
    }
    notify();
    return depthOf(id);
  },
  unregister(id: string): void {
    const idx = indexOf(id);
    if (idx >= 0) {
      stack.splice(idx, 1);
      notify();
    }
  },
  isTop(id: string): boolean {
    return topEntry()?.id === id;
  },
  topDepth(): number {
    return stack.length;
  },
  topMode(): OverlayStackMode | null {
    return topEntry()?.mode ?? null;
  },
  depthOf,
  /** The next open order; see `useOpenOrder`. */
  nextOrder(): number {
    return ++lastOrder;
  },
  /** Register an open floating surface (Escape-yield participant, #274).
   *  `claims`: whether it would act on an Escape right now (DS-135). */
  registerFloating(
    id: string,
    claims: () => boolean = () => true,
    order = ++lastOrder,
    panelRef?: Floating['panelRef'],
    triggerRef?: Floating['triggerRef'],
  ): void {
    floating.set(id, { claims, order, panelRef, triggerRef });
  },
  /** No host opened after `order`, so nothing covers a surface that did. */
  isUncovered(order: number): boolean {
    return stack.every((e) => e.order < order);
  },
  /** `node` is in a floating surface opened from within the surface `id`: later,
   *  and by a trigger inside an overlay, if it has one. Only surfaces that registered
   *  their panel are known here (DS-137). */
  isFloatingAbove(id: string, node: Node): boolean {
    const order = (stack.find((e) => e.id === id) ?? floating.get(id))?.order ?? Infinity;
    return [...floating.values()].some(
      (s) =>
        s.order > order &&
        s.panelRef?.current?.contains(node) &&
        (!s.triggerRef || s.triggerRef.current?.closest(OVERLAY_PORTAL_SELECTOR)),
    );
  },
  /** Something opened from within the surface `id` has the focus or is about to:
   *  a host covering it, or a floating surface holding the focus. */
  isFocusAbove(id: string): boolean {
    const active = document.activeElement;
    return this.coveredLevel(id) !== null || (!!active && this.isFloatingAbove(id, active));
  },
  /** How many hosts are under the floating surface `id`, if a later one covers
   *  it; else null. */
  coveredLevel(id: string): number | null {
    const order = floating.get(id)?.order ?? Infinity;
    const under = stack.filter((e) => e.order < order).length;
    return under < stack.length ? under : null;
  },
  unregisterFloating(id: string): void {
    floating.delete(id);
  },
  /** True while an open floating surface claims Escape — hosts yield to it. */
  hasOpenFloating(): boolean {
    return [...floating.values()].some((surface) => surface.claims());
  },
  /** A closing surface or host marks its Escape so the others leave it alone even
   *  when its listener ran first (registration order is not stable). */
  consumeEscape(e: Event): void {
    consumedEscapes.add(e);
  },
  wasEscapeConsumed(e: Event): boolean {
    return consumedEscapes.has(e);
  },
  /** Marks an Escape for a container inside the host that will handle it in its
   *  own (bubble) handler, so hosts yield this press. Set from window capture. */
  holdEscape(e: Event): void {
    heldEscapes.add(e);
  },
  /** Host-only check: a container inside asked to keep this Escape. */
  isEscapeHeld(e: Event): boolean {
    return heldEscapes.has(e);
  },
  /**
   * True iff `id` is the INNERMOST open floating surface — the last one opened
   * that claims Escape (by open order: nested surfaces opened in one commit
   * register child-first, DS-136). On Escape every surface defers unless it's innermost,
   * so one press closes exactly the deepest surface (#280). Order-independent of
   * listener firing: it reads the registry, not the event. Returns false if `id`
   * isn't registered (e.g. already closing).
   *
   * Surfaces that open no other from their panel (the Rail flyout, RTE menus) omit
   * the guard; add it if one ever does, or one Escape will wrongly close both.
   */
  isTopFloating(id: string): boolean {
    const surface = floating.get(id);
    if (!surface?.claims()) return false;
    return [...floating.values()].every((s) => s.order <= surface.order || !s.claims());
  },
  /** Subscribe to register/unregister notifications. Returns unsubscribe. */
  _subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** Test-only escape hatch. */
  _reset(): void {
    stack.length = 0;
    listeners.clear();
    floating.clear();
  },
};

export interface OverlayStackState {
  /** Current depth in the stack, or null if not registered. */
  depth: number | null;
  /** True iff this overlay is the topmost open overlay. */
  isTop: boolean;
  /** Mode of the current top overlay (null if stack is empty). */
  topMode: OverlayStackMode | null;
}

/**
 * A number that grows with every opening. Taken during render, where a parent
 * runs before its children, so what is nested is always later than its
 * container; layout effects run the other way when both open in one commit.
 */
function useOpenOrder(open: boolean): number {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a new number per opening
  return useMemo(() => overlayStack.nextOrder(), [open]);
}

/**
 * Register/unregister this overlay in the singleton stack while `active` is
 * true. Returns the current depth, whether this overlay is on top, and the
 * top overlay's stackMode. Subscribes to stack mutations so state stays
 * accurate when sibling overlays open/close.
 */
export function useOverlayStack(
  id: string,
  active: boolean,
  mode: OverlayStackMode,
): OverlayStackState {
  const order = useOpenOrder(active);

  // Lazy initializer pre-computes the post-registration state so the FIRST
  // render of an opened overlay already has correct `topMode` / `isTop` /
  // `depth`. Without this, paint and stack-position attributes would be
  // wrong on the first paint (transparent overlay flash, etc.). The actual
  // register() still happens in useLayoutEffect; this is read-only.
  const [state, setState] = useState<OverlayStackState>(() => {
    if (!active) return { depth: null, isTop: false, topMode: null };
    return {
      depth: overlayStack.topDepth(),
      isTop: true,
      topMode: mode,
    };
  });

  // useLayoutEffect (not useEffect) so registration + state sync happen
  // synchronously after commit, before the browser paints. Prevents a
  // one-frame flash of the wrong overlay attributes.
  useLayoutEffect(() => {
    if (!active) {
      setState({ depth: null, isTop: false, topMode: null });
      return;
    }
    overlayStack.register(id, mode, order);
    const sync = () => {
      setState({
        depth: overlayStack.depthOf(id),
        isTop: overlayStack.isTop(id),
        topMode: overlayStack.topMode(),
      });
    };
    sync();
    const unsubscribe = overlayStack._subscribe(sync);
    return () => {
      unsubscribe();
      overlayStack.unregister(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mode handled by separate effect below to avoid tear-down on mode change
  }, [id, active, order]);

  // Update mode in place without tearing down the entry. overlayStack.register
  // handles existing entries by updating their mode and re-notifying.
  useLayoutEffect(() => {
    if (!active) return;
    overlayStack.register(id, mode);
  }, [id, active, mode]);

  return state;
}

/**
 * Register this floating surface in the Escape-yield registry while `open`
 * (#274). Hosts (Modal/Drawer/Lightbox) skip their Escape-close while any
 * surface is registered, so the surface's own Escape handling — a document-
 * capture listener for most surfaces, an element-scoped handler for the
 * editor-owned menus (Liquid autocomplete, RTE mentions) — closes it instead;
 * the next press reaches the host. Layout effect: the registration must be
 * observable before the browser can deliver the next keydown.
 *
 * `claims`: whether it would act on an Escape right now (DS-135); gets the surface's
 * open order. Default: unless a host opened after it covers it (DS-143). To leave the
 * press to that host, a handler on the document must check `isTopFloating` and
 * `wasEscapeConsumed` (Tooltip and the Rail flyout don't: they close first).
 *
 * `panelRef` (a child of `<body>`) and `triggerRef`: pass both, and a host this
 * opened from leaves the panel usable and lets it keep focus (DS-137). A panel with
 * no trigger, opened by typing in the host, passes `panelRef` alone. Without them
 * the panel is inert whenever the host gets on top.
 */
export function useFloatingSurface(
  open: boolean,
  claims?: (order: number) => boolean,
  panelRef?: Floating['panelRef'],
  triggerRef?: Floating['triggerRef'],
): string {
  const id = useId();
  const order = useOpenOrder(open);
  const claimsRef = useRef(claims);
  useLayoutEffect(() => {
    claimsRef.current = claims;
  });
  useLayoutEffect(() => {
    if (!open) return;
    overlayStack.registerFloating(
      id,
      () => claimsRef.current?.(order) ?? overlayStack.isUncovered(order),
      order,
      panelRef,
      triggerRef,
    );
    return () => {
      overlayStack.unregisterFloating(id);
    };
  }, [id, open, order, panelRef, triggerRef]);
  // Returned so a surface can gate its Escape handler on `isTopFloating(id)` and
  // defer to a deeper surface (#280). Stable across renders (useId).
  return id;
}

/**
 * Style for the panel of the elevated floating surface `id`. Elevated above its
 * own dialog, it would paint over a dialog opened later too (DS-138). Dialogs sit
 * at `--z-modal` + 2 * depth, so while one covers the panel, the panel's elevated
 * layer becomes the odd one just under it (and above the dialog before, if any).
 */
export function useCoveredStyle(id: string): CSSProperties | undefined {
  const level = useSyncExternalStore(
    overlayStack._subscribe,
    () => overlayStack.coveredLevel(id),
    () => null,
  );
  if (level === null) return undefined;
  return {
    '--z-overlay-floating': `calc(var(--z-modal) + ${level * 2 - 1})`,
  } as CSSProperties;
}
