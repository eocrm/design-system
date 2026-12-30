import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';

/**
 * Tells a floating panel's outside-press handler apart from a press in a
 * surface opened from inside the panel. Such a surface is portaled to
 * `<body>`, so it is not a DOM descendant, but React still passes its events
 * through the panel. No marker attribute is needed on the surface (DS-133).
 *
 * Put `markPress` on the panel's `onPointerDownCapture`; in the document
 * capture listener call `unlessNested(e, dismiss)` in place of `dismiss()`.
 */
export function useNestedPress() {
  const nested = useRef<Event | null>(null);
  const markPress = useCallback((e: ReactPointerEvent) => {
    nested.current = e.nativeEvent;
  }, []);
  const unlessNested = useCallback((e: PointerEvent, dismiss: () => void) => {
    const { target } = e;
    if (!(target instanceof Element)) return dismiss();
    // React listens on the portal container, below the document, so it has not
    // marked the press yet. The target's own capture listeners run after it.
    const decide = () => {
      clearTimeout(fallback);
      target.removeEventListener('pointerdown', decide, true);
      if (nested.current !== e) dismiss();
    };
    target.addEventListener('pointerdown', decide, true);
    // Page code may stop the press before it reaches the target. Rendered at
    // once: ConfirmationPopover clears its outside-press flag a timeout later.
    const fallback = setTimeout(() => flushSync(decide));
  }, []);
  return { markPress, unlessNested };
}
