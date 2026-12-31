import { useEffect } from 'react';
import { overlayStack } from './useOverlayStack';

// How many hosts hold each element inert. Counted, not a per-host "was it inert"
// snapshot: when one host takes over from another in the same commit, the new
// one marks before the old one releases (DS-136).
const holds = new Map<Element, number>();

/**
 * Makes `<body>`'s children, except those matching `exempt`, inert while the
 * host `id` is on top. An element that was already inert is left alone, and so
 * is a floating panel opened from the host (DS-137, DS-141).
 */
export function useInertBackground(id: string, active: boolean, exempt: string): void {
  useEffect(() => {
    // The registry, not just `active`: a host opened together with one nested in
    // it renders once as the top, and inert would drop the focus inside.
    if (!active || !overlayStack.isTop(id)) return;
    const held = Array.from(document.body.children).filter(
      (el) =>
        !el.matches(exempt) &&
        !overlayStack.isFloatingAbove(id, el) &&
        (holds.has(el) || !el.hasAttribute('inert')),
    );
    for (const el of held) {
      holds.set(el, (holds.get(el) ?? 0) + 1);
      el.setAttribute('inert', '');
    }
    return () => {
      for (const el of held) {
        const left = holds.get(el)! - 1;
        if (left > 0) {
          holds.set(el, left);
        } else {
          holds.delete(el);
          el.removeAttribute('inert');
        }
      }
    };
  }, [id, active, exempt]);
}
