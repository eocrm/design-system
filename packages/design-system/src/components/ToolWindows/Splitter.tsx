import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import clsx from 'clsx';
import styles from './Splitter.module.scss';

export interface SplitterProps {
  /** `vertical` sits between columns and resizes width. */
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  step: number;
  bigStep: number;
  /** +1 when moving toward increasing screen x (or y) grows the value, −1 when it shrinks it. */
  direction: 1 | -1;
  /** px per unit for pointer drags (1 for px values; the container size for fractions). */
  pxPerUnit: number;
  label: string;
  controls?: string;
  valueText?: string;
  /** Every step / drag move, already clamped to [min, max]. */
  onChange: (value: number) => void;
  /** Keyboard step and pointer release. */
  onCommit: (value: number) => void;
  /** Pointer drag ended, after `onCommit` if the value changed. */
  onEnd?: () => void;
  /** Grid placement from the frame. */
  className?: string;
}

/**
 * Focusable resize handle (ARIA window splitter) for ToolWindows.
 *
 * Internal — not exported from the package.
 */
export function Splitter({
  orientation,
  value,
  min,
  max,
  step,
  bigStep,
  direction,
  pxPerUnit,
  label,
  controls,
  valueText,
  onChange,
  onCommit,
  onEnd,
  className,
}: SplitterProps) {
  const vertical = orientation === 'vertical';
  const drag = useRef<{ origin: number; start: number; sign: number; last: number } | null>(null);
  // Unmounted mid-drag (its area closed, or the frame went narrow): no pointerup
  // will come, so end the drag or the parent keeps showing the live value.
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  useEffect(
    () => () => {
      if (drag.current) onEndRef.current?.();
    },
    [],
  );
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  // Screen x flips in RTL; y never does.
  const sign = (el: HTMLElement) =>
    direction * (vertical && getComputedStyle(el).direction === 'rtl' ? -1 : 1);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const inc = vertical ? 'ArrowRight' : 'ArrowDown';
    const dec = vertical ? 'ArrowLeft' : 'ArrowUp';
    let next: number;
    if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    else if (e.key === inc || e.key === dec) {
      const delta = (e.shiftKey ? bigStep : step) * (e.key === inc ? 1 : -1);
      next = clamp(value + delta * sign(e.currentTarget));
    } else return;
    e.preventDefault();
    if (next === value) return;
    onChange(next);
    onCommit(next);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // No text selection while dragging. No programmatic focus (DS-121): a
    // `.focus()` here made Chrome carry over keyboard modality from the last
    // key press and paint the :focus-visible ring after a mouse drag. A mouse
    // press may still focus the splitter natively, without the ring.
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom doesn't implement pointer capture.
    }
    const origin = vertical ? e.clientX : e.clientY;
    drag.current = { origin, start: value, sign: sign(e.currentTarget), last: value };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = ((vertical ? e.clientX : e.clientY) - d.origin) / pxPerUnit;
    d.last = clamp(d.start + delta * d.sign);
    onChange(d.last);
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    if (d.last !== d.start) onCommit(d.last);
    onEnd?.();
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-valuenow={Math.round(value)}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuetext={valueText}
      aria-controls={controls}
      aria-label={label}
      className={clsx(styles.splitter, vertical ? styles.vertical : styles.horizontal, className)}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
