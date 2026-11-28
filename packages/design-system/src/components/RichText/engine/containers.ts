// containers.ts — container blocks (callout, toggle) + tree helpers over the flat
// block list. Pure + immutable.
//
// Tolerant view: a peer can hand us a malformed doc (a `parent` that was
// deleted, an empty container, a child separated from its container by an
// unrelated block). Nothing here repairs it in place — every helper reads the
// doc through `resolveParents`' interpretation instead: a block's `parent` only
// counts while that container is still "open" (the block sits inside the
// container's contiguous run); anything else is read as top level.
import type { Block, CalloutTone, RichDoc } from './model';
import { createBlock } from './model';

/** True for blocks whose body is the following blocks with `parent` = their id. */
export function isContainer(block: Pick<Block, 'type'>): boolean {
  return block.type === 'callout' || block.type === 'toggle';
}

/**
 * Deepest container nesting the engine reads. A container that would sit deeper
 * (a malformed or hostile shared doc) reads as a sibling at the cap, and so do
 * its children — never written back. Bounds every tree walk (render, serialize).
 */
export const MAX_CONTAINER_DEPTH = 16;

/**
 * INTERNAL. Effective parent id and nesting depth per index. One pass with a
 * stack of the containers that are still open. A container past
 * `MAX_CONTAINER_DEPTH` stays on the stack as a pass-through entry (so its run
 * is still tracked) but adds no depth; its children resolve to the deepest
 * container that does count.
 */
export function resolveTree(blocks: Block[]): {
  parent: (string | undefined)[];
  depth: number[];
} {
  const parent: (string | undefined)[] = [];
  const depth: number[] = [];
  // Open containers. The first `MAX_CONTAINER_DEPTH` entries count as parents;
  // any above them are capped pass-throughs (a capped entry is always above every
  // real one, so the real entries are exactly the stack's prefix).
  const open: string[] = [];
  for (const b of blocks) {
    const at = b.parent === undefined ? -1 : open.lastIndexOf(b.parent);
    open.length = at + 1; // close every container this block is not inside
    const real = Math.min(open.length, MAX_CONTAINER_DEPTH);
    parent.push(real === 0 ? undefined : open[real - 1]);
    depth.push(real);
    if (isContainer(b)) open.push(b.id);
  }
  return { parent, depth };
}

/**
 * Effective parent per block id after tolerant interpretation: a missing or
 * non-container parent, or a child outside its container's contiguous run,
 * reads as `undefined` (top level). Insertion order = document order.
 */
export function resolveParents(doc: RichDoc): Map<string, string | undefined> {
  const { parent } = resolveTree(doc.blocks);
  return new Map(doc.blocks.map((b, i) => [b.id, parent[i]]));
}

/** Exclusive end index of the block at `index` and its descendants. */
export function subtreeEnd(doc: RichDoc, index: number): number {
  const { depth } = resolveTree(doc.blocks);
  let end = index + 1;
  while (end < doc.blocks.length && depth[end] > depth[index]) end += 1;
  return end;
}

/** Half-open `[start, end)` index range of a container's body. */
export function childRange(doc: RichDoc, containerIndex: number): [number, number] {
  return [containerIndex + 1, subtreeEnd(doc, containerIndex)];
}

/** Effective ancestor ids of block `id`, nearest first. `[]` at top level / unknown id. */
export function parentChain(doc: RichDoc, id: string): string[] {
  const parents = resolveParents(doc);
  const chain: string[] = [];
  // Hop-bounded: duplicate block ids can make the id-keyed map cyclic.
  for (
    let p = parents.get(id);
    p !== undefined && chain.length < MAX_CONTAINER_DEPTH;
    p = parents.get(p)
  )
    chain.push(p);
  return chain;
}

/** INTERNAL. `block` with `parent` set, or the key removed when `parent` is undefined. */
export function withParent(block: Block, parent: string | undefined): Block {
  const next = { ...block };
  if (parent === undefined) delete next.parent;
  else next.parent = parent;
  return next;
}

/**
 * Wrap blocks `[startIdx, endIdx)` in `container`: inserts it before `startIdx`
 * under the start block's effective parent, and re-parents every block of the
 * range whose effective parent lies outside the range (the range's top level)
 * to it. Inner structure is kept. Pass whole units for a meaningful result.
 */
export function wrapInContainer(
  doc: RichDoc,
  startIdx: number,
  endIdx: number,
  container: Block,
): RichDoc {
  const { parent } = resolveTree(doc.blocks);
  const inRange = new Set(doc.blocks.slice(startIdx, endIdx).map((b) => b.id));
  const body = doc.blocks.slice(startIdx, endIdx).map((b, k) => {
    const p = parent[startIdx + k];
    return p !== undefined && inRange.has(p) ? b : withParent(b, container.id);
  });
  return {
    blocks: [
      ...doc.blocks.slice(0, startIdx),
      withParent(container, parent[startIdx]),
      ...body,
      ...doc.blocks.slice(endIdx),
    ],
  };
}

/**
 * Remove container `containerId`, lifting its direct children to its own
 * effective parent. A toggle's summary survives as a paragraph (same id) in its
 * place; a callout disappears. No-op (same ref) for an unknown / non-container id.
 */
export function unwrapContainer(doc: RichDoc, containerId: string): RichDoc {
  const idx = doc.blocks.findIndex((b) => b.id === containerId);
  if (idx === -1 || !isContainer(doc.blocks[idx])) return doc;
  const { parent } = resolveTree(doc.blocks);
  const lifted = parent[idx];
  const box = doc.blocks[idx];
  const blocks = doc.blocks.map((b, i) => (parent[i] === containerId ? withParent(b, lifted) : b));
  if (box.type === 'toggle') {
    blocks[idx] = {
      ...createBlock('paragraph', '', { id: box.id, parent: lifted }),
      inlines: box.inlines,
    };
  } else {
    blocks.splice(idx, 1);
  }
  return { blocks };
}

const TONES: readonly CalloutTone[] = ['info', 'success', 'warning', 'danger', 'neutral'];

/** INTERNAL. A stored/imported tone, validated: anything unknown reads as `'info'`. */
export function calloutTone(value: unknown): CalloutTone {
  return TONES.includes(value as CalloutTone) ? (value as CalloutTone) : 'info';
}

// One short emoji sequence (pictographs, ZWJ, variation selectors, skin tones,
// flags, keycaps), at most 16 code points, with at least one non-ASCII char.
const EMOJI_RE = /^(?=.*[^\x00-\x7f])[\p{Extended_Pictographic}\p{Emoji_Component}]{1,16}$/u;

/** INTERNAL. A callout icon if it is a short emoji string, else `undefined` (dropped). */
export function calloutIcon(value: unknown): string | undefined {
  return typeof value === 'string' && EMOJI_RE.test(value) ? value : undefined;
}

/**
 * Remove every container whose type is not enabled (paste / value import into
 * an editor that has the type gated off): a callout is replaced by its
 * children, a toggle by its summary paragraph followed by its children. The
 * lifted children take the removed container's own parent and keep their
 * order. A stale `parent` ref to a removed container (a block outside its run)
 * is re-pointed the same way, so a later block that reuses the id (ids are
 * per-session counters) can't silently adopt it. Same ref when nothing is removed.
 */
export function degradeContainers(
  doc: RichDoc,
  enabled: { callout?: boolean; toggle?: boolean },
): RichDoc {
  const { parent } = resolveTree(doc.blocks);
  // id → its fully lifted parent. Filled in document order, and a parent always
  // precedes its children, so each lookup is already resolved: no chain walk (and
  // no loop a duplicate-id cycle could trap).
  const removed = new Map<string, string | undefined>();
  const lift = (p: string | undefined) => (p !== undefined && removed.has(p) ? removed.get(p) : p);
  doc.blocks.forEach((b, i) => {
    if (isContainer(b) && !enabled[b.type as 'callout' | 'toggle'])
      removed.set(b.id, lift(parent[i]));
  });
  if (removed.size === 0) return doc;
  const blocks: Block[] = [];
  for (const b of doc.blocks) {
    if (isContainer(b) && !enabled[b.type as 'callout' | 'toggle']) {
      if (b.type === 'toggle') {
        // The summary survives as a paragraph (same id) in the toggle's place.
        const para = { ...createBlock('paragraph', '', { id: b.id }), inlines: b.inlines };
        blocks.push(withParent(para, removed.get(b.id)));
      }
    } else {
      blocks.push(
        b.parent !== undefined && removed.has(b.parent) ? withParent(b, lift(b.parent)) : b,
      );
    }
  }
  return { blocks };
}
