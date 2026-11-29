// model.ts — RichText document model types + constructors. Pure data; no DOM.

/**
 * All supported block-level content types. `heading` requires a `level`; list
 * types (`bullet_item`, `ordered_item`, `checklist_item`) accept a `depth` for
 * nesting, and `checklist_item` also carries `checked`. `code_block` may carry a
 * `language`. `attachment` and `divider` are void blocks (no editable text).
 * `callout`, `toggle` and `table` are containers: their body is the blocks that
 * follow them with `parent` set to their id (a `toggle` also holds its summary
 * line in `inlines`; a `callout` and a `table` hold no text themselves). A
 * table's children are grouped into cells by `cell`.
 */
export type BlockType =
  | 'paragraph'
  | 'heading'
  | 'bullet_item'
  | 'ordered_item'
  | 'blockquote'
  | 'code_block'
  | 'attachment'
  | 'divider'
  | 'linkCard'
  | 'embed'
  | 'checklist_item'
  | 'callout'
  | 'toggle'
  | 'table';

/**
 * Colour tone of a `callout` block (Alert's tone colours; `neutral` = a muted
 * surface with a lightbulb). Absent on the block = `'info'`.
 */
export type CalloutTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

/**
 * All supported inline mark types. `link` carries `href`; `mention` carries `id` + `label`;
 * `textColor`/`bgColor` carry a palette `color` KEY (e.g. `'red'`), never a raw hex — see
 * `colorMarks.ts` for the key → CSS-custom-property resolution.
 */
export type MarkType =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'code'
  | 'link'
  | 'mention'
  | 'textColor'
  | 'bgColor';

/**
 * A formatting mark. Flags carry no data; `link` carries an href; `mention` an id + label.
 * `textColor`/`bgColor` carry a palette `color` KEY (e.g. `'red'`), not a raw value — the key
 * resolves to a token-backed CSS custom property via `colorMarks.ts`.
 */
export type Mark =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'strike' }
  | { type: 'code' }
  | { type: 'link'; href: string }
  | { type: 'mention'; id: string; label: string }
  | { type: 'textColor'; color: string }
  | { type: 'bgColor'; color: string };

/** A run of text sharing exactly one mark set. */
export interface Inline {
  text: string;
  marks: Mark[];
}

/**
 * One line-level block. Lists are flat items addressed by `depth` (no tree);
 * containers nest via `parent`, with descendants following their container
 * contiguously in document order.
 */
export interface Block {
  /** Stable id → React keys + position stability. */
  id: string;
  type: BlockType;
  /**
   * Id of the containing container block (`callout` / `toggle`). Absent = top
   * level. A `parent` that doesn't resolve is read as top level (tolerant view,
   * see `containers.ts`), never repaired in place.
   */
  parent?: string;
  /**
   * Table cell `'<rowId>:<colId>'`, only on a direct child of a `table`. Absent
   * there = the first cell; a cell naming a missing row/column is not rendered
   * (tolerant view, never repaired in place).
   */
  cell?: string;
  /** Row ids in display order, only for `type: 'table'`. */
  rowIds?: string[];
  /** Column ids in display order, only for `type: 'table'`. */
  colIds?: string[];
  /** Whether the first row is a header row, only for `type: 'table'`. */
  headerRow?: boolean;
  /** Column widths as fractions keyed by column id, only for `type: 'table'`. Absent = auto. */
  colWidths?: Record<string, number>;
  /** Callout tone, only for `type: 'callout'`. Absent = `'info'`. */
  tone?: CalloutTone;
  /** Callout icon (an emoji), only for `type: 'callout'`. */
  icon?: string;
  /** Toggle's initial open state, only for `type: 'toggle'`. View state is never stored. */
  defaultOpen?: boolean;
  /** Heading level, only for `type: 'heading'`. */
  level?: 1 | 2 | 3;
  /** List nesting depth (0-based), only for list items. */
  depth?: number;
  /** Checklist state, only for `type: 'checklist_item'`. */
  checked?: boolean;
  /** Canonical code language, only for `type: 'code_block'`. Absent = plain. */
  language?: string;
  /** Inline content. An empty block holds a single empty run. */
  inlines: Inline[];
  /** Attachment block only (type === 'attachment'). The uploaded URL — absent while uploading. */
  src?: string;
  /** Attachment filename / chip label. */
  name?: string;
  /** Attachment MIME — `image/*` renders a preview, else a file chip. */
  mime?: string;
  /** Natural image dimensions (layout hints). */
  width?: number;
  height?: number;
  /**
   * Image alt text. Unlike every label prop in this library, an EMPTY string
   * is honoured rather than treated as unset: `alt=""` is HTML's own marker
   * for a decorative image, so it renders literally instead of falling back to
   * the filename.
   */
  alt?: string;
  /** Absolute http(s) page URL, only for `type: 'linkCard'` and `type: 'embed'`. */
  href?: string;
  /** Snapshot title, only for `type: 'linkCard'`; for `type: 'embed'` an optional iframe title. */
  title?: string;
  /** Snapshot description, only for `type: 'linkCard'`. */
  description?: string;
  /** Snapshot site name, only for `type: 'linkCard'`. */
  siteName?: string;
  /** Snapshot image URL (absolute http(s)), only for `type: 'linkCard'`. */
  image?: string;
  /** Snapshot favicon URL (absolute http(s)), only for `type: 'linkCard'`. */
  favicon?: string;
  /** Embed provider key (e.g. `'youtube'`), only for `type: 'embed'`. The iframe URL is never stored. */
  provider?: string;
  /** Width ÷ height, only for `type: 'embed'`. Clamped to [0.25, 4]; absent = the provider's default. */
  aspectRatio?: number;
  /** Attachment / embed alignment within the editor width. Absent = left. */
  align?: 'left' | 'center' | 'right';
  /** Attachment upload state. `ready`/absent = final. */
  status?: 'uploading' | 'ready' | 'error';
  /**
   * Why the last upload failed, shown on the `error` block. Set only from an
   * `UploadError` rejection; cleared on retry. Transient like `status` — an
   * error block never serializes to HTML/Markdown.
   */
  uploadError?: string;
}

/** A rich-text document: an ordered list of blocks. */
export interface RichDoc {
  blocks: Block[];
}

/** A point in the document: a character offset within a block. */
export interface Point {
  blockId: string;
  /** 0..blockLength */
  offset: number;
}

/** A selection / span. `anchor` may come before or after `focus`. */
export interface Range {
  anchor: Point;
  focus: Point;
}

// Module-local monotonic id source. NOT Math.random/Date.now (unavailable in
// some contexts + non-deterministic). Unique within a session — enough for keys.
let idCounter = 0;
/**
 * Generate a session-unique block id. Ids are monotonically incrementing strings
 * (`rt1`, `rt2`, …) — deterministic within a session but NOT across page reloads.
 * Use the `id` field in `CreateBlockAttrs` to pin ids in tests.
 */
export function nextId(): string {
  idCounter += 1;
  return `rt${idCounter}`;
}

/**
 * Optional attributes for `createBlock`. All fields are optional.
 * - `level` — heading level (1–3); only meaningful for `type: 'heading'`.
 * - `depth` — list nesting depth (0-based); only meaningful for list items.
 * - `marks` — marks applied to the initial text run.
 * - `id` — pin the block id (useful for tests and deterministic seeding).
 */
export interface CreateBlockAttrs {
  level?: 1 | 2 | 3;
  depth?: number;
  marks?: Mark[];
  checked?: boolean;
  language?: string;
  /** Containing container's id (see `Block.parent`). */
  parent?: string;
  /** Table cell key (see `Block.cell`). */
  cell?: string;
  /** Pin the id (tests / deterministic construction). */
  id?: string;
}

/** Build a block. Empty `text` → a single empty run. */
export function createBlock(type: BlockType, text = '', attrs: CreateBlockAttrs = {}): Block {
  const { level, depth, marks = [], id, checked, language, parent, cell } = attrs;
  const inlines: Inline[] = text === '' ? [{ text: '', marks: [] }] : [{ text, marks }];
  const block: Block = { id: id ?? nextId(), type, inlines };
  if (level !== undefined) block.level = level;
  if (depth !== undefined) block.depth = depth;
  if (checked !== undefined) block.checked = checked;
  if (language !== undefined) block.language = language;
  if (parent !== undefined) block.parent = parent;
  if (cell !== undefined) block.cell = cell;
  return block;
}

/**
 * INTERNAL. The right half of a split `block`: same type and attrs (level, depth,
 * language, parent, cell), a fresh id, unchecked; holds `inlines`. A split `toggle`
 * summary instead yields a paragraph that is the toggle's first child — the
 * caller places it directly after the toggle, i.e. at the start of its body.
 */
export function rightHalf(block: Block, inlines: Inline[]): Block {
  if (block.type === 'toggle') {
    return { ...createBlock('paragraph', '', { parent: block.id }), inlines };
  }
  return {
    ...createBlock(block.type, '', {
      level: block.level,
      depth: block.depth,
      language: block.language,
      parent: block.parent,
      cell: block.cell,
      ...(block.type === 'checklist_item' ? { checked: false } : {}),
    }),
    inlines,
  };
}

/** A document with one empty paragraph. */
export function emptyDoc(): RichDoc {
  return { blocks: [createBlock('paragraph')] };
}

/** Build a paragraph-per-line document from plain text (a demo/seed helper). */
export function docFromText(text: string): RichDoc {
  return { blocks: text.split('\n').map((line) => createBlock('paragraph', line)) };
}
