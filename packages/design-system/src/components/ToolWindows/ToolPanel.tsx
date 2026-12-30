import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import clsx from 'clsx';
import { Minus } from 'lucide-react';
import { useTranslation } from '../../i18n/useTranslation';
import { overlayStack } from '../_internal/overlay';
import { Button } from '../Button';
import { areaOf } from './layout';
import type { ToolWindow, ToolWindowsProps } from './ToolWindows';
import styles from './ToolWindows.module.scss';

interface ToolPanelProps {
  tool: ToolWindow;
  headingLevel: ToolWindowsProps['headingLevel'];
  /** Painted (not `hidden`): shown, or still closing. */
  open: boolean;
  /** Its close is animating (narrow: the sheet slides out). */
  closing?: boolean;
  ids: { panel: string; title: string };
  onHide: () => void;
  /** Escape inside the panel (not already handled by an inner control or overlay). */
  onEscape: () => void;
  /** The panel is being removed while focus is inside it. */
  onUnmountWithFocus: () => void;
  /** Pointer-down inside the panel, including in portals rendered from it (React bubbling). */
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
}

/** A tool's panel: header (title, actions, Hide) and scrolling body. Internal to ToolWindows. */
export function ToolPanel({
  tool,
  headingLevel,
  open,
  closing,
  ids,
  onHide,
  onEscape,
  onUnmountWithFocus,
  onPointerDown,
}: ToolPanelProps) {
  const t = useTranslation();
  const Title = headingLevel ? (`h${headingLevel}` as const) : 'span';
  const titleId = tool.titleId ?? ids.title;
  const sectionRef = useRef<HTMLElement>(null);
  const unmountRef = useRef(onUnmountWithFocus);
  unmountRef.current = onUnmountWithFocus;

  // Layout cleanup runs while the section is still attached, so focus can be checked.
  useLayoutEffect(() => {
    const section = sectionRef.current;
    return () => {
      if (section?.contains(document.activeElement)) unmountRef.current();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    // Escape bubbling through a portal (an overlay opened from the panel) is the overlay's.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (overlayStack.hasOpenFloating() || overlayStack.wasEscapeConsumed(e.nativeEvent)) return;
    e.preventDefault();
    onEscape();
  };

  return (
    <section
      ref={sectionRef}
      id={ids.panel}
      aria-labelledby={titleId}
      tabIndex={-1}
      hidden={!open}
      // Closing: still painted for its transition, but out of the tab order,
      // the a11y tree and pointer hits, matching aria-expanded="false".
      inert={closing}
      className={clsx(styles.panel, styles[areaOf(tool)], closing && styles.closing)}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
    >
      <div className={styles.header}>
        <Title
          id={titleId}
          className={styles.title}
          tabIndex={tool.titleId === undefined ? undefined : -1}
        >
          {tool.label}
        </Title>
        {tool.actions != null && <div className={styles.actions}>{tool.actions}</div>}
        <Button
          className={styles.hide}
          variant="ghost"
          size="xs"
          iconOnly
          aria-label={t('toolWindows.hide', { label: tool.label })}
          onClick={onHide}
        >
          <Minus size={16} aria-hidden="true" />
        </Button>
      </div>
      <div className={styles.body}>{tool.content}</div>
    </section>
  );
}
