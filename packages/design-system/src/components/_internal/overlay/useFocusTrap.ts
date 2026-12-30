import { useEffect, type RefObject } from 'react';

export const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  // An editable host (e.g. RichTextEditor's root) is a native Tab stop without a tabindex.
  '[contenteditable="true"]',
].join(',');

// Floating UI surfaces whose portals are direct body-siblings of our modal
// portal. Focus moving into these should not be redirected back to the modal —
// the popover / dropdown / tooltip is handling its own focus session.
// The DatePicker/DateRangePicker calendar popovers rely on the [role="dialog"]
// entry here: they move real DOM focus into body-portaled grid cells while
// open inside a Modal (unlike Select's aria-activedescendant pattern), so
// removing that entry would re-trap their keyboard users (#272).
export const FLOATING_BYPASS_SELECTOR = [
  '[data-popover-content]',
  // RTE link-editor / attachment-config bubbles: form-like, hold their own
  // focus while open inside a Modal (#274).
  '[data-rte-overlay]',
  '[data-dropdown-menu-content]',
  '[role="tooltip"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[role="dialog"]',
].join(',');

function getFocusables(container: HTMLElement): HTMLElement[] {
  // An explicit tabindex="-1" (even on a button / input) is not a Tab stop: never wrap from or to it.
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getAttribute('tabindex') !== '-1',
  );
}

/**
 * Focus trap: keeps Tab focus cycling inside `containerRef`. Attaches a
 * document-level `keydown` listener (bubble phase, skipping already-prevented
 * Tabs) to detect Tab at the first/last focusable and wrap, plus
 * a `focusin` listener at document level to redirect any focus that escapes
 * the container back to it.
 *
 * A child that handles Tab itself (an editor indenting a list item) must call
 * `preventDefault`, not `stopPropagation`: a stopped Tab never reaches the
 * document listener, so it skips the wrap and focus can escape the container.
 *
 * `active = false` no-ops the trap (used by Modal when not top of stack — the
 * inner modal mounts but only the topmost modal owns focus).
 *
 * `extra` (optional) — an element outside the container that joins the Tab cycle after it (Tour's interactive target).
 *
 * @example
 * const contentRef = useRef<HTMLDivElement | null>(null);
 * useFocusTrap(contentRef, open);
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  extra: HTMLElement | null = null,
): void {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;
    const doc = container.ownerDocument;

    // Tour's interactive target joins the cycle AFTER the container's
    // focusables. Its DOM position is arbitrary, so with `extra` the cycle is
    // driven manually instead of by native Tab order.
    function extraFocusables(): HTMLElement[] {
      if (!extra) return [];
      return [extra, ...getFocusables(extra)].filter((el) => el.matches(FOCUSABLE_SELECTOR));
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Tab' || e.defaultPrevented) return;
      const target = e.target as Node | null;
      if (!target || !(container!.contains(target) || extra?.contains(target))) return;
      const focusables = [...getFocusables(container!), ...extraFocusables()];
      if (focusables.length === 0) {
        // Zero focusables: prevent Tab from escaping the container.
        e.preventDefault();
        container!.focus();
        return;
      }
      if (extra) {
        const n = focusables.length;
        const i = focusables.indexOf(doc.activeElement as HTMLElement);
        const next = i === -1 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + n) % n;
        e.preventDefault();
        focusables[next]!.focus();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (!e.shiftKey && doc.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && doc.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
      // Middle of the cycle: browser handles it natively.
    }

    function onFocusIn(e: FocusEvent) {
      const target = e.target as HTMLElement | null;
      if (!target || !container) return;
      if (container.contains(target)) return;
      if (extra?.contains(target)) return;
      // Allow focus to live inside floating UI surfaces that were opened
      // from within this modal (Popover, DropdownMenu, Tooltip, nested Modal).
      // Their portals are body-direct siblings of our portal — checking by
      // selector instead of containment.
      if (target.closest(FLOATING_BYPASS_SELECTOR)) return;
      // Focus escaped — redirect to the container.
      container.focus();
    }

    // Bubble phase on the document, so it runs AFTER React's delegated handlers:
    // a Tab a child already handled (an editor indenting a list item calls
    // preventDefault) must not also wrap.
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('focusin', onFocusIn);
    return () => {
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('focusin', onFocusIn);
    };
  }, [containerRef, active, extra]);
}
