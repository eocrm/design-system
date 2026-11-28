// listDepths.ts — list-item detection + gap-free depth normalization, shared by
// the renderer (renderDoc) and the HTML serializer (toHtml) so both reconstruct
// list nesting identically.
import type { Block } from './model';
import { resolveTree } from './containers';

/** True for the flat list-item block types. */
export function isListItem(block: Pick<Block, 'type'>): boolean {
  return (
    block.type === 'bullet_item' || block.type === 'ordered_item' || block.type === 'checklist_item'
  );
}

/**
 * Effective render depth per block. `depth` is a free integer on the model, but
 * nesting needs gap-free levels — within each run of consecutive list items of
 * one sibling group (blocks with the same effective parent, see
 * `containers.ts`), clamp each item to at most one level deeper than the
 * previous (never below 0). A non-list sibling gets 0 and resets its group's
 * run, so a list inside a callout starts at depth 0 for that callout. Lossless:
 * no item is dropped during grouping.
 */
export function effectiveDepths(blocks: Block[]): number[] {
  const { parent } = resolveTree(blocks);
  const eff = new Array<number>(blocks.length).fill(0);
  // Effective depth of the previous list item per sibling group (-1 = no run).
  const prev = new Map<string | undefined, number>();
  for (let i = 0; i < blocks.length; i += 1) {
    if (!isListItem(blocks[i])) {
      prev.set(parent[i], -1);
      continue;
    }
    const raw = blocks[i].depth ?? 0;
    const e = Math.max(0, Math.min(raw, (prev.get(parent[i]) ?? -1) + 1));
    eff[i] = e;
    prev.set(parent[i], e);
  }
  return eff;
}
