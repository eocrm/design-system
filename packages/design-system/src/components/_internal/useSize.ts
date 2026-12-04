import { useLayoutEffect, useState } from 'react';

/**
 * Callback ref plus the element's floored size, kept current by a ResizeObserver.
 * `layout` reads the untransformed layout size (`offsetWidth` / `offsetHeight`)
 * instead of `getBoundingClientRect()`, which a CSS transform (a Modal's
 * `scale(0.96)` entrance) scales.
 */
export function useSize<T extends HTMLElement>(layout = false) {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { width, height } = layout
        ? { width: el.offsetWidth, height: el.offsetHeight }
        : el.getBoundingClientRect();
      setSize((prev) =>
        prev.width === Math.floor(width) && prev.height === Math.floor(height)
          ? prev
          : { width: Math.floor(width), height: Math.floor(height) },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, layout]);
  return [setEl, size, el] as const;
}
