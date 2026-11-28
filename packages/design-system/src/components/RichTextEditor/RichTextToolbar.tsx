import { memo, useRef, type ReactElement, type ReactNode } from 'react';
import type { BlockType, MarkType } from '../RichText/engine/model';
import { Button } from '../Button';
import { DropdownMenu } from '../DropdownMenu';
import { EmojiPickerPopover } from '../EmojiPicker';
import { Popover } from '../Popover';
import { useTranslation } from '../../i18n';
import { RichTextColorMenu } from './RichTextColorMenu';
import { preventSelectionLoss } from './preventSelectionLoss';
import type { ActiveColors } from './commands';
import {
  BoldIcon,
  ItalicIcon,
  UnderlineIcon,
  StrikeIcon,
  CodeIcon,
  BulletListIcon,
  OrderedListIcon,
  ChecklistIcon,
  LinkIcon,
  UndoIcon,
  RedoIcon,
  AttachFileIcon,
  SmileIcon,
  TextColorIcon,
  HighlightIcon,
} from './icons';
import styles from './RichTextEditor.module.scss';

/** The list block types the toolbar's list toggles switch between. */
type ListType = 'bullet_item' | 'ordered_item' | 'checklist_item';

/** The block type (+ optional heading level) the toolbar reflects/selects. */
export type BlockChoice = { type: BlockType; level?: 1 | 2 | 3 };

export interface RichTextToolbarProps {
  /** Mark types active across the current selection (drives the pressed state). */
  activeMarks: MarkType[];
  /** Active color key per type, to ring the current badge in the color menu. */
  colors: ActiveColors;
  /** Set a text/highlight color (palette key) — or clear (`null`) — for the selection. */
  onSetColor: (type: 'textColor' | 'bgColor', key: string | null) => void;
  /** The block type spanning the selection, or `null` when it's mixed. */
  block: BlockChoice | null;
  /** Disable every control (e.g. when the editor is read-only). */
  disabled?: boolean;
  /** Toggle a mark over the current selection. */
  onToggleMark: (type: MarkType) => void;
  /**
   * Set the block type of every block in the selection. With the caret in a
   * toggle summary only `paragraph` is offered; the editor unwraps the toggle.
   */
  onSetBlock: (choice: BlockChoice) => void;
  /** Container types the block dropdown offers ("Callout", "Toggle", "Table"); all off by default. */
  containers?: { callout?: boolean; toggle?: boolean; table?: boolean };
  /** Wrap the selection in a new container (the block dropdown's "Callout" / "Toggle"). */
  onWrap?: (type: 'callout' | 'toggle') => void;
  /** Insert a 3 × 3 table at the selection (the block dropdown's "Table" item, with `containers.table`). */
  onInsertTable?: () => void;
  /** Insert a divider at the selection (the block dropdown's "Divider" item). */
  onInsertDivider: () => void;
  /** Toggle the selected blocks into/out of a bullet, numbered or checklist list. */
  onToggleList: (listType: ListType) => void;
  /** Whether the current selection sits inside a link (drives the Link button's pressed state). */
  linkActive?: boolean;
  /** Open the link editor for the current selection. */
  onOpenLink: () => void;
  /** Whether an undo step is available (drives the Undo button's enabled state). */
  canUndo?: boolean;
  /** Whether a redo step is available. */
  canRedo?: boolean;
  /** Undo the last change. */
  onUndo: () => void;
  /** Redo the last undone change. */
  onRedo: () => void;
  /**
   * When set, renders an upload button that opens the editor's file picker. The
   * `<input type="file">` itself lives in the EDITOR, not here: this bar unmounts
   * on blur under `toolbar="auto"`, which would detach a pending picker's input
   * and silently drop the user's pick.
   */
  onPickFiles?: () => void;
  /**
   * Fired with `true` while ANY of this bar's own popovers (block type, emoji,
   * text/highlight color) is open. `toolbar="auto"` unmounts the bar when the
   * editable blurs — and every one of those popovers blurs it by opening, which
   * destroyed the popover along with the bar. The editor keeps the bar mounted
   * while this is true.
   */
  onOverlayOpenChange?: (open: boolean) => void;
  /** Insert an emoji at the caret. */
  onInsertEmoji: (emoji: string) => void;
  /** Rendered last in the row (the shared-editing sync status). */
  trailing?: ReactNode;
}

const MARKS: {
  type: MarkType;
  Icon: () => ReactElement;
  key: 'bold' | 'italic' | 'underline' | 'strike' | 'inlineCode';
}[] = [
  { type: 'bold', Icon: BoldIcon, key: 'bold' },
  { type: 'italic', Icon: ItalicIcon, key: 'italic' },
  { type: 'underline', Icon: UnderlineIcon, key: 'underline' },
  { type: 'strike', Icon: StrikeIcon, key: 'strike' },
  { type: 'code', Icon: CodeIcon, key: 'inlineCode' },
];

/**
 * Internal presentational toolbar for `<RichTextEditor toolbar>`. It owns no
 * state: the editor derives the active marks + current block from its selection
 * and passes them down, and routes the dispatch callbacks back through the same
 * commit path the keyboard uses. Renders a block-type dropdown, mark toggle
 * buttons, and list toggles inside a `role="toolbar"` container.
 *
 * @example
 * <RichTextToolbar
 *   activeMarks={['bold']}
 *   block={{ type: 'heading', level: 2 }}
 *   onToggleMark={(type) => …}
 *   onSetBlock={(choice) => …}
 *   onToggleList={(listType) => …}
 * />
 */
function RichTextToolbarImpl({
  activeMarks,
  colors,
  onSetColor,
  block,
  disabled,
  onToggleMark,
  onSetBlock,
  containers = {},
  onWrap,
  onInsertTable,
  onInsertDivider,
  onToggleList,
  linkActive = false,
  onOpenLink,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onPickFiles,
  onOverlayOpenChange,
  onInsertEmoji,
  trailing,
}: RichTextToolbarProps) {
  const t = useTranslation();
  // Inline code excludes the other formatting marks and colours (CODE_EXCLUDED_MARKS):
  // where the selection is entirely code their buttons are no-ops, so disable them.
  const inCode = activeMarks.includes('code');

  // Aggregate the open state of every popover in this bar into the single flag
  // the editor reads. Tracked as a set, not a counter, so a popover reporting
  // the same state twice can't leave the bar pinned open. Each popover stays
  // UNCONTROLLED — `onOpenChange` fires alongside its own state, so this only
  // observes. Any popover added here must register the same way; the
  // "keeps the bar mounted" test iterates all of them.
  const openPopovers = useRef(new Set<string>());
  const trackOpen = (key: string) => (open: boolean) => {
    const set = openPopovers.current;
    if (open) set.add(key);
    else set.delete(key);
    onOverlayOpenChange?.(set.size > 0);
  };

  const blockLabel = (() => {
    if (!block) return t('richTextEditor.mixed');
    switch (block.type) {
      case 'heading':
        return t(`richTextEditor.heading${block.level ?? 1}` as 'richTextEditor.heading1');
      case 'blockquote':
        return t('richTextEditor.blockquote');
      case 'code_block':
        return t('richTextEditor.codeBlock');
      case 'toggle':
        return t('richTextEditor.toggle');
      case 'bullet_item':
      case 'ordered_item':
      case 'checklist_item':
      case 'paragraph':
      default:
        return t('richTextEditor.paragraph');
    }
  })();

  const isList = (lt: ListType) => block?.type === lt;
  // A toggle summary is never retyped (its body would be orphaned): "Paragraph"
  // unwraps it (the editor routes that choice), the other types are disabled.
  const inToggle = block?.type === 'toggle';

  return (
    <div className={styles.toolbar} role="toolbar" aria-label={t('richTextEditor.toolbar')}>
      <Button
        size="sm"
        variant="ghost"
        iconOnly
        aria-label={t('richTextEditor.undo')}
        disabled={disabled || !canUndo}
        // preventSelectionLoss (see its JSDoc) keeps the editor's DOM selection
        // live across the click for every toolbar control below.
        onMouseDown={preventSelectionLoss}
        onClick={onUndo}
      >
        <UndoIcon />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        iconOnly
        aria-label={t('richTextEditor.redo')}
        disabled={disabled || !canRedo}
        onMouseDown={preventSelectionLoss}
        onClick={onRedo}
      >
        <RedoIcon />
      </Button>
      <span className={styles.toolbarSep} aria-hidden="true" />
      <DropdownMenu onOpenChange={trackOpen('blockType')}>
        <DropdownMenu.Trigger>
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            aria-label={t('richTextEditor.blockType')}
          >
            {blockLabel}
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => onSetBlock({ type: 'paragraph' })}>
            {t('richTextEditor.paragraph')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={inToggle}
            onSelect={() => onSetBlock({ type: 'heading', level: 1 })}
          >
            {t('richTextEditor.heading1')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={inToggle}
            onSelect={() => onSetBlock({ type: 'heading', level: 2 })}
          >
            {t('richTextEditor.heading2')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={inToggle}
            onSelect={() => onSetBlock({ type: 'heading', level: 3 })}
          >
            {t('richTextEditor.heading3')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={inToggle}
            onSelect={() => onSetBlock({ type: 'blockquote' })}
          >
            {t('richTextEditor.blockquote')}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            disabled={inToggle}
            onSelect={() => onSetBlock({ type: 'code_block' })}
          >
            {t('richTextEditor.codeBlock')}
          </DropdownMenu.Item>
          {containers.callout && (
            <DropdownMenu.Item onSelect={() => onWrap?.('callout')}>
              {t('richTextEditor.callout')}
            </DropdownMenu.Item>
          )}
          {containers.toggle && (
            <DropdownMenu.Item onSelect={() => onWrap?.('toggle')}>
              {t('richTextEditor.toggle')}
            </DropdownMenu.Item>
          )}
          {containers.table && (
            <DropdownMenu.Item onSelect={() => onInsertTable?.()}>
              {t('richText.table')}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={onInsertDivider}>
            {t('richTextEditor.divider')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>

      <span className={styles.toolbarSep} aria-hidden="true" />

      {MARKS.map(({ type, Icon, key }) => {
        const active = activeMarks.includes(type);
        return (
          <Button
            key={type}
            size="sm"
            variant={active ? 'secondary' : 'ghost'}
            iconOnly
            aria-label={t(`richTextEditor.${key}`)}
            aria-pressed={active}
            disabled={disabled || (inCode && type !== 'code')}
            onMouseDown={preventSelectionLoss}
            onClick={() => onToggleMark(type)}
          >
            <Icon />
          </Button>
        );
      })}

      <Button
        size="sm"
        variant={linkActive ? 'secondary' : 'ghost'}
        iconOnly
        aria-label={t('richTextEditor.link')}
        aria-pressed={linkActive}
        disabled={disabled}
        onMouseDown={preventSelectionLoss}
        onClick={onOpenLink}
      >
        <LinkIcon />
      </Button>

      <EmojiPickerPopover
        trigger={
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('richTextEditor.emoji')}
            disabled={disabled}
            onMouseDown={preventSelectionLoss}
          >
            <SmileIcon />
          </Button>
        }
        onSelect={onInsertEmoji}
        onOpenChange={trackOpen('emoji')}
      />

      <Popover onOpenChange={trackOpen('textColor')}>
        <Popover.Trigger>
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('richTextEditor.textColor')}
            disabled={disabled || inCode}
            onMouseDown={preventSelectionLoss}
          >
            <TextColorIcon />
          </Button>
        </Popover.Trigger>
        <Popover.Content>
          <RichTextColorMenu
            type="textColor"
            active={colors.textColor}
            onPick={(key) => onSetColor('textColor', key)}
          />
        </Popover.Content>
      </Popover>

      <Popover onOpenChange={trackOpen('bgColor')}>
        <Popover.Trigger>
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('richTextEditor.highlight')}
            disabled={disabled || inCode}
            onMouseDown={preventSelectionLoss}
          >
            <HighlightIcon />
          </Button>
        </Popover.Trigger>
        <Popover.Content>
          <RichTextColorMenu
            type="bgColor"
            active={colors.bgColor}
            onPick={(key) => onSetColor('bgColor', key)}
          />
        </Popover.Content>
      </Popover>

      <span className={styles.toolbarSep} aria-hidden="true" />

      <Button
        size="sm"
        variant={isList('bullet_item') ? 'secondary' : 'ghost'}
        iconOnly
        aria-label={t('richTextEditor.bulletList')}
        aria-pressed={isList('bullet_item')}
        disabled={disabled}
        onMouseDown={preventSelectionLoss}
        onClick={() => onToggleList('bullet_item')}
      >
        <BulletListIcon />
      </Button>
      <Button
        size="sm"
        variant={isList('ordered_item') ? 'secondary' : 'ghost'}
        iconOnly
        aria-label={t('richTextEditor.orderedList')}
        aria-pressed={isList('ordered_item')}
        disabled={disabled}
        onMouseDown={preventSelectionLoss}
        onClick={() => onToggleList('ordered_item')}
      >
        <OrderedListIcon />
      </Button>
      <Button
        size="sm"
        variant={isList('checklist_item') ? 'secondary' : 'ghost'}
        iconOnly
        aria-label={t('richTextEditor.checklist')}
        aria-pressed={isList('checklist_item')}
        disabled={disabled}
        onMouseDown={preventSelectionLoss}
        onClick={() => onToggleList('checklist_item')}
      >
        <ChecklistIcon />
      </Button>

      {onPickFiles && (
        <>
          <span className={styles.toolbarSep} aria-hidden="true" />
          <Button
            size="sm"
            variant="ghost"
            iconOnly
            aria-label={t('richTextEditor.upload')}
            disabled={disabled}
            onMouseDown={preventSelectionLoss}
            onClick={onPickFiles}
          >
            <AttachFileIcon />
          </Button>
        </>
      )}
      {trailing}
    </div>
  );
}

// The editor re-derives `activeMarks` / `colors` / `block` on every keystroke, so
// they arrive as fresh objects with identical content. Compare those three by
// value and everything else by identity, so typing doesn't re-render the bar.
function sameToolbarProps(a: RichTextToolbarProps, b: RichTextToolbarProps): boolean {
  for (const key of Object.keys({ ...a, ...b }) as (keyof RichTextToolbarProps)[]) {
    if (key === 'activeMarks') {
      if (a.activeMarks.join() !== b.activeMarks.join()) return false;
    } else if (key === 'colors') {
      if (a.colors.textColor !== b.colors.textColor || a.colors.bgColor !== b.colors.bgColor)
        return false;
    } else if (key === 'block') {
      if (a.block?.type !== b.block?.type || a.block?.level !== b.block?.level) return false;
    } else if (a[key] !== b[key]) return false;
  }
  return true;
}

export const RichTextToolbar = memo(RichTextToolbarImpl, sameToolbarProps);
