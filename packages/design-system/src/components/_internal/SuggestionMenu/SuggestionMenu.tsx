import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useFloating,
  autoUpdate,
  flip,
  shift,
  offset,
  type VirtualElement,
} from '@floating-ui/react-dom';
import clsx from 'clsx';
import { useFloatingSurface } from '../overlay';
import styles from './SuggestionMenu.module.scss';

export interface SuggestionMenuItem {
  /** Primary text of the option. */
  label: string;
  /** Muted second line. */
  description?: string;
  /** Section heading, shown once per run of items with the same value. */
  group?: string;
  /** Short monospace markers at the end of the row. */
  tags?: readonly string[];
}

export interface SuggestionMenuProps {
  /** Suggestions to render. */
  items: readonly SuggestionMenuItem[];
  /** Index of the highlighted suggestion (driven by the field's keyboard handling). */
  activeIndex: number;
  /** What the list is placed at; `contextElement` keeps it there while an ancestor scrolls. */
  reference: VirtualElement;
  /** Id shared with the field's `aria-controls` / `aria-activedescendant`. */
  listboxId: string;
  /** Accessible name of the listbox, translated by the caller. */
  label: string;
  /** Where a host re-points `--suggestion-menu-*`. */
  className?: string;
  /** Called when a suggestion is picked with the mouse. */
  onSelect: (index: number) => void;
}

/** DOM id of one option, for the field's `aria-activedescendant`. */
export function suggestionOptionId(listboxId: string, index: number): string {
  return `${listboxId}-opt-${index}`;
}

/**
 * The floating combobox listbox. Anchored to a virtual element built from a
 * caret rect. Mouse interactions select; keyboard is handled by the field
 * (which owns focus) via `aria-activedescendant`.
 */
export function SuggestionMenu({
  items,
  activeIndex,
  reference,
  listboxId,
  label,
  className,
  onSelect,
}: SuggestionMenuProps) {
  // #274: mounted only while open — register as a floating surface so
  // Modal/Drawer/Lightbox yield Escape to us (our own Escape handling closes
  // us; without registration one press would close the host too).
  useFloatingSurface(true);

  const { refs, floatingStyles } = useFloating({
    placement: 'bottom-start',
    // `fixed` + viewport-coord anchor + portal to <body> so the menu escapes the
    // editor's `overflow: hidden` and any positioned/scrolled ancestor (Drawer,
    // Modal). Mirrors how DropdownMenu / Popover / Tooltip position themselves.
    strategy: 'fixed',
    whileElementsMounted: autoUpdate,
    middleware: [offset(4), flip(), shift({ padding: 4 })],
    elements: { reference },
  });

  // Keep the keyboard-active option scrolled into view inside the menu's
  // (max-height, overflow-y:auto) box — arrow-key nav must not move the
  // highlight off-screen. Focus stays on the field, so we scroll manually.
  const activeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  // Precompute group-header flags before render (no mutation during the map —
  // keeps the render pure under StrictMode double-invocation). A header shows
  // when an item's group differs from the previous item's.
  const showGroupAt = items.map(
    (item, idx) => item.group !== undefined && item.group !== items[idx - 1]?.group,
  );

  return createPortal(
    <ul
      ref={refs.setFloating}
      id={listboxId}
      role="listbox"
      aria-label={label}
      className={clsx(styles.menu, className)}
      style={floatingStyles}
    >
      {items.map((item, idx) => {
        const showGroup = showGroupAt[idx];
        return (
          <li key={`${item.label}-${idx}`} role="presentation">
            {showGroup ? (
              <div className={styles.menuGroupLabel} role="presentation">
                {item.group}
              </div>
            ) : null}
            <div
              id={suggestionOptionId(listboxId, idx)}
              ref={idx === activeIndex ? activeRef : undefined}
              role="option"
              aria-selected={idx === activeIndex}
              className={clsx(styles.menuItem, idx === activeIndex && styles.menuItemActive)}
              // Use onMouseDown (not onClick) so the field doesn't blur first.
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(idx);
              }}
            >
              <span className={styles.menuItemMain}>
                <span>{item.label}</span>
                {item.description ? (
                  <span className={styles.menuItemDesc}>{item.description}</span>
                ) : null}
              </span>
              <span className={styles.menuItemTags}>
                {item.tags?.map((tag, tagIdx) => (
                  <span key={tagIdx} className={styles.menuItemType}>
                    {tag}
                  </span>
                ))}
              </span>
            </div>
          </li>
        );
      })}
    </ul>,
    document.body,
  );
}
