import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
  type Placement,
} from '@floating-ui/react-dom';
import clsx from 'clsx';
import { useDropdownMenuContext } from './context';
import { isTourHeld, useCoveredStyle, overlayStack, useNestedPress } from '../_internal/overlay';
import { mergeRefs } from '../_internal/refs';
import styles from './DropdownMenu.module.scss';

/** Which side of the trigger the menu prefers. Floating UI auto-flips if it doesn't fit. */
export type DropdownMenuSide = 'top' | 'bottom' | 'left' | 'right';
/** Which edge of the menu aligns to the corresponding trigger edge. */
export type DropdownMenuAlign = 'start' | 'center' | 'end';

// Focus an item without scrolling the page, then explicitly scroll it into
// view WITHIN the panel: `.content` is height-clamped by the size middleware
// and scrolls (#303), and preventScroll suppresses that scroll too.
// ONLY for the keydown paths, where the panel is already positioned — at
// open time the panel still sits at the document origin and scrollIntoView
// would yank the page (the open effect defers to the isPositioned effect
// instead). Guarded — jsdom has no scrollIntoView.
const focusItem = (el: HTMLElement | null | undefined) => {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView?.({ block: 'nearest' });
};

/**
 * Content props.
 *
 * Note: the `style` prop from `HTMLAttributes` is reserved — Floating UI sets
 * inline `position`/`top`/`left` styles to position the menu. A consumer
 * `style` value is silently overridden. Set `minWidth` via the prop, not via
 * `style`. Class-based styling (`className` / SCSS module) is the supported
 * customization surface.
 */
export interface DropdownMenuContentProps extends HTMLAttributes<HTMLDivElement> {
  /** Preferred side. Default `'bottom'`. Auto-flips on collision. */
  side?: DropdownMenuSide;
  /** Edge alignment. Default `'start'`. */
  align?: DropdownMenuAlign;
  /** Gap in px between trigger and menu. Default `4`. */
  sideOffset?: number;
  /**
   * Preferred minimum width in px or any CSS length. Defaults to the trigger's
   * width and is reduced when necessary to keep the menu within the viewport.
   */
  minWidth?: number | string;
}

/**
 * The floating menu panel, rendered only while the menu is open.
 * @see docs/components/DropdownMenu.md
 */
// Owns keyboard handling (Escape, Tab, arrows, Home/End, Enter/Space, typeahead) and outside-click dismissal.
export const Content = forwardRef<HTMLDivElement, DropdownMenuContentProps>(function Content(
  { side = 'bottom', align = 'start', sideOffset = 4, minWidth, className, children, ...rest },
  forwardedRef,
) {
  const ctx = useDropdownMenuContext('Content');
  const coveredStyle = useCoveredStyle(ctx.floatingId);
  const { markPress, unlessNested } = useNestedPress();
  const inOverlay = ctx.inOverlay;

  const ax = ctx.anchorPoint?.x;
  const ay = ctx.anchorPoint?.y;
  // A zero-size virtual element at the anchor point (context menus), stable per point for Floating UI. It is
  // pinned to the trigger: the point's offset from the trigger is taken on every open, and `contextElement`
  // lets autoUpdate watch the trigger's scroll ancestors, so the menu moves with the content when it scrolls.
  // No trigger (not mounted, detached or display:none): the fixed viewport point.
  const point = useMemo(() => {
    if (ax === undefined || ay === undefined) return null;
    const fixed = () => new DOMRect(ax, ay, 0, 0);
    const trigger = ctx.triggerRef.current;
    if (!ctx.open || !trigger) return { getBoundingClientRect: fixed };
    const at = trigger.getBoundingClientRect();
    // A 0×0 Trigger (display:none) has no position to pin to: keep the fixed point for this open, so a
    // Trigger that shows up later doesn't make the menu jump to trigger + (ax, ay).
    if (at.width === 0 && at.height === 0) return { getBoundingClientRect: fixed };
    const dx = ax - at.left;
    const dy = ay - at.top;
    return {
      contextElement: trigger,
      getBoundingClientRect: () => {
        const r = trigger.getBoundingClientRect();
        const hidden = !trigger.isConnected || (r.width === 0 && r.height === 0);
        return hidden ? fixed() : new DOMRect(r.left + dx, r.top + dy, 0, 0);
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open and point: the offset is taken then
  }, [ax, ay, ctx.open]);
  const placement: Placement = (align === 'center' ? side : `${side}-${align}`) as Placement;

  const {
    refs,
    floatingStyles,
    isPositioned,
    placement: resolvedPlacement,
  } = useFloating({
    open: ctx.open,
    placement,
    transform: false,
    middleware: [
      offset(sideOffset),
      flip(),
      shift({ padding: 8 }),
      size({
        apply({ availableHeight, availableWidth, rects, elements }) {
          const viewportWidth = Math.max(0, availableWidth);
          const requestedMinWidth =
            typeof minWidth === 'number'
              ? `${minWidth}px`
              : ((minWidth as string | undefined) ?? `${rects.reference.width}px`);
          Object.assign(elements.floating.style, {
            maxHeight: `${availableHeight}px`,
            maxWidth: `${viewportWidth}px`,
            minWidth: `min(${requestedMinWidth}, ${viewportWidth}px)`,
          });
        },
        padding: 8,
      }),
    ],
    whileElementsMounted: autoUpdate,
    elements: { reference: point ?? ctx.triggerRef.current },
  });

  const [resolvedSide, resolvedAlign = 'center'] = resolvedPlacement.split('-') as [
    DropdownMenuSide,
    DropdownMenuAlign | undefined,
  ];

  const setFloatingRef = mergeRefs<HTMLDivElement>(refs.setFloating, ctx.contentRef, forwardedRef);

  const typeaheadRef = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({
    buffer: '',
    timer: null,
  });

  useEffect(() => {
    const typeahead = typeaheadRef.current;
    return () => {
      if (typeahead.timer) clearTimeout(typeahead.timer);
    };
  }, []);

  // Outside-click: pointerdown on document, target is neither inside this
  // Content nor inside the Trigger, AND not inside any other open submenu
  // panel (recognised by [data-dropdown-menu-content]) OR any open popover
  // panel (recognised by [data-popover-content]). Excluding the trigger
  // prevents fighting the trigger's own toggle handler. Excluding popovers
  // lets a Popover opened from inside a menu item handle its own clicks
  // (Cancel/Confirm buttons, form controls) without collapsing the menu.
  useEffect(() => {
    if (!ctx.open) return;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const content = refs.floating.current;
      const trigger = ctx.triggerRef.current;
      if (content && content.contains(target)) return;
      if (trigger && trigger.contains(target)) return;
      // #684: a tour pointing into this menu — its Next/card/blocker press
      // must not dismiss the surface the next step is about to feature.
      if (isTourHeld(target, content, trigger)) return;
      // If the click is inside a deeper submenu panel or any popover panel,
      // let that surface handle it.
      const allPanels = document.querySelectorAll(
        '[data-dropdown-menu-content], [data-popover-content]',
      );
      for (const panel of allPanels) {
        if (panel !== content && panel.contains(target)) return;
      }
      // A Select or calendar in a popover opened from this menu is inside too.
      unlessNested(e, () => ctx.setOpen(false));
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [ctx, refs, unlessNested]);

  // Escape: close from anywhere (focus may be on the trigger or inside the menu).
  // Tab: close and return focus to trigger when focus is inside the menu.
  // These use document-level listeners so they fire regardless of which element
  // currently holds focus.
  // For subs (depth > 0): stop propagation after handling Escape so the
  // parent Content's listener does not also close the parent.
  useEffect(() => {
    if (!ctx.open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        // #280: defer the WHOLE menu to a DEEPER non-menu floating surface —
        // e.g. a ConfirmationPopover/Select opened from a menu item, which
        // registers after the menu and is thus innermost. Its own listener
        // closes it on this press; the menu stays open. (isTopFloating is keyed
        // on the root's floating id, shared by every Content panel via context.)
        // DS-135: a Modal opened from the menu goes first too.
        if (!overlayStack.isTopFloating(ctx.floatingId)) return;
        if (overlayStack.wasEscapeConsumed(e)) return;
        e.preventDefault();
        // Defer to any DEEPER open dropdown panel: only the single innermost
        // panel (no deeper panel in the DOM) closes, so one Escape peels exactly
        // one level. This is purely DOM-based — it does NOT rely on listener
        // registration order (the keydown effect re-registers every render, so
        // that order isn't guaranteed). Applies at EVERY depth (#279): a depth-1
        // sub must defer to a depth-2 sub, not only depth-0 to depth-1.
        const deeperPanels = document.querySelectorAll(
          `[data-dropdown-menu-content][data-dropdown-depth]`,
        );
        for (const panel of deeperPanels) {
          const depth = Number(panel.getAttribute('data-dropdown-depth') ?? '0');
          if (depth > ctx.depth) return;
        }
        // Hosts yield even if we ran first (#274). Not before the loop above: a
        // deferring panel must leave the press to the deeper one.
        overlayStack.consumeEscape(e);
        if (ctx.depth > 0) {
          // Stop propagation so no later document listener double-handles this
          // press. Shallower ancestor listeners already fired and deferred.
          e.stopImmediatePropagation();
        }
        ctx.setOpen(false);
        ctx.returnFocus();
        return;
      }
      if (e.key === 'Tab') {
        const content = refs.floating.current;
        const activeEl = document.activeElement as Node | null;
        // Only intercept Tab when focus is inside the menu.
        // Do NOT preventDefault — browser continues Tab traversal from the
        // (now-focused) trigger to the next focusable element (WAI-ARIA menu pattern).
        if (content && activeEl && content.contains(activeEl)) {
          ctx.setOpen(false);
          ctx.returnFocus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [ctx, refs]);

  // When the menu opens, set activeIndex from openIntent and focus the active item.
  // useLayoutEffect (not useEffect) so this runs after Items' layout effects
  // have populated itemsRef.current (layout effects fire bottom-up: children first).
  useLayoutEffect(() => {
    if (!ctx.open) return;

    if (ctx.openIntent === null) {
      // Mouse-opened: don't pre-highlight any item. Focus the menu container
      // itself so subsequent Arrow keys still route through handleKeyDown,
      // and so Escape works from inside the menu.
      ctx.setActiveIndex(-1);
      // preventScroll: the portaled menu starts at the document origin until
      // Floating UI's autoUpdate computes the real coords. Focusing it without
      // preventScroll yanks the page to the top.
      queueMicrotask(() => {
        // Something opened together with this level, from inside it, has the focus (DS-136).
        if (overlayStack.isFocusAbove(ctx.levelId)) return;
        // So has one opened earlier from another item: a submenu opened by hover takes the
        // focus from the rest of the menu, not from a popover or dialog (DS-141).
        const inMenu = document.activeElement?.closest('[data-dropdown-menu-content]');
        if (!inMenu && overlayStack.isFocusAbove(ctx.floatingId)) return;
        refs.floating.current?.focus({ preventScroll: true });
      });
      return;
    }

    // Keyboard-opened: focus first/last enabled item per intent.
    const enabled = ctx.itemsRef.current.filter((x) => !x.disabled);
    if (enabled.length === 0) return;
    const target = ctx.openIntent === 'last' ? enabled[enabled.length - 1] : enabled[0];
    const idx = ctx.itemsRef.current.findIndex((x) => x.id === target.id);
    ctx.setActiveIndex(idx);
    queueMicrotask(() => target.ref.current?.focus({ preventScroll: true }));
    ctx.setOpenIntent(null);
    // Depend only on ctx.open so this fires exactly when the menu transitions
    // to open. openIntent is read but not re-fired on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.open]);

  // #303 (open path): once Floating UI has positioned the panel — and the
  // size middleware has clamped its maxHeight — bring the active item into
  // view. The open-intent focus above runs BEFORE positioning, while the
  // portaled panel still sits at the document origin: scrollIntoView there
  // would scroll the WINDOW to the top of the document, and the not-yet-
  // clamped panel has nothing to scroll anyway (ArrowUp-open focuses the
  // last item, which sits below the fold once the clamp lands). isPositioned
  // resets to false on close, so this fires once per open.
  useEffect(() => {
    if (!ctx.open || !isPositioned) return;
    if (ctx.activeIndex < 0) return;
    const active = ctx.itemsRef.current[ctx.activeIndex];
    active?.ref.current?.scrollIntoView?.({ block: 'nearest' });
    // Mid-open activeIndex changes are scrolled by focusItem in the keydown
    // path; this effect only covers the positioning transition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.open, isPositioned]);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // #528: React bubbles events through the REACT tree, so a surface opened
    // from a menu item — ConfirmationPopover, Popover, Select, and every
    // SubContent — delivers its key presses here even though its DOM is
    // portaled outside this panel. Handling them stole the whole menu's
    // keyboard: Tab closed the menu (unmounting the popover with it), Escape
    // closed both instead of peeling one level, and Enter/Space were
    // preventDefault-ed before the popover's own button could activate.
    // Only keys that really happened inside this panel are ours; the deeper
    // surface owns the rest (and its own Content, at depth+1, owns its keys).
    if (!e.currentTarget.contains(e.target as Node)) return;

    if (e.key === 'Escape') {
      // Usually done by the document listener above; it leaves out a menu nested in
      // another menu's popover. Same deferrals to deeper surfaces as there.
      if (!overlayStack.isTopFloating(ctx.floatingId)) return;
      if (overlayStack.wasEscapeConsumed(e.nativeEvent)) return;
      e.preventDefault();
      ctx.setOpen(false);
      ctx.returnFocus();
      return;
    }
    if (e.key === 'Tab') {
      // Close, focus trigger, do NOT preventDefault — browser continues Tab
      // traversal from the (now-focused) trigger to the next focusable element
      // (the WAI-ARIA menu pattern).
      ctx.setOpen(false);
      ctx.returnFocus();
      return;
    }

    if (e.key === 'ArrowLeft' && ctx.depth > 0) {
      e.preventDefault();
      ctx.setOpen(false);
      ctx.returnFocus();
      return;
    }

    if (e.key === 'ArrowRight') {
      const items = ctx.itemsRef.current;
      if (ctx.activeIndex >= 0 && ctx.activeIndex < items.length) {
        const target = items[ctx.activeIndex];
        if (target.openSubmenu) {
          e.preventDefault();
          target.openSubmenu();
        }
      }
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const items = ctx.itemsRef.current;
      if (ctx.activeIndex >= 0 && ctx.activeIndex < items.length) {
        const target = items[ctx.activeIndex];
        if (!target.disabled) {
          if (target.openSubmenu) {
            target.openSubmenu();
          } else {
            target.ref.current?.click();
          }
        }
      }
      return;
    }

    const items = ctx.itemsRef.current;
    const enabledIndices = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i !== -1);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(ctx.activeIndex);

    const focusAt = (registryIndex: number) => {
      ctx.setActiveIndex(registryIndex);
      queueMicrotask(() => focusItem(items[registryIndex].ref.current));
    };

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const nextPos = currentPos === -1 ? 0 : (currentPos + 1) % enabledIndices.length;
        focusAt(enabledIndices[nextPos]);
        return;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prevPos =
          currentPos === -1
            ? enabledIndices.length - 1
            : (currentPos - 1 + enabledIndices.length) % enabledIndices.length;
        focusAt(enabledIndices[prevPos]);
        return;
      }
      case 'Home': {
        e.preventDefault();
        focusAt(enabledIndices[0]);
        return;
      }
      case 'End': {
        e.preventDefault();
        focusAt(enabledIndices[enabledIndices.length - 1]);
        return;
      }
    }

    // Typeahead: printable characters (length 1) with no modifier keys append
    // to a debounced buffer and jump to the first non-disabled matching item.
    // This block comes AFTER Enter/Space and Arrow/Home/End so those keys are
    // not accidentally consumed here (' ' is length 1 but is caught above).
    if (e.key.length === 1 && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const ta = typeaheadRef.current;
      ta.buffer += e.key.toLowerCase();
      if (ta.timer) clearTimeout(ta.timer);
      ta.timer = setTimeout(() => {
        ta.buffer = '';
        ta.timer = null;
      }, 500);

      const match = items.findIndex(
        (it) => !it.disabled && it.label.toLowerCase().startsWith(ta.buffer),
      );
      if (match !== -1) {
        e.preventDefault();
        focusAt(match);
      }
      return;
    }
  };

  if (!ctx.open) return null;

  return createPortal(
    // {...rest} first so consumer-supplied props don't override the menu
    // ARIA contract or our event wiring.
    <div
      {...rest}
      ref={setFloatingRef}
      id={ctx.contentId}
      role="menu"
      tabIndex={-1}
      aria-orientation="vertical"
      data-side={resolvedSide}
      data-align={resolvedAlign}
      data-dropdown-menu-content=""
      data-dropdown-depth={ctx.depth}
      data-in-overlay={inOverlay ? '' : undefined}
      style={{ ...floatingStyles, ...coveredStyle }}
      className={clsx(styles.content, className)}
      onKeyDown={handleKeyDown}
      onPointerDownCapture={(e) => {
        markPress(e);
        rest.onPointerDownCapture?.(e);
      }}
    >
      {children}
    </div>,
    document.body,
  );
});
