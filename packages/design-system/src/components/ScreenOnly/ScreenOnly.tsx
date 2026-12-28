import { forwardRef, type HTMLAttributes } from 'react';
import clsx from 'clsx';
import { fieldContainer } from '../_internal/fieldContainer';
import styles from './ScreenOnly.module.scss';

/** Element ScreenOnly renders. `'div'` (default) around controls and blocks, `'span'` inside running text. */
export type ScreenOnlyAs = 'div' | 'span';

export interface ScreenOnlyProps extends HTMLAttributes<HTMLElement> {
  /**
   * Element to render. `'div'` around buttons, toolbars and other blocks.
   * `'span'` inside text, where a `<div>` is invalid HTML (within a `<Text>`
   * paragraph).
   * @default 'div'
   */
  as?: ScreenOnlyAs;
}

/**
 * Leaves its children out of print; on screen it adds no box of its own.
 * @see docs/components/ScreenOnly.md
 */
export const ScreenOnly = forwardRef<HTMLElement, ScreenOnlyProps>(function ScreenOnly(
  { as, className, ...props },
  ref,
) {
  const Tag = as ?? 'div';
  // {...props} last (Pattern A) — nothing here is semantic to protect.
  return <Tag ref={ref as never} className={clsx(styles.root, className)} {...props} />;
});
fieldContainer(ScreenOnly);
