import { forwardRef, useEffect, useLayoutEffect, useRef, type HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import {
  arrow,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useFloating,
  type Placement,
} from '@floating-ui/react-dom';
import clsx from 'clsx';
import { usePopoverContext } from './context';
import { mergeRefs } from '../_internal/refs';
import {
  isTourHeld,
  overlayStack,
  useCovered,
  useFloatingSurface,
  useInOverlay,
  useNestedPress,
} from '../_internal/overlay';
import styles from './Popover.module.scss';

/** Which side of the trigger the popover prefers. Floating UI auto-flips if it doesn't fit. */
export type PopoverSide = 'top' | 'right' | 'bottom' | 'left';
/** Which edge of the popover aligns to the corresponding trigger edge. */
export type PopoverAlign = 'start' | 'center' | 'end';

export interface PopoverContentProps extends HTMLAttributes<HTMLDivElement> {
  /** Preferred side. Default `'bottom'`. Auto-flips on collision via Floating UI. */
  side?: PopoverSide;
  /** Edge alignment. Default `'center'`. */
  align?: PopoverAlign;
  /** Gap in px between trigger and panel. Default `10` (room for the arrow). */
  sideOffset?: number;
  /**
   * Minimum width in px or any CSS length. Defaults to the token
   * `--size-popover-min-width` (220px) applied via SCSS.
   */
  minWidth?: number | string;
  /**
   * Maximum width in px or any CSS length, overriding the default cap
   * (`--popover-max-width`, 360px). Use for wide content — calendars, tables —
   * that would otherwise overflow the panel. Accepts a number (px),
   * `'fit-content'`, `'none'` to remove the cap, or any CSS length.
   */
  maxWidth?: number | string;
}

/**
 * The floating panel: portaled, auto-flipping, `role="dialog"` with an aria-hidden arrow (`Popover.Content`).
 * @see docs/components/Popover.md
 */
export const Content = forwardRef<HTMLDivElement, PopoverContentProps>(function Content(
  {
    side = 'bottom',
    align = 'center',
    sideOffset = 10,
    minWidth,
    maxWidth,
    className,
    children,
    'aria-labelledby': ariaLabelledBy,
    ...rest
  },
  forwardedRef,
) {
  const ctx = usePopoverContext('Content');
  const { closeAll, setOpen } = ctx;
  const inOverlay = useInOverlay(ctx.triggerRef, ctx.open);
  // #274: hosts yield Escape while we're open — our capture listener
  // closes us (or one menu level) on the same press instead.
  const floatingId = useFloatingSurface(
    ctx.open,
    overlayStack.isUncovered,
    ctx.contentRef,
    ctx.triggerRef,
  );
  const covered = useCovered(floatingId);
  const { markPress, unlessNested } = useNestedPress();
  const arrowRef = useRef<HTMLSpanElement | null>(null);

  const placement: Placement = (align === 'center' ? side : `${side}-${align}`) as Placement;

  const {
    refs,
    floatingStyles,
    placement: resolvedPlacement,
    middlewareData,
  } = useFloating({
    open: ctx.open,
    placement,
    transform: false,
    middleware: [
      offset(sideOffset),
      flip(),
      shift({ padding: 8 }),
      // #598: expose the room left in the viewport. Only a popover holding a
      // <ScrollArea> as a direct child, or inside one wrapper element that is
      // a direct child, uses it (Popover.module.scss
      // `:has(> [data-scroll-area], …)`): it caps there and the ScrollArea
      // shrinks, so the header stays put.
      // A CSS variable rather than inline max-height, so popovers without a
      // ScrollArea keep today's layout (and the arrow is never clipped).
      size({
        padding: 8,
        apply({ availableHeight, elements }) {
          elements.floating.style.setProperty(
            '--popover-available-height',
            `${Math.max(0, availableHeight)}px`,
          );
        },
      }),
      arrow({ element: arrowRef }),
    ],
    whileElementsMounted: autoUpdate,
    elements: { reference: ctx.triggerRef.current },
  });

  const [resolvedSide, resolvedAlign = 'center'] = resolvedPlacement.split('-') as [
    PopoverSide,
    PopoverAlign?,
  ];
  const staticSide = ({ top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const)[
    resolvedSide
  ];

  // Focus the panel on open, unless something nested in it opened with it and
  // has the focus (DS-136). preventScroll matches DropdownMenu/Tooltip.
  useLayoutEffect(() => {
    if (!ctx.open) return;
    queueMicrotask(() => {
      if (overlayStack.isFocusAbove(floatingId)) return;
      ctx.contentRef.current?.focus({ preventScroll: true });
    });
  }, [ctx.open, ctx.contentRef, floatingId]);

  // Escape closes; capture phase fires before focused widgets that may
  // stopPropagation.
  useEffect(() => {
    if (!ctx.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // #280: defer to a DEEPER floating surface (e.g. a Select open inside
        // this popover) — only the innermost closes on this press. DS-135: or to
        // a Modal opened from here, which may have closed on it just now.
        if (!overlayStack.isTopFloating(floatingId) || overlayStack.wasEscapeConsumed(e)) return;
        e.preventDefault();
        overlayStack.consumeEscape(e); // hosts yield even if we ran first (#274)
        closeAll();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [ctx.open, closeAll, floatingId]);

  // Outside-click closes.
  useEffect(() => {
    if (!ctx.open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const panel = ctx.contentRef.current;
      const trigger = ctx.triggerRef.current;
      if (panel && panel.contains(target)) return;
      if (trigger && trigger.contains(target)) return;
      // #684: a tour pointing into this popover doesn't dismiss it.
      if (isTourHeld(target, panel, trigger)) return;
      // Any dropdown-menu / popover panel counts as inside, mirroring
      // DropdownMenu: this popover may have been opened from that menu.
      const el = target instanceof Element ? target : target.parentElement;
      if (el?.closest('[data-dropdown-menu-content], [data-popover-content]')) return;
      // So does every surface opened from within this popover (a Select's list,
      // a calendar, a Modal), though it is portaled to document.body.
      unlessNested(e, () => setOpen(false));
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [ctx.open, ctx.contentRef, ctx.triggerRef, setOpen, unlessNested]);

  if (!ctx.open) return null;

  const arrowXY = middlewareData.arrow;
  const minWidthStyle =
    minWidth !== undefined
      ? typeof minWidth === 'number'
        ? `${minWidth}px`
        : minWidth
      : undefined;
  const maxWidthStyle =
    maxWidth !== undefined
      ? typeof maxWidth === 'number'
        ? `${maxWidth}px`
        : maxWidth
      : undefined;

  return createPortal(
    <div
      {...rest}
      ref={mergeRefs<HTMLDivElement>(ctx.contentRef, refs.setFloating, forwardedRef)}
      id={ctx.contentId}
      role="dialog"
      aria-modal="false"
      aria-labelledby={ctx.headingId ?? ariaLabelledBy}
      tabIndex={-1}
      data-side={resolvedSide}
      data-align={resolvedAlign}
      data-popover-content=""
      data-in-overlay={inOverlay ? '' : undefined}
      data-covered={covered['data-covered']}
      style={{
        ...floatingStyles,
        ...covered.style,
        minWidth: minWidthStyle,
        maxWidth: maxWidthStyle,
      }}
      className={clsx(styles.content, className)}
      onPointerDownCapture={(e) => {
        markPress(e);
        rest.onPointerDownCapture?.(e);
      }}
    >
      {children}
      <span
        ref={arrowRef}
        aria-hidden="true"
        className={styles.arrow}
        style={{
          left: typeof arrowXY?.x === 'number' ? `${arrowXY.x}px` : undefined,
          top: typeof arrowXY?.y === 'number' ? `${arrowXY.y}px` : undefined,
          [staticSide]: '-6px',
        }}
      />
    </div>,
    document.body,
  );
});
