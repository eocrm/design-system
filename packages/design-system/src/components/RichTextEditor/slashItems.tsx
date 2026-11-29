// slashItems.tsx — public slash-menu types, the default items, filtering, and the
// pure "run an item" transform the editor commits as ONE undo step.
import type { ReactNode } from 'react';
import type { MessageKey } from '../../i18n/messages';
import { isVoidBlock } from '../RichText/engine/attachment';
import { degradeMedia } from '../RichText/engine/media';
import { isListItem } from '../RichText/engine/listDepths';
import {
  createBlock,
  nextId,
  type Block,
  type BlockType,
  type RichDoc,
} from '../RichText/engine/model';
import { blockLength, findBlockIndex } from '../RichText/engine/position';
import { deleteRange, setBlockType } from '../RichText/engine/transforms';
import {
  bodyOf,
  capContainerDepth,
  degradeContainers,
  isContainer,
  liftTables,
  outermostTable,
  resolveTree,
  subtreeEnd,
  withBody,
  withParent,
} from '../RichText/engine/containers';
import { createTable } from '../RichText/engine/table';
import { runWrap } from './commands';
import {
  AttachFileIcon,
  BulletListIcon,
  CalloutIcon,
  ChecklistIcon,
  CodeIcon,
  DividerIcon,
  ImageIcon,
  OrderedListIcon,
  QuoteIcon,
  TableIcon,
  ToggleIcon,
} from './icons';
import styles from './RichTextEditor.module.scss';

/** Slash-menu section an item is listed under, in this order: Text, Lists, Media, Advanced. */
export type SlashGroup = 'text' | 'lists' | 'media' | 'advanced';

/** One entry in the `slashMenu`. */
export interface SlashItem {
  /** Stable, unique id (React key; defaults use `paragraph`, `heading1`…`heading3`, `quote`, `code`, `bullet`, `numbered`, `checklist`, `divider`, `image`, `file`, and `callout` / `toggle` / `table` when enabled). */
  id: string;
  /** Section the item is listed under. */
  group: SlashGroup;
  /** Visible name; also matched by the filter. Pass a translated string. */
  label: string;
  /** Short muted description under the name. */
  hint?: string;
  /** Decorative icon (hidden from assistive tech). */
  icon?: ReactNode;
  /** Extra filter terms (e.g. `['h2']`). */
  keywords?: string[];
  /** Synchronous action. Everything it does through `api`, plus removing the typed `/query`, is one undo step. */
  run: (api: SlashApi) => void;
}

/** What a `SlashItem.run` can do to the document. */
export interface SlashApi {
  /** Block holding the `/`, already stripped of `/query`. */
  blockId: string;
  /**
   * Convert that block, like the block menu's "Turn into". Void targets (divider,
   * attachment) are refused; a `callout` / `toggle` target wraps the block, and
   * a `table` target inserts a 3 × 3 table with a header row (replacing the
   * block when it is empty; inside a table cell, after the table) — each only
   * when that type is enabled. A container itself is never converted.
   */
  turnInto(change: { type: BlockType; level?: 1 | 2 | 3 }): void;
  /**
   * Insert blocks after it (after its body, for a toggle summary); if it is an
   * empty text block, it is replaced. Ids are reassigned via createBlockId, and
   * `parent` refs between the inserted blocks follow them; the rest join the
   * block's container (or table cell), if any. Inside a table cell, an inserted
   * table is flattened to its cells' text (no table in a table). A container type the editor hasn't enabled
   * (`blocks` prop), or one that would nest deeper than 16, degrades to its
   * text, like a paste. A later call inserts after the previous call's blocks
   * (after a container's whole body, never inside it).
   */
  insertBlocks(blocks: Block[]): void;
  /** Open the editor's upload picker (only when `upload` is set). */
  openUpload(kind: 'image' | 'file'): void;
}

/** The object form of the `slashMenu` prop. */
export interface RichTextSlashMenuOption {
  /** Build the item list from the defaults: filter, reorder or append your own (e.g. templates). */
  items?: (defaults: SlashItem[]) => SlashItem[];
}

const GROUP_ORDER: SlashGroup[] = ['text', 'lists', 'media', 'advanced'];

/** Case-insensitive substring match on label + keywords; result sorted (stably) by group. */
export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = query.toLowerCase();
  return items
    .filter((i) => [i.label, ...(i.keywords ?? [])].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}

type Translate = (key: MessageKey) => string;

const glyph = (text: string) => (
  <span className={styles.slashGlyph} aria-hidden="true">
    {text}
  </span>
);

/**
 * The built-in items; `image`/`file` only when the editor has `upload`,
 * `callout`/`toggle`/`table` only when enabled in `containers` (the editor's `blocks`).
 */
export function defaultSlashItems({
  t,
  hasUpload,
  containers = {},
}: {
  t: Translate;
  hasUpload: boolean;
  containers?: { callout?: boolean; toggle?: boolean; table?: boolean };
}): SlashItem[] {
  const turn = (type: BlockType, level?: 1 | 2 | 3) => (api: SlashApi) =>
    api.turnInto({ type, level });
  const items: SlashItem[] = [
    {
      id: 'paragraph',
      group: 'text',
      label: t('richTextEditor.paragraph'),
      hint: t('richTextEditor.slashParagraphHint'),
      icon: glyph('T'),
      keywords: ['text', 'p'],
      run: turn('paragraph'),
    },
    ...([1, 2, 3] as const).map(
      (level): SlashItem => ({
        id: `heading${level}`,
        group: 'text',
        label: t(`richTextEditor.heading${level}`),
        hint: t(`richTextEditor.slashHeading${level}Hint`),
        icon: glyph(`H${level}`),
        keywords: [`h${level}`, 'title'],
        run: turn('heading', level),
      }),
    ),
    {
      id: 'quote',
      group: 'text',
      label: t('richTextEditor.blockquote'),
      hint: t('richTextEditor.slashQuoteHint'),
      icon: <QuoteIcon />,
      keywords: ['blockquote'],
      run: turn('blockquote'),
    },
    {
      id: 'code',
      group: 'advanced',
      label: t('richTextEditor.codeBlock'),
      hint: t('richTextEditor.slashCodeHint'),
      icon: <CodeIcon />,
      keywords: ['pre'],
      run: turn('code_block'),
    },
    {
      id: 'bullet',
      group: 'lists',
      label: t('richTextEditor.bulletList'),
      hint: t('richTextEditor.slashBulletHint'),
      icon: <BulletListIcon />,
      keywords: ['ul', 'unordered'],
      run: turn('bullet_item'),
    },
    {
      id: 'numbered',
      group: 'lists',
      label: t('richTextEditor.orderedList'),
      hint: t('richTextEditor.slashNumberedHint'),
      icon: <OrderedListIcon />,
      keywords: ['ol', 'ordered'],
      run: turn('ordered_item'),
    },
    {
      id: 'checklist',
      group: 'lists',
      label: t('richTextEditor.checklist'),
      hint: t('richTextEditor.slashChecklistHint'),
      icon: <ChecklistIcon />,
      keywords: ['todo', 'task'],
      run: turn('checklist_item'),
    },
    {
      id: 'divider',
      group: 'advanced',
      label: t('richTextEditor.divider'),
      hint: t('richTextEditor.slashDividerHint'),
      icon: <DividerIcon />,
      keywords: ['hr', 'rule', 'separator'],
      run: (api) => api.insertBlocks([createBlock('divider')]),
    },
  ];
  if (containers.callout)
    items.push({
      id: 'callout',
      group: 'advanced',
      label: t('richTextEditor.callout'),
      hint: t('richTextEditor.slashCalloutHint'),
      icon: <CalloutIcon />,
      keywords: ['note', 'alert', 'aside'],
      run: turn('callout'),
    });
  if (containers.toggle)
    items.push({
      id: 'toggle',
      group: 'advanced',
      label: t('richTextEditor.toggle'),
      hint: t('richTextEditor.slashToggleHint'),
      icon: <ToggleIcon />,
      keywords: ['collapse', 'details', 'expand'],
      run: turn('toggle'),
    });
  if (containers.table)
    items.push({
      id: 'table',
      group: 'advanced',
      label: t('richText.table'),
      hint: t('richTextEditor.slashTableHint'),
      icon: <TableIcon />,
      keywords: ['grid', 'columns', 'rows'],
      run: turn('table'),
    });
  if (hasUpload) {
    items.push(
      {
        id: 'image',
        group: 'media',
        label: t('richTextEditor.slashImage'),
        hint: t('richTextEditor.slashImageHint'),
        icon: <ImageIcon />,
        keywords: ['picture', 'photo'],
        run: (api) => api.openUpload('image'),
      },
      {
        id: 'file',
        group: 'media',
        label: t('richTextEditor.slashFile'),
        hint: t('richTextEditor.slashFileHint'),
        icon: <AttachFileIcon />,
        keywords: ['attachment', 'upload'],
        run: (api) => api.openUpload('file'),
      },
    );
  }
  return items;
}

/**
 * Strip `/query` (`from`..`to` in `blockId`) and run `item` against the result.
 * `ctx.enabled` gates `turnInto` a container type (the editor's `blocks`).
 * Inserted cards / embeds whose feature is off degrade to a link paragraph.
 * Returns the edit to commit (one undo step) and any upload kind `run` asked for —
 * the caller opens the picker after committing.
 */
export function applySlashItem(
  doc: RichDoc,
  ctx: {
    blockId: string;
    from: number;
    to: number;
    enabled?: {
      callout?: boolean;
      toggle?: boolean;
      table?: boolean;
      linkCard?: boolean;
      embed?: boolean;
    };
  },
  item: SlashItem,
): {
  result: {
    doc: RichDoc;
    selection: {
      anchor: { blockId: string; offset: number };
      focus: { blockId: string; offset: number };
    };
  };
  upload: 'image' | 'file' | null;
} {
  const { blockId } = ctx;
  let state = deleteRange(doc, {
    anchor: { blockId, offset: ctx.from },
    focus: { blockId, offset: ctx.to },
  });
  let upload: 'image' | 'file' | null = null;
  // insertBlocks chains: later calls insert after the previous call's blocks.
  let after = blockId;
  const at = (id: string, offset: number) => {
    const p = { blockId: id, offset };
    return { anchor: p, focus: p };
  };
  item.run({
    blockId,
    turnInto({ type, level }) {
      if (isVoidBlock({ type } as Block)) return;
      const cur = state.doc.blocks[findBlockIndex(state.doc, blockId)];
      if (!cur || isContainer(cur)) return;
      if (type === 'callout' || type === 'toggle') {
        if (ctx.enabled?.[type]) state = runWrap(state.doc, state.selection, type);
        return;
      }
      if (type === 'table') {
        if (ctx.enabled?.table) state = createTable(state.doc, state.selection.focus);
        return;
      }
      const patch = isListItem({ type })
        ? { type, depth: 0 }
        : type === 'heading'
          ? { type, level: level ?? 1 }
          : { type };
      state = { doc: setBlockType(state.doc, blockId, patch).doc, selection: state.selection };
    },
    insertBlocks(blocks) {
      const list = state.doc.blocks;
      const idx = findBlockIndex(state.doc, after);
      if (idx === -1 || !blocks.length) return;
      // Fresh ids; refs between the inserted blocks follow them, and their top
      // level joins the anchor block's container (if any).
      // A container type the editor can't create degrades to its text first
      // (gating), so its lifted blocks get the same remapping below.
      // Containers that would nest past the cap are flattened the same way.
      // Inside a table cell, an inserted table is flattened (no table in a table).
      const tree = resolveTree(list);
      const en = ctx.enabled ?? {};
      const degraded = degradeMedia(degradeContainers({ blocks }, en), en);
      const gated = capContainerDepth(
        outermostTable(list, idx) === -1 ? degraded : liftTables(degraded),
        tree.depth[idx],
      ).blocks;
      const ids = new Map(gated.map((b) => [b.id, nextId()]));
      // The anchor's body: its container and, inside a table, its cell.
      const body = bodyOf(tree, idx);
      const top = new Set<Block>();
      const fresh = gated.map((b) => {
        const next = { ...b, id: ids.get(b.id)! };
        if (b.parent !== undefined && ids.has(b.parent)) return withParent(next, ids.get(b.parent));
        const placed = withBody(next, body);
        top.add(placed);
        return placed;
      });
      // A void last block leaves the caret nowhere: follow it with a paragraph.
      if (isVoidBlock(fresh[fresh.length - 1])) {
        const para = withBody(createBlock('paragraph'), body);
        top.add(para);
        fresh.push(para);
      }
      const anchor = list[idx];
      const replace =
        after === blockId &&
        !isVoidBlock(anchor) &&
        !isContainer(anchor) &&
        blockLength(anchor) === 0;
      // A container anchor (a toggle summary) keeps its body: insert after its subtree.
      const end = isContainer(anchor) ? subtreeEnd(state.doc, idx) : idx + 1;
      const last = fresh[fresh.length - 1];
      state = {
        doc: {
          blocks: [...list.slice(0, replace ? idx : end), ...fresh, ...list.slice(end)],
        },
        selection: at(last.id, blockLength(last)),
      };
      // The next call goes after this one's last top-level block (and its subtree).
      // (A template whose `parent` refs leave nothing top-level: its last block.)
      after = ([...fresh].reverse().find((b) => top.has(b)) ?? last).id;
    },
    openUpload(kind) {
      upload = kind;
    },
  });
  return { result: state, upload };
}
