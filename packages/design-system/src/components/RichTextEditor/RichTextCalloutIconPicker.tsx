// RichTextCalloutIconPicker.tsx — floating emoji picker for a callout's icon,
// opened from the ⠿ block menu's "Icon…". Internal + presentational: the editor
// owns the model. Same portal + virtual-anchor + Esc/pointerdown-outside pattern
// as RichTextAttachmentConfig (a menu-embedded picker would lose its search and
// grid keys to the menu's own keyboard handling).
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { overlayStack, useFloatingSurface } from '../_internal/overlay';
import { Button } from '../Button';
import { EmojiPicker } from '../EmojiPicker';
import { Stack } from '../Stack';
import { useTranslation } from '../../i18n';
import type { Rect } from './selection';
import { useAnchoredFloating } from './useAnchoredFloating';
import { useDismissOnOutsidePointerDown } from './useDismissOnOutsidePointerDown';
import styles from './RichTextEditor.module.scss';

export interface RichTextCalloutIconPickerProps {
  /** Whether the callout has an icon now (shows "Remove icon"). */
  hasIcon: boolean;
  /** Live rect of the callout (viewport coords). */
  getAnchorRect: () => Rect | null;
  /** Pick an emoji, or `undefined` to remove the icon. */
  onSelect: (icon: string | undefined) => void;
  /** Close without a change (Escape / pointerdown outside). */
  onClose: () => void;
}

const NO_RECT: Rect = { top: 0, left: 0, width: 0, height: 0 };

/** Internal callout icon picker for `<RichTextEditor>`; mounted only while open. */
export function RichTextCalloutIconPicker({
  hasIcon,
  getAnchorRect,
  onSelect,
  onClose,
}: RichTextCalloutIconPickerProps) {
  // Registered as a floating surface so a host Modal yields Escape to it.
  useFloatingSurface(true);
  const t = useTranslation();
  const popRef = useRef<HTMLDivElement | null>(null);
  const { refs, floatingStyles } = useAnchoredFloating(NO_RECT, getAnchorRect);
  useDismissOnOutsidePointerDown(popRef, onClose);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      overlayStack.consumeEscape(e);
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Focus moves into the picker (its search field) on open.
  useEffect(() => {
    popRef.current?.querySelector<HTMLElement>('input, button')?.focus();
  }, []);

  return createPortal(
    <div
      ref={(node) => {
        popRef.current = node;
        refs.setFloating(node);
      }}
      className={styles.configPopover}
      style={floatingStyles}
      role="group"
      data-rte-overlay=""
      aria-label={t('richTextEditor.calloutIcon')}
    >
      <Stack gap="sm">
        <EmojiPicker onSelect={(emoji) => onSelect(emoji)} />
        {hasIcon && (
          <Button size="sm" variant="ghost" onClick={() => onSelect(undefined)}>
            {t('richTextEditor.removeIcon')}
          </Button>
        )}
      </Stack>
    </div>,
    document.body,
  );
}
