import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useInertBackground } from '../_internal/overlay';
import { useDrawerContext } from './context';
import styles from './Drawer.module.scss';

export interface OverlayProps {
  children: ReactNode;
}

const PORTAL_EXEMPT_SELECTOR =
  '[data-modal-portal-root], [data-drawer-portal-root], [data-tour-portal-root]';

/**
 * Portaled dimming / blurred backdrop. Owns the inert-background attribute
 * on body children (exempting modal AND drawer portals) + overlay-click
 * dismissal. Three data-attributes consumed by SCSS:
 * - data-variant         : 'solid' | 'blur'
 * - data-stack-position  : 'top' | 'underneath' | 'hidden'
 * - data-overlay-paint   : 'yes' | 'no'
 */
export function Overlay({ children }: OverlayProps) {
  const ctx = useDrawerContext('Overlay');

  useInertBackground(ctx.drawerId, ctx.isTop, PORTAL_EXEMPT_SELECTOR);

  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!ctx.dismissOnOverlayClick) return;
    if (!ctx.isTop) return;
    ctx.setOpen(false);
  };

  let stackPosition: 'top' | 'hidden' | 'underneath';
  if (ctx.isTop) {
    stackPosition = 'top';
  } else if (ctx.topMode === 'replace') {
    stackPosition = 'hidden';
  } else {
    stackPosition = 'underneath';
  }

  const paint =
    (ctx.topMode === 'replace' && ctx.isTop) || (ctx.topMode === 'overlay' && ctx.depth === 0);

  const style = { ['--modal-depth' as string]: String(ctx.depth) } as CSSProperties;

  return createPortal(
    <div
      data-drawer-portal-root=""
      data-state={ctx.open ? 'open' : 'closed'}
      data-variant={ctx.overlay}
      data-stack-position={stackPosition}
      data-overlay-paint={paint ? 'yes' : 'no'}
      className={styles.overlay}
      style={style}
      onClick={onClick}
    >
      {children}
    </div>,
    document.body,
  );
}
