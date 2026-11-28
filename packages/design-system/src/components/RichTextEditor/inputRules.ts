// inputRules.ts — Markdown block input rules for <RichTextEditor>. Pure: match a
// marker typed at the start of a paragraph (the trigger is a space, or Enter for
// `---` only) and apply the block conversion by composing existing transforms.
import type { RichDoc, BlockType, Range } from '../RichText/engine/model';
import { deleteRange, setBlockType } from '../RichText/engine/transforms';
import { runInsertDivider, runWrap } from './commands';

/** The block change a matched rule applies. */
export interface BlockRuleChange {
  type: BlockType;
  level?: 1 | 2 | 3;
  depth?: number;
  checked?: boolean;
}
export interface BlockRuleMatch {
  change: BlockRuleChange;
  /** Number of leading marker chars to strip from the block. */
  markerLen: number;
}

/** Map an exact marker string to a block change, or null. */
function changeFor(before: string): BlockRuleChange | null {
  switch (before) {
    case '#':
      return { type: 'heading', level: 1 };
    case '##':
      return { type: 'heading', level: 2 };
    case '###':
      return { type: 'heading', level: 3 };
    case '-':
    case '*':
    case '+':
      return { type: 'bullet_item', depth: 0 };
    case '>':
      return { type: 'blockquote' };
    case '>>':
      return { type: 'toggle' };
    case '```':
      return { type: 'code_block' };
    case '---':
      return { type: 'divider' };
    case '[]':
    case '[ ]':
      return { type: 'checklist_item', depth: 0 };
    case '[x]':
    case '[X]':
      return { type: 'checklist_item', depth: 0, checked: true };
    default:
      return /^\d+[.)]$/.test(before) ? { type: 'ordered_item', depth: 0 } : null;
  }
}

/**
 * Match a block input rule. Fires only when `sourceType` is 'paragraph', the
 * `trigger` is a single space (or `'Enter'`, for the `---` divider marker only),
 * and `before` (block start → caret) is exactly a marker. `>>` (→ toggle) only
 * matches when `enabled.toggle`. Returns the block change + marker length, or null.
 */
export function matchBlockRule(
  sourceType: BlockType,
  before: string,
  trigger: string,
  enabled: { callout?: boolean; toggle?: boolean } = {},
): BlockRuleMatch | null {
  if (sourceType !== 'paragraph') return null;
  if (trigger !== ' ' && !(trigger === 'Enter' && before === '---')) return null;
  const change = changeFor(before);
  if (change?.type === 'toggle' && !enabled.toggle) return null;
  return change ? { change, markerLen: before.length } : null;
}

/**
 * Apply a matched rule to the block: strip the marker prefix, then set the block
 * type (composing `deleteRange` + `setBlockType`) — or, for a divider, insert one
 * at the block start (`runInsertDivider`: the divider lands before the block), or,
 * for a toggle, wrap it (`runWrap`: its remaining text becomes the summary).
 * Returns the `{ doc, selection }` commit payload with the caret at the block start;
 * the input `doc` itself (same ref) when a toggle would nest past the cap.
 */
export function applyBlockRule(
  doc: RichDoc,
  blockId: string,
  match: BlockRuleMatch,
): { doc: RichDoc; selection: Range } {
  const stripped = deleteRange(doc, {
    anchor: { blockId, offset: 0 },
    focus: { blockId, offset: match.markerLen },
  });
  if (match.change.type === 'divider') return runInsertDivider(stripped.doc, stripped.selection);
  if (match.change.type === 'toggle') {
    const wrapped = runWrap(stripped.doc, stripped.selection, 'toggle');
    // Refused (nesting cap): no rule at all — the marker and the space stay typed text.
    return wrapped.doc === stripped.doc
      ? { doc, selection: { anchor: { blockId, offset: 0 }, focus: { blockId, offset: 0 } } }
      : wrapped;
  }
  return setBlockType(stripped.doc, blockId, match.change);
}
