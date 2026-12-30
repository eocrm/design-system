import { useLayoutEffect, useRef, type RefObject } from 'react';
import { isFocusLost } from './focusRestore';
import { overlayStack } from './useOverlayStack';

/**
 * Moves focus into the host `id` when it opens: to `initialFocusRef`, else to
 * `contentRef`. If the ref is not focusable, `.focus()` no-ops and
 * `useFocusTrap` brings focus back to the container.
 *
 * Only a host on top takes focus; focusing one that is `display: none` would
 * scroll. When it regains the top after a nested host closed, that host's own
 * restore wins (#551) and focus moves only if it is lost. A host that was
 * covered from the start (both opened together, DS-136) gets its initial focus
 * then, unless the restore already put focus inside it. A floating surface that
 * opened from the host and has the focus keeps it (DS-137).
 */
export function useInitialFocus(
  id: string,
  open: boolean,
  isTop: boolean,
  contentRef: RefObject<HTMLElement | null>,
  initialFocusRef?: RefObject<HTMLElement | null>,
): void {
  const stateRef = useRef<'opening' | 'covered' | 'focused'>('opening');
  useLayoutEffect(() => {
    if (!open) {
      stateRef.current = 'opening';
      return;
    }
    // A microtask: by then every host of this commit has registered.
    queueMicrotask(() => {
      const state = stateRef.current;
      if (!overlayStack.isTop(id)) {
        if (state === 'opening' && overlayStack.depthOf(id) >= 0) stateRef.current = 'covered';
        return;
      }
      stateRef.current = 'focused';
      const content = contentRef.current;
      if (state === 'focused') {
        if (isFocusLost()) content?.focus({ preventScroll: true });
        return;
      }
      if (overlayStack.isFocusAbove(id, content)) return;
      if (state === 'covered' && content?.contains(document.activeElement)) return;
      (initialFocusRef?.current ?? content)?.focus({ preventScroll: true });
    });
  }, [id, open, isTop, contentRef, initialFocusRef]);
}
