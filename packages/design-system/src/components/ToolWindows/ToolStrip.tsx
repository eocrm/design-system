import { useState, type KeyboardEvent } from 'react';
import clsx from 'clsx';
import { useTranslation } from '../../i18n/useTranslation';
import { Badge } from '../Badge';
import type { ToolWindow } from './ToolWindows';
import styles from './ToolWindows.module.scss';

interface ToolStripProps {
  side: 'start' | 'end';
  tools: ToolWindow[];
  isOpen: (tool: ToolWindow) => boolean;
  /** Panel id while the panel is mounted. */
  controls: (tool: ToolWindow) => string | undefined;
  buttonId: (tool: ToolWindow) => string;
  onToggle: (tool: ToolWindow) => void;
}

const NEXT: Record<string, (i: number, n: number) => number> = {
  ArrowDown: (i, n) => (i + 1) % n,
  ArrowUp: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (_, n) => n - 1,
};

/** One edge's vertical toolbar of tool toggles. Internal to ToolWindows. */
export function ToolStrip({ side, tools, isOpen, controls, buttonId, onToggle }: ToolStripProps) {
  const t = useTranslation();
  const top = tools.filter((tool) => tool.group !== 'bottom');
  const bottom = tools.filter((tool) => tool.group === 'bottom');
  const ordered = [...top, ...bottom];

  // Roving tabindex: one Tab stop for the whole strip, across both groups.
  const [stop, setStop] = useState<string | null>(null);
  const stopId = ordered.some((tool) => tool.id === stop) ? stop : ordered[0]!.id;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const move = NEXT[e.key];
    if (!move || e.altKey || e.ctrlKey || e.metaKey) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    buttons[move(i, buttons.length)]!.focus();
  };

  const renderButton = (tool: ToolWindow) => {
    const open = isOpen(tool);
    return (
      <button
        key={tool.id}
        id={buttonId(tool)}
        type="button"
        className={clsx(styles.toolButton, open && styles.selected)}
        tabIndex={tool.id === stopId ? 0 : -1}
        aria-expanded={open}
        aria-controls={controls(tool)}
        onFocus={() => setStop(tool.id)}
        onClick={() => onToggle(tool)}
      >
        <span className={styles.toolIcon} aria-hidden="true">
          {tool.icon}
        </span>
        <span className={styles.toolLabel}>{tool.label}</span>
        {tool.count !== undefined && (
          <>
            {' ' /* splits the label and the count in the button's name */}
            <Badge size="sm">{tool.count > 99 ? '99+' : tool.count}</Badge>
          </>
        )}
      </button>
    );
  };

  return (
    <div
      role="toolbar"
      aria-orientation="vertical"
      aria-label={t(side === 'start' ? 'toolWindows.startStrip' : 'toolWindows.endStrip')}
      data-side={side}
      className={clsx(styles.strip, side === 'start' ? styles.stripStart : styles.stripEnd)}
      onKeyDown={onKeyDown}
    >
      {top.length > 0 && (
        <div data-group="top" className={styles.groupTop}>
          {top.map(renderButton)}
        </div>
      )}
      {bottom.length > 0 && (
        <div data-group="bottom" className={styles.groupBottom}>
          {bottom.map(renderButton)}
        </div>
      )}
    </div>
  );
}
