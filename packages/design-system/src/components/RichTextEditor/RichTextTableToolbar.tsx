// RichTextTableToolbar.tsx — the floating toolbar shown above the table holding
// the caret: add rows / columns, the header-row toggle, and a Delete menu (row,
// column, table). Rendered right after the editable (not portaled), so an
// Escape-armed Tab out of a cell reaches it; Floating UI pins it above the table.
// A roving tabindex makes it one Tab stop. Presentational; internal, not exported.
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from 'react';
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  PanelTop,
  Trash2,
} from 'lucide-react';
import { Button } from '../Button';
import { DropdownMenu } from '../DropdownMenu';
import { useTranslation } from '../../i18n';
import type { MessageKey } from '../../i18n/messages';
import { overlayStack, useFloatingSurface } from '../_internal/overlay';
import type { Rect } from './selection';
import { useAnchoredFloating } from './useAnchoredFloating';
import { preventSelectionLoss } from './preventSelectionLoss';
import styles from './RichTextEditor.module.scss';

/** A table toolbar action, applied by the editor to the caret's row / column / table. */
export type TableAction =
  | 'rowAbove'
  | 'rowBelow'
  | 'colBefore'
  | 'colAfter'
  | 'deleteRow'
  | 'deleteColumn'
  | 'toggleHeader'
  | 'deleteTable';

export interface RichTextTableToolbarProps {
  /** Whether the table has a header row (the toggle's pressed state). */
  headerRow: boolean;
  /** Reading direction: "Add column left / right" map to before / after by it. */
  rtl: boolean;
  /** Live rect of the table box (viewport coords). */
  getTableRect: () => Rect | null;
  /** Changes whenever the layout may have shifted (e.g. the doc), to reposition. */
  layoutKey: unknown;
  /** Run an action (the editor commits it as one undo step). */
  onAction: (action: TableAction) => void;
  /** Escape in the toolbar: give focus back to the editor. */
  onEscape: () => void;
  /** Focus left the toolbar for `to` (the editor hides it unless focus went back). */
  onFocusLeave: (to: Element | null) => void;
  /** Receives the toolbar element (the editor's Alt+F10 focuses its first item). */
  barRef?: MutableRefObject<HTMLDivElement | null>;
}

const NO_RECT: Rect = { top: 0, left: 0, width: 0, height: 0 };

/** Internal floating toolbar for the caret's table in `<RichTextEditor>`. */
export function RichTextTableToolbar({
  headerRow,
  rtl,
  getTableRect,
  layoutKey,
  onAction,
  onEscape,
  onFocusLeave,
  barRef: outerRef,
}: RichTextTableToolbarProps) {
  const t = useTranslation();
  const { refs, floatingStyles, update } = useAnchoredFloating(NO_RECT, getTableRect, {
    offset: 4,
    placement: rtl ? 'top-end' : 'top-start',
  });
  useLayoutEffect(() => update(), [update, layoutKey]);
  const barRef = useRef<HTMLDivElement | null>(null);
  // While focus is in the bar, Escape is ours (back to the editor): a host
  // Modal / Drawer yields that press.
  const [focusIn, setFocusIn] = useState(false);
  useFloatingSurface(focusIn);
  // Roving tabindex, kept in the DOM (the DropdownMenu trigger clones its child):
  // exactly one item is a Tab stop — the last focused one, else the first.
  const current = useRef(0);
  const items = () => Array.from(barRef.current?.querySelectorAll('button') ?? []);
  useLayoutEffect(() => {
    const all = items();
    all.forEach((b, i) => (b.tabIndex = i === Math.min(current.current, all.length - 1) ? 0 : -1));
  });
  const move = (to: number) => {
    const all = items();
    current.current = (to + all.length) % all.length;
    all.forEach((b, i) => (b.tabIndex = i === current.current ? 0 : -1));
    all[current.current]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // React bubbles the portaled Delete menu's keys here too: those are the menu's.
    if (!barRef.current?.contains(e.target as Node)) return;
    const all = items();
    const i = all.indexOf(e.target as unknown as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      overlayStack.consumeEscape(e.nativeEvent); // a host Modal yields (as the paste chooser)
      onEscape();
      return;
    }
    if (i === -1) return;
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    if (step !== undefined) move(i + step);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(all.length - 1);
    else return;
    e.preventDefault();
  };
  const buttons = useMemo(
    (): { action: TableAction; key: MessageKey; Icon: typeof PanelTop }[] => [
      { action: 'rowAbove', key: 'richTextEditor.tableAddRowAbove', Icon: BetweenHorizontalStart },
      { action: 'rowBelow', key: 'richTextEditor.tableAddRowBelow', Icon: BetweenHorizontalEnd },
      // Physical labels: in RTL "left" is after the column (inline-end).
      {
        action: rtl ? 'colAfter' : 'colBefore',
        key: 'richTextEditor.tableAddColumnLeft',
        Icon: BetweenVerticalStart,
      },
      {
        action: rtl ? 'colBefore' : 'colAfter',
        key: 'richTextEditor.tableAddColumnRight',
        Icon: BetweenVerticalEnd,
      },
    ],
    [rtl],
  );
  return (
    <div
      ref={(el) => {
        barRef.current = el;
        if (outerRef) outerRef.current = el;
        refs.setFloating(el);
      }}
      role="toolbar"
      aria-label={t('richText.table')}
      // The editor reads this to tell "focus moved into the toolbar" from "left".
      data-rte-table-toolbar=""
      className={styles.tableToolbar}
      style={floatingStyles}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        setFocusIn(true);
        const i = items().indexOf(e.target as unknown as HTMLButtonElement);
        if (i !== -1) current.current = i;
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Element | null;
        if (to && e.currentTarget.contains(to)) return;
        setFocusIn(false);
        onFocusLeave(to);
      }}
    >
      {buttons.map(({ action, key, Icon }) => (
        <Button
          key={key}
          size="sm"
          variant="ghost"
          iconOnly
          aria-label={t(key)}
          title={t(key)}
          // Keeps the editor's caret (and focus) across a mouse click.
          onMouseDown={preventSelectionLoss}
          onClick={() => onAction(action)}
        >
          <Icon size={16} aria-hidden="true" />
        </Button>
      ))}
      <Button
        size="sm"
        variant={headerRow ? 'secondary' : 'ghost'}
        iconOnly
        aria-label={t('richTextEditor.tableHeaderRow')}
        title={t('richTextEditor.tableHeaderRow')}
        aria-pressed={headerRow}
        onMouseDown={preventSelectionLoss}
        onClick={() => onAction('toggleHeader')}
      >
        <PanelTop size={16} aria-hidden="true" />
      </Button>
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('richTextEditor.blockDelete')}
            title={t('richTextEditor.blockDelete')}
            onMouseDown={preventSelectionLoss}
          >
            <Trash2 size={16} aria-hidden="true" />
          </Button>
        </DropdownMenu.Trigger>
        {/* Portaled: the marker keeps focus inside the open menu "in the toolbar". */}
        <DropdownMenu.Content data-rte-table-toolbar="" align={rtl ? 'end' : 'start'}>
          <DropdownMenu.Item tone="danger" onSelect={() => onAction('deleteRow')}>
            {t('richTextEditor.tableDeleteRow')}
          </DropdownMenu.Item>
          <DropdownMenu.Item tone="danger" onSelect={() => onAction('deleteColumn')}>
            {t('richTextEditor.tableDeleteColumn')}
          </DropdownMenu.Item>
          <DropdownMenu.Item tone="danger" onSelect={() => onAction('deleteTable')}>
            {t('richTextEditor.tableDelete')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </div>
  );
}
