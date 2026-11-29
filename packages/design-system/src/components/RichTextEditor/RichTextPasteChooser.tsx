// RichTextPasteChooser.tsx — the small toolbar shown under a paragraph a lone URL was
// just pasted into: keep it a Link, or turn it into a Card / Embed (DS-98/105). It
// opens without taking focus (Alt+F10 from the editor moves focus in); a roving
// tabindex makes it one Tab stop, Escape hands focus back. Rendered after the
// editable (not portaled), pinned under the paragraph by Floating UI. Internal.
import { useLayoutEffect, useRef, type KeyboardEvent, type MutableRefObject } from 'react';
import { Button } from '../Button';
import { useTranslation } from '../../i18n';
import { overlayStack, useFloatingSurface } from '../_internal/overlay';
import type { Rect } from './selection';
import { useAnchoredFloating } from './useAnchoredFloating';
import { preventSelectionLoss } from './preventSelectionLoss';
import styles from './RichTextEditor.module.scss';

/** What the pasted URL becomes. */
export type PasteChoice = 'link' | 'card' | 'embed';

export interface RichTextPasteChooserProps {
  /** Offer "Card" (link previews on). */
  card: boolean;
  /** Offer "Embed" (a provider matches the URL). */
  embed: boolean;
  /** Reading direction: arrow keys follow it. */
  rtl: boolean;
  /** Live rect of the pasted paragraph (viewport coords). */
  getAnchorRect: () => Rect | null;
  /** Changes whenever the layout may have shifted (e.g. the doc), to reposition. */
  layoutKey: unknown;
  /** A choice was made (the editor applies it and closes the chooser). */
  onChoose: (choice: PasteChoice) => void;
  /** Escape in the chooser: close it and give focus back to the paragraph. */
  onEscape: () => void;
  /** Focus left the chooser for `to` (the editor closes it unless focus went back). */
  onFocusLeave: (to: Element | null) => void;
  /** It is unmounting with focus inside (closed by an edit, not by the user): refocus. */
  onRemovedWithFocus: () => void;
  /** Receives the chooser element (the editor's Alt+F10 focuses its first item). */
  barRef?: MutableRefObject<HTMLDivElement | null>;
}

const NO_RECT: Rect = { top: 0, left: 0, width: 0, height: 0 };

/** Internal "Link · Card · Embed" chooser after a URL paste in `<RichTextEditor>`. */
export function RichTextPasteChooser({
  card,
  embed,
  rtl,
  getAnchorRect,
  layoutKey,
  onChoose,
  onEscape,
  onFocusLeave,
  onRemovedWithFocus,
  barRef: outerRef,
}: RichTextPasteChooserProps) {
  const t = useTranslation();
  const { refs, floatingStyles, update } = useAnchoredFloating(NO_RECT, getAnchorRect, {
    placement: rtl ? 'bottom-end' : 'bottom-start',
  });
  useLayoutEffect(() => update(), [update, layoutKey]);
  const barRef = useRef<HTMLDivElement | null>(null);
  // A layout cleanup on unmount runs before React removes the DOM, so focus is still here.
  const removed = useRef(onRemovedWithFocus);
  removed.current = onRemovedWithFocus;
  useLayoutEffect(() => {
    const el = barRef.current;
    return () => {
      if (el?.contains(el.ownerDocument.activeElement)) removed.current();
    };
  }, []);
  // Mounted only while shown: the first Escape (in the chooser, or in the editor
  // behind it) is ours, so a host Modal / Drawer yields it.
  useFloatingSurface(true);
  const current = useRef(0);
  const items = () => Array.from(barRef.current?.querySelectorAll('button') ?? []);
  useLayoutEffect(() => {
    items().forEach((b, i) => (b.tabIndex = i === current.current ? 0 : -1));
  });
  const move = (to: number) => {
    const all = items();
    current.current = (to + all.length) % all.length;
    all.forEach((b, i) => (b.tabIndex = i === current.current ? 0 : -1));
    all[current.current]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      overlayStack.consumeEscape(e.nativeEvent);
      onEscape();
      return;
    }
    const all = items();
    const i = all.indexOf(e.target as unknown as HTMLButtonElement);
    if (i === -1) return;
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[e.key];
    if (step !== undefined) move(i + step);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(all.length - 1);
    else return;
    e.preventDefault();
  };
  const choices: { choice: PasteChoice; label: string }[] = [
    { choice: 'link', label: t('richTextEditor.pasteAsLink') },
    ...(card ? [{ choice: 'card' as const, label: t('richTextEditor.pasteAsCard') }] : []),
    ...(embed ? [{ choice: 'embed' as const, label: t('richTextEditor.pasteAsEmbed') }] : []),
  ];
  return (
    <div
      ref={(el) => {
        barRef.current = el;
        if (outerRef) outerRef.current = el;
        refs.setFloating(el);
      }}
      role="toolbar"
      aria-label={t('richTextEditor.pasteOptions')}
      // The editor reads this to tell "focus moved into the chooser" from "left".
      data-rte-paste-chooser=""
      className={styles.pasteChooser}
      style={floatingStyles}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const i = items().indexOf(e.target as unknown as HTMLButtonElement);
        if (i !== -1) current.current = i;
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Element | null;
        if (to && e.currentTarget.contains(to)) return;
        onFocusLeave(to);
      }}
    >
      {choices.map(({ choice, label }) => (
        <Button
          key={choice}
          size="sm"
          variant="ghost"
          // Keeps the editor's caret (and focus) across a mouse click.
          onMouseDown={preventSelectionLoss}
          onClick={() => onChoose(choice)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
