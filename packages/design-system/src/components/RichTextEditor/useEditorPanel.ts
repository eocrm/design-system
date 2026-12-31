// useEditorPanel.ts — shared behaviour of the <RichTextEditor> panels that take the
// focus (link bubble, attachment config, callout icons). Mounted only while open.
// Internal; NOT exported from the package.
import {
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react';
import { overlayStack, useCoveredStyle, useFloatingSurface } from '../_internal/overlay';

/**
 * Registers the panel as a floating surface and calls `onClose` on Escape or a press
 * outside it, but not while a later dialog covers it (DS-143). `panelRef` is the
 * portaled root. Returns the style to spread on it. Put `stopEscape` on it too.
 *
 * - Escape works from ANYWHERE, not only inside the panel: in a Modal the focus trap
 *   can hold the focus on the dialog, and the registered panel makes the host yield,
 *   so the press would go dead (#274).
 * - Capture phase + pointerdown (not click), so the dismissal runs before the press
 *   can move or clear the editor selection.
 */
export function useEditorPanel(
  panelRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): CSSProperties | undefined {
  const floatingId = useFloatingSurface(true, undefined, panelRef);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!overlayStack.isTopFloating(floatingId) || overlayStack.wasEscapeConsumed(e)) return;
      e.preventDefault();
      overlayStack.consumeEscape(e);
      onCloseRef.current();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (overlayStack.coveredLevel(floatingId) !== null) return;
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [panelRef, floatingId]);
  return useCoveredStyle(floatingId);
}

/** The panel root's `onKeyDown`: `useEditorPanel` handles Escape, and React would still
 *  pass it on to a parent of the editor, such as a form that cancels on it. */
export const stopEscape = (e: ReactKeyboardEvent) => {
  if (e.key === 'Escape') e.stopPropagation();
};
