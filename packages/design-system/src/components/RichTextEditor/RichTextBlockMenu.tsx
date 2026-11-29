// RichTextBlockMenu.tsx — internal block actions menu (DropdownMenu wrapper). The
// `⠿` handle is the trigger; open is controlled by the editor so a keyboard
// Shift+F10 can open the SAME menu anchored to the active block's handle.
import { forwardRef, useEffect, useState } from 'react';
import { Button } from '../Button';
import { DropdownMenu } from '../DropdownMenu';
import { useTranslation } from '../../i18n';
import type { MessageKey } from '../../i18n/messages';
import type { BlockChoice } from './RichTextToolbar';
import type { BlockType, CalloutTone } from '../RichText/engine/model';
import { isContainer } from '../RichText/engine/containers';
import { RichTextColorMenu } from './RichTextColorMenu';
import { preventSelectionLoss } from './preventSelectionLoss';
import { GripIcon } from './icons';
import styles from './RichTextEditor.module.scss';

/** Link ↔ card ↔ embed conversions offered for the block (DS-98/105). */
export type MediaAction = 'showAsCard' | 'embed' | 'showAsLink' | 'refreshPreview';

export type BlockAction = 'duplicate' | 'moveUp' | 'moveDown' | 'delete' | MediaAction;

const MEDIA_LABEL: Record<MediaAction, MessageKey> = {
  showAsCard: 'richTextEditor.showAsCard',
  embed: 'richTextEditor.embed',
  showAsLink: 'richTextEditor.showAsLink',
  refreshPreview: 'richTextEditor.refreshPreview',
};

/** The block menu's editor-bound entries (container actions, link/card/embed conversions), each already bound to its block / container. */
export interface RichTextBlockContainerMenu {
  /** Container types "Turn into" may wrap the block in (`table`: an "Insert table below" item). All off by default. */
  containers?: { callout?: boolean; toggle?: boolean; table?: boolean };
  /** "Insert table below" (shown with `containers.table`). */
  onInsertTable?: () => void;
  /** When set, an "Unwrap" item lifts the nearest container's blocks out. */
  onUnwrap?: () => void;
  /** Tone of the nearest callout (checks its "Tone ▸" radio item). */
  calloutTone?: CalloutTone;
  /** When set, a "Tone ▸" submenu sets the nearest callout's tone. */
  onCalloutTone?: (tone: CalloutTone) => void;
  /** When set, an "Icon…" item opens the nearest callout's emoji picker. */
  onCalloutIcon?: () => void;
  /** Link/card/embed conversions that apply to the block, in menu order (fired via `onAction`). */
  mediaActions?: readonly MediaAction[];
}

const TONES: { tone: CalloutTone; key: MessageKey }[] = [
  { tone: 'info', key: 'richTextEditor.toneInfo' },
  { tone: 'success', key: 'richTextEditor.toneSuccess' },
  { tone: 'warning', key: 'richTextEditor.toneWarning' },
  { tone: 'danger', key: 'richTextEditor.toneDanger' },
  { tone: 'neutral', key: 'richTextEditor.toneNeutral' },
];

export interface RichTextBlockMenuProps extends RichTextBlockContainerMenu {
  /** Controlled open state of the menu. */
  open: boolean;
  /** Fired when the menu wants to open/close. */
  onOpenChange: (open: boolean) => void;
  /** Fired for the flat actions (duplicate / move / delete). */
  onAction: (action: BlockAction) => void;
  /** Fired for a "Turn into" choice. */
  onTurnInto: (choice: BlockChoice) => void;
  /** Fired for "Insert divider below". */
  onInsertDivider: () => void;
  /** When set, a Configure item appears at the top of the menu (e.g. attachment
   *  settings). Omit for blocks with nothing to configure. */
  onConfigure?: () => void;
  /** When set, two color submenus (Text color + Highlight) for the whole block are added. */
  onColor?: (type: 'textColor' | 'bgColor', key: string | null) => void;
  /** Type of the block the menu targets. "Turn into" is hidden for void blocks
   *  (`attachment`, `divider`, `linkCard`, `embed`) — they hold no text to convert — and for a
   *  container (a toggle summary): retyping one would orphan its body. */
  blockType?: BlockType;
}

/**
 * Internal: the `⠿` block-actions handle and its menu. The handle is the
 * DropdownMenu trigger and is `tabIndex={-1}` (not a tab stop — keyboard users
 * open it via Shift+F10 in the editor). "Turn into" reuses the block-type labels
 * and is omitted for void (attachment / divider) blocks.
 */
export const RichTextBlockMenu = forwardRef<HTMLButtonElement, RichTextBlockMenuProps>(
  function RichTextBlockMenu(
    {
      open,
      onOpenChange,
      onAction,
      onTurnInto,
      onInsertDivider,
      onConfigure,
      onColor,
      blockType,
      containers = {},
      onInsertTable,
      onUnwrap,
      calloutTone,
      onCalloutTone,
      onCalloutIcon,
      mediaActions,
    },
    ref,
  ) {
    const t = useTranslation();
    // Which color submenu is open. Controlled so picking a color can collapse the
    // submenu (back to the still-open main menu) instead of leaving the palette up.
    const [openColorSub, setOpenColorSub] = useState<'textColor' | 'bgColor' | null>(null);
    // Reset when the whole menu closes so it doesn't reopen a palette next time.
    useEffect(() => {
      if (!open) setOpenColorSub(null);
    }, [open]);
    const colorSubProps = (which: 'textColor' | 'bgColor') => ({
      open: openColorSub === which,
      onOpenChange: (next: boolean) =>
        setOpenColorSub((prev) => (next ? which : prev === which ? null : prev)),
    });
    return (
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenu.Trigger>
          <Button
            ref={ref}
            size="sm"
            variant="ghost"
            iconOnly
            tabIndex={-1}
            aria-label={t('richTextEditor.blockActions')}
            className={styles.gutterButton}
            onMouseDown={preventSelectionLoss}
          >
            <GripIcon />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content side="bottom" align="start">
          {onConfigure && (
            <DropdownMenu.Item onSelect={onConfigure}>
              {t('richTextEditor.attachmentConfigure')}
            </DropdownMenu.Item>
          )}
          {onColor && (
            <>
              <DropdownMenu.Sub {...colorSubProps('textColor')}>
                <DropdownMenu.SubTrigger>{t('richTextEditor.textColor')}</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  {/* The block menu doesn't reflect an active color — omit `active`. The
                      badges are plain buttons (pointer-first), not registered menu items.
                      Picking one collapses this submenu but leaves the main menu open. */}
                  <RichTextColorMenu
                    type="textColor"
                    onPick={(key) => {
                      onColor('textColor', key);
                      setOpenColorSub(null);
                    }}
                  />
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
              <DropdownMenu.Sub {...colorSubProps('bgColor')}>
                <DropdownMenu.SubTrigger>{t('richTextEditor.highlight')}</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  <RichTextColorMenu
                    type="bgColor"
                    onPick={(key) => {
                      onColor('bgColor', key);
                      setOpenColorSub(null);
                    }}
                  />
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            </>
          )}
          {mediaActions?.map((a) => (
            <DropdownMenu.Item key={a} onSelect={() => onAction(a)}>
              {t(MEDIA_LABEL[a])}
            </DropdownMenu.Item>
          ))}
          {blockType !== 'attachment' &&
            blockType !== 'divider' &&
            blockType !== 'linkCard' &&
            blockType !== 'embed' &&
            !(blockType && isContainer({ type: blockType })) && (
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>
                  {t('richTextEditor.blockTurnInto')}
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'paragraph' })}>
                    {t('richTextEditor.paragraph')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'heading', level: 1 })}>
                    {t('richTextEditor.heading1')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'heading', level: 2 })}>
                    {t('richTextEditor.heading2')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'heading', level: 3 })}>
                    {t('richTextEditor.heading3')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'bullet_item' })}>
                    {t('richTextEditor.bulletList')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'ordered_item' })}>
                    {t('richTextEditor.orderedList')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'checklist_item' })}>
                    {t('richTextEditor.checklist')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'blockquote' })}>
                    {t('richTextEditor.blockquote')}
                  </DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'code_block' })}>
                    {t('richTextEditor.codeBlock')}
                  </DropdownMenu.Item>
                  {containers.callout && (
                    <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'callout' })}>
                      {t('richTextEditor.callout')}
                    </DropdownMenu.Item>
                  )}
                  {containers.toggle && (
                    <DropdownMenu.Item onSelect={() => onTurnInto({ type: 'toggle' })}>
                      {t('richTextEditor.toggle')}
                    </DropdownMenu.Item>
                  )}
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            )}
          {onCalloutTone && (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger>{t('richTextEditor.calloutTone')}</DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                <DropdownMenu.RadioGroup
                  value={calloutTone ?? 'info'}
                  onValueChange={(v) => onCalloutTone(v as CalloutTone)}
                >
                  {TONES.map(({ tone, key }) => (
                    <DropdownMenu.RadioItem key={tone} value={tone}>
                      {t(key)}
                    </DropdownMenu.RadioItem>
                  ))}
                </DropdownMenu.RadioGroup>
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          )}
          {onCalloutIcon && (
            <DropdownMenu.Item onSelect={onCalloutIcon}>
              {t('richTextEditor.calloutIcon')}
            </DropdownMenu.Item>
          )}
          {onUnwrap && (
            <DropdownMenu.Item onSelect={onUnwrap}>{t('richTextEditor.unwrap')}</DropdownMenu.Item>
          )}
          <DropdownMenu.Item onSelect={onInsertDivider}>
            {t('richTextEditor.blockInsertDivider')}
          </DropdownMenu.Item>
          {containers.table && onInsertTable && (
            <DropdownMenu.Item onSelect={onInsertTable}>
              {t('richTextEditor.blockInsertTable')}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator />
          <DropdownMenu.Item shortcut="⌘D" onSelect={() => onAction('duplicate')}>
            {t('richTextEditor.blockDuplicate')}
          </DropdownMenu.Item>
          <DropdownMenu.Item shortcut="⌘⇧↑" onSelect={() => onAction('moveUp')}>
            {t('richTextEditor.blockMoveUp')}
          </DropdownMenu.Item>
          <DropdownMenu.Item shortcut="⌘⇧↓" onSelect={() => onAction('moveDown')}>
            {t('richTextEditor.blockMoveDown')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item tone="danger" onSelect={() => onAction('delete')}>
            {t('richTextEditor.blockDelete')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    );
  },
);
