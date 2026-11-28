import { createBlock } from './model';
import type { Block, RichDoc } from './model';
import { MAX_CONTAINER_DEPTH } from './containers';
import {
  blockUnitRange,
  prevSiblingAnchor,
  moveBlockUnit,
  duplicateBlockUnit,
  removeBlockUnit,
  insertEmptyBlockBelow,
  moveBlockUnitToIndex,
  nestingAllowed,
} from './blockUnit';

const p = (id: string) => createBlock('paragraph', id, { id });
const li = (id: string, depth: number) => createBlock('bullet_item', id, { id, depth });
const doc = (blocks: Block[]): RichDoc => ({ blocks });
const ids = (d: RichDoc) => d.blocks.map((b) => b.id);

describe('blockUnitRange', () => {
  it('a non-list block is its own unit', () => {
    expect(blockUnitRange([p('a'), p('b')], 0)).toEqual({ start: 0, end: 1 });
  });
  it('a list item carries its deeper descendant run', () => {
    const blocks = [li('a', 0), li('b', 1), li('c', 2), li('d', 0)];
    expect(blockUnitRange(blocks, 0)).toEqual({ start: 0, end: 3 });
    expect(blockUnitRange(blocks, 1)).toEqual({ start: 1, end: 3 });
    expect(blockUnitRange(blocks, 3)).toEqual({ start: 3, end: 4 });
  });
  it('stops at a sibling of equal depth', () => {
    expect(blockUnitRange([li('a', 0), li('b', 1), li('c', 0)], 0)).toEqual({ start: 0, end: 2 });
  });
  it('stops at a non-list block', () => {
    expect(blockUnitRange([li('a', 0), p('b')], 0)).toEqual({ start: 0, end: 1 });
  });
});

describe('prevSiblingAnchor', () => {
  it('returns the previous top-level block for a paragraph', () => {
    expect(prevSiblingAnchor([p('a'), p('b')], 1)).toBe(0);
  });
  it('skips a previous sibling subtree to find the sibling anchor', () => {
    expect(prevSiblingAnchor([li('a', 0), li('b', 1), li('c', 0)], 2)).toBe(0);
  });
  it('returns -1 for a first child (no prev sibling at its depth)', () => {
    expect(prevSiblingAnchor([li('a', 0), li('b', 1)], 1)).toBe(-1);
  });
});

describe('moveBlockUnit', () => {
  it('moves a paragraph down past the next unit', () => {
    expect(ids(moveBlockUnit(doc([p('a'), p('b'), p('c')]), 'a', 1).doc)).toEqual(['b', 'a', 'c']);
  });
  it('moves a paragraph up past the previous unit', () => {
    expect(ids(moveBlockUnit(doc([p('a'), p('b'), p('c')]), 'c', -1).doc)).toEqual(['a', 'c', 'b']);
  });
  it('is a no-op at the top edge (same ref)', () => {
    const d = doc([p('a'), p('b')]);
    expect(moveBlockUnit(d, 'a', -1).doc).toBe(d);
  });
  it('is a no-op at the bottom edge (same ref)', () => {
    const d = doc([p('a'), p('b')]);
    expect(moveBlockUnit(d, 'b', 1).doc).toBe(d);
  });
  it('carries a list subtree when swapping with a sibling subtree', () => {
    const d = doc([li('a', 0), li('a1', 1), li('b', 0), li('b1', 1)]);
    expect(ids(moveBlockUnit(d, 'a', 1).doc)).toEqual(['b', 'b1', 'a', 'a1']);
  });
  it('moves a nested item among its siblings only', () => {
    expect(ids(moveBlockUnit(doc([li('a', 0), li('x', 1), li('y', 1)]), 'x', 1).doc)).toEqual([
      'a',
      'y',
      'x',
    ]);
  });
  it('caret lands on the moved anchor', () => {
    expect(moveBlockUnit(doc([p('a'), p('b')]), 'a', 1).selection.anchor.blockId).toBe('a');
  });
});

describe('duplicateBlockUnit', () => {
  it('clones a paragraph right after itself with a fresh id', () => {
    const r = duplicateBlockUnit(doc([p('a'), p('b')]), 'a');
    expect(r.doc.blocks.length).toBe(3);
    expect(r.doc.blocks[1].id).not.toBe('a');
    expect(ids(r.doc)[2]).toBe('b');
  });
  it('clones a list subtree with fresh ids and same depths', () => {
    const r = duplicateBlockUnit(doc([li('a', 0), li('a1', 1), p('z')]), 'a');
    expect(r.doc.blocks.map((b) => b.type)).toEqual([
      'bullet_item',
      'bullet_item',
      'bullet_item',
      'bullet_item',
      'paragraph',
    ]);
    expect(r.doc.blocks[2].depth).toBe(0);
    expect(r.doc.blocks[3].depth).toBe(1);
    expect(r.doc.blocks[2].id).not.toBe('a');
  });
  it('caret lands on the clone anchor', () => {
    const r = duplicateBlockUnit(doc([p('a')]), 'a');
    expect(r.selection.anchor.blockId).toBe(r.doc.blocks[1].id);
  });
});

describe('removeBlockUnit', () => {
  it('removes a paragraph; caret to the next block', () => {
    const r = removeBlockUnit(doc([p('a'), p('b')]), 'a');
    expect(ids(r.doc)).toEqual(['b']);
    expect(r.selection.anchor.blockId).toBe('b');
  });
  it('removes a list subtree as a unit', () => {
    expect(ids(removeBlockUnit(doc([li('a', 0), li('a1', 1), p('z')]), 'a').doc)).toEqual(['z']);
  });
  it('removing the last block leaves one empty paragraph', () => {
    const r = removeBlockUnit(doc([p('a')]), 'a');
    expect(r.doc.blocks.length).toBe(1);
    expect(r.doc.blocks[0].type).toBe('paragraph');
    expect(r.doc.blocks[0].id).not.toBe('a');
  });
  it('caret falls back to the previous block when removing the last unit', () => {
    expect(removeBlockUnit(doc([p('a'), p('b')]), 'b').selection.anchor.blockId).toBe('a');
  });
});

describe('insertEmptyBlockBelow', () => {
  it('inserts an empty paragraph after the block unit; caret in it', () => {
    const r = insertEmptyBlockBelow(doc([p('a'), p('b')]), 'a');
    expect(ids(r.doc)[0]).toBe('a');
    expect(r.doc.blocks[1].type).toBe('paragraph');
    expect(r.doc.blocks[1].id).toBe(r.selection.anchor.blockId);
    expect(ids(r.doc)[2]).toBe('b');
  });
  it('inserts after a list subtree, not inside it', () => {
    const r = insertEmptyBlockBelow(doc([li('a', 0), li('a1', 1)]), 'a');
    expect(r.doc.blocks.length).toBe(3);
    expect(r.doc.blocks[2].type).toBe('paragraph');
  });
});

describe('moveBlockUnitToIndex', () => {
  it('moves a paragraph to a later gap', () => {
    expect(ids(moveBlockUnitToIndex(doc([p('a'), p('b'), p('c')]), 'a', 3).doc)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });
  it('moves a paragraph to an earlier gap', () => {
    expect(ids(moveBlockUnitToIndex(doc([p('a'), p('b'), p('c')]), 'c', 0).doc)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });
  it('no-op when target is inside the moving unit (same ref)', () => {
    const d = doc([li('a', 0), li('a1', 1), p('z')]);
    expect(moveBlockUnitToIndex(d, 'a', 1).doc).toBe(d);
  });
  it('clamps a dropped list item depth when it lands among non-list blocks', () => {
    const r = moveBlockUnitToIndex(doc([li('a', 1), p('z')]), 'a', 2);
    expect(r.doc.blocks.find((b) => b.id === 'a')!.depth).toBe(0);
  });
  it('no-op (same ref) when dropped back onto its own slot', () => {
    const d = doc([p('a'), p('b')]);
    expect(moveBlockUnitToIndex(d, 'a', 0).doc).toBe(d);
  });
});

describe('unknown blockId', () => {
  it('every transform is a no-op returning the same doc ref', () => {
    const d = doc([p('a')]);
    expect(moveBlockUnit(d, 'nope', 1).doc).toBe(d);
    expect(duplicateBlockUnit(d, 'nope').doc).toBe(d);
    expect(removeBlockUnit(d, 'nope').doc).toBe(d);
    expect(insertEmptyBlockBelow(d, 'nope').doc).toBe(d);
    expect(moveBlockUnitToIndex(d, 'nope', 0).doc).toBe(d);
  });
});

describe('container units', () => {
  const callout = (id: string, parent?: string) => createBlock('callout', '', { id, parent });
  const cp = (id: string, parent?: string) => createBlock('paragraph', id, { id, parent });
  const parents = (d: RichDoc) => d.blocks.map((b) => b.parent);
  const base = () => doc([callout('c'), cp('a', 'c'), cp('b', 'c'), cp('x')]);

  it("a container's unit is itself plus its subtree", () => {
    expect(blockUnitRange(base().blocks, 0)).toEqual({ start: 0, end: 3 });
    expect(blockUnitRange(base().blocks, 1)).toEqual({ start: 1, end: 2 });
  });
  it('list units stop at the sibling group', () => {
    const blocks = [
      callout('c'),
      createBlock('bullet_item', 'a', { id: 'a', depth: 0, parent: 'c' }),
      createBlock('bullet_item', 'b', { id: 'b', depth: 1, parent: 'c' }),
      createBlock('bullet_item', 'x', { id: 'x', depth: 0 }),
    ];
    expect(blockUnitRange(blocks, 1)).toEqual({ start: 1, end: 3 });
  });
  it('moveBlockUnit up from directly below a container enters it as the last child', () => {
    const r = moveBlockUnit(base(), 'x', -1);
    expect(ids(r.doc)).toEqual(['c', 'a', 'b', 'x']);
    expect(parents(r.doc)).toEqual([undefined, 'c', 'c', 'c']);
    expect(r.selection.anchor.blockId).toBe('x');
  });
  it('moveBlockUnit down from directly above a container enters it as the first child', () => {
    const d = doc([cp('x'), callout('c'), cp('a', 'c')]);
    const r = moveBlockUnit(d, 'x', 1);
    expect(ids(r.doc)).toEqual(['c', 'x', 'a']);
    expect(parents(r.doc)).toEqual([undefined, 'c', 'c']);
  });
  it('a container itself still swaps past a plain sibling (subtree follows)', () => {
    expect(ids(moveBlockUnit(base(), 'c', 1).doc)).toEqual(['x', 'c', 'a', 'b']);
    expect(parents(moveBlockUnit(base(), 'c', 1).doc)).toEqual([undefined, undefined, 'c', 'c']);
  });
  it('a container next to a container swaps with it by keyboard, never nests', () => {
    const d = doc([callout('c1'), cp('a', 'c1'), callout('c2'), cp('b', 'c2')]);
    const up = moveBlockUnit(d, 'c2', -1);
    expect(ids(up.doc)).toEqual(['c2', 'b', 'c1', 'a']);
    expect(parents(up.doc)).toEqual([undefined, 'c2', undefined, 'c1']);
    const down = moveBlockUnit(d, 'c1', 1);
    expect(ids(down.doc)).toEqual(['c2', 'b', 'c1', 'a']);
    expect(parents(down.doc)).toEqual([undefined, 'c2', undefined, 'c1']);
  });
  it('a toggle next to a callout swaps too; a paragraph there still enters', () => {
    const t = createBlock('toggle', 'T', { id: 't' });
    const d = doc([callout('c'), cp('a', 'c'), t, cp('x')]);
    expect(ids(moveBlockUnit(d, 't', -1).doc)).toEqual(['t', 'c', 'a', 'x']);
    expect(parents(moveBlockUnit(d, 'x', -1).doc)).toEqual([undefined, 'c', undefined, 't']);
  });
  it('moveBlockUnit up at the first child steps out above the container', () => {
    const r = moveBlockUnit(base(), 'a', -1);
    expect(ids(r.doc)).toEqual(['a', 'c', 'b', 'x']);
    expect(parents(r.doc)).toEqual([undefined, undefined, 'c', undefined]);
  });
  it('moveBlockUnit down at the last child steps out below the container', () => {
    const r = moveBlockUnit(base(), 'b', 1);
    expect(ids(r.doc)).toEqual(['c', 'a', 'b', 'x']);
    expect(parents(r.doc)).toEqual([undefined, 'c', undefined, undefined]);
  });
  it('moveBlockUnit still swaps siblings inside a container', () => {
    const r = moveBlockUnit(base(), 'b', -1);
    expect(ids(r.doc)).toEqual(['c', 'b', 'a', 'x']);
    expect(parents(r.doc)).toEqual([undefined, 'c', 'c', undefined]);
  });
  it('stepping out of a nested container lands in the outer one', () => {
    const d = doc([callout('o'), callout('i', 'o'), cp('a', 'i'), cp('z', 'o')]);
    const r = moveBlockUnit(d, 'a', -1);
    expect(ids(r.doc)).toEqual(['o', 'a', 'i', 'z']);
    expect(parents(r.doc)).toEqual([undefined, 'o', 'o', 'o']);
  });
  it('a toggle: up from its first body child steps out above the toggle', () => {
    const t = createBlock('toggle', 'T', { id: 't' });
    const r = moveBlockUnit(doc([cp('x'), t, cp('a', 't')]), 'a', -1);
    expect(ids(r.doc)).toEqual(['x', 'a', 't']);
    expect(parents(r.doc)).toEqual([undefined, undefined, undefined]);
  });
  it('a nested list item at the end of a container does not step out', () => {
    const d = doc([
      callout('c'),
      createBlock('bullet_item', 'l0', { id: 'l0', depth: 0, parent: 'c' }),
      createBlock('bullet_item', 'l1', { id: 'l1', depth: 1, parent: 'c' }),
    ]);
    expect(moveBlockUnit(d, 'l1', 1).doc).toBe(d);
    expect(moveBlockUnit(d, 'l1', -1).doc).toBe(d);
  });
  it('moveBlockUnitToIndex moves a block into a callout', () => {
    const r = moveBlockUnitToIndex(base(), 'x', 2, 'c');
    expect(ids(r.doc)).toEqual(['c', 'a', 'x', 'b']);
    expect(parents(r.doc)).toEqual([undefined, 'c', 'c', 'c']);
  });
  it('moveBlockUnitToIndex moves a block out of a callout (same slot re-parents)', () => {
    const r = moveBlockUnitToIndex(base(), 'b', 4);
    expect(ids(r.doc)).toEqual(['c', 'a', 'x', 'b']);
    expect(r.doc.blocks[3].parent).toBeUndefined();
    const s = moveBlockUnitToIndex(base(), 'b', 2);
    expect(ids(s.doc)).toEqual(['c', 'a', 'b', 'x']);
    expect(s.doc.blocks[2].parent).toBeUndefined();
  });
  it('moveBlockUnitToIndex moves a container with its descendants', () => {
    const r = moveBlockUnitToIndex(base(), 'c', 4);
    expect(ids(r.doc)).toEqual(['x', 'c', 'a', 'b']);
    expect(parents(r.doc)).toEqual([undefined, undefined, 'c', 'c']);
  });
  it('moveBlockUnitToIndex refuses a parent that is missing or not a container', () => {
    const d = base();
    expect(moveBlockUnitToIndex(d, 'x', 2, 'nope').doc).toBe(d);
    expect(moveBlockUnitToIndex(d, 'x', 2, 'a').doc).toBe(d);
  });
  it('moveBlockUnitToIndex refuses a target outside the parent body', () => {
    const d = doc([cp('y'), callout('c'), cp('a', 'c'), cp('x')]);
    expect(moveBlockUnitToIndex(d, 'x', 0, 'c').doc).toBe(d); // above the callout
    expect(moveBlockUnitToIndex(d, 'x', 1, 'c').doc).toBe(d); // before its head
    expect(ids(moveBlockUnitToIndex(d, 'x', 2, 'c').doc)).toEqual(['y', 'c', 'x', 'a']);
    expect(ids(moveBlockUnitToIndex(d, 'y', 3, 'c').doc)).toEqual(['c', 'a', 'y', 'x']);
  });
  it('moveBlockUnitToIndex refuses a top-level target inside a container body', () => {
    const d = base();
    // Index 2 sits between the callout's two children: top level there would
    // separate `b` from its container.
    expect(moveBlockUnitToIndex(d, 'x', 2).doc).toBe(d);
  });
  it('moveBlockUnitToIndex refuses a target inside a nested container for the outer parent', () => {
    const d = doc([callout('o'), callout('i', 'o'), cp('a', 'i'), cp('b', 'i'), cp('x')]);
    expect(moveBlockUnitToIndex(d, 'x', 3, 'o').doc).toBe(d);
    expect(ids(moveBlockUnitToIndex(d, 'x', 4, 'o').doc)).toEqual(['o', 'i', 'a', 'b', 'x']);
    expect(moveBlockUnitToIndex(d, 'x', 4, 'o').doc.blocks[4].parent).toBe('o');
  });
  it('moveBlockUnitToIndex refuses a move that would nest containers past MAX_CONTAINER_DEPTH', () => {
    // c0 > c1 > … > c15: c15 sits at depth 15, the deepest container that still counts.
    const chain = Array.from({ length: MAX_CONTAINER_DEPTH }, (_, i) =>
      callout(`c${i}`, i === 0 ? undefined : `c${i - 1}`),
    );
    const d = doc([...chain, cp('x'), callout('k'), cp('kc', 'k')]);
    const last = MAX_CONTAINER_DEPTH; // the gap right after c15's head
    // A plain block may still become c15's child…
    expect(moveBlockUnitToIndex(d, 'x', last, 'c15').doc.blocks[last].parent).toBe('c15');
    // …but a container there would sit past the cap (its child would read as a sibling).
    expect(moveBlockUnitToIndex(d, 'k', last, 'c15').doc).toBe(d);
    // One level up it still fits.
    expect(moveBlockUnitToIndex(d, 'k', last, 'c14').doc.blocks[last].parent).toBe('c14');
    // The keyboard path routes through the same check: `k` directly below the
    // chain would enter c0, which is fine — but a nested pair at c14 is refused.
    const nested = doc([...chain.slice(0, 15), callout('k'), callout('k2', 'k'), cp('z', 'k2')]);
    expect(moveBlockUnitToIndex(nested, 'k', 15, 'c14').doc).toBe(nested);
  });
  it('the nesting-rule hook allows every block type for now (table rule lands in 3b)', () => {
    expect(nestingAllowed([cp('x')], callout('c'))).toBe(true);
    expect(nestingAllowed([callout('c2'), cp('a', 'c2')], callout('c'))).toBe(true);
  });
  it('moveBlockUnitToIndex refuses to nest a container in itself', () => {
    const d = doc([callout('c'), cp('a', 'c'), cp('x'), cp('y')]);
    expect(moveBlockUnitToIndex(d, 'c', 3, 'c').doc).toBe(d);
  });
  it('a list dropped into a callout clamps against the callout group only', () => {
    const d = doc([
      createBlock('bullet_item', 'l', { id: 'l', depth: 0 }),
      callout('c'),
      cp('a', 'c'),
      createBlock('bullet_item', 'm', { id: 'm', depth: 3 }),
    ]);
    const r = moveBlockUnitToIndex(d, 'm', 2, 'c');
    expect(r.doc.blocks[2]).toMatchObject({ id: 'm', parent: 'c', depth: 0 });
  });
  it('duplicating a callout remaps cloned children to the cloned container', () => {
    const r = duplicateBlockUnit(base(), 'c');
    const [c, a, b, c2, a2, b2, x] = r.doc.blocks;
    expect([c.id, a.id, b.id, x.id]).toEqual(['c', 'a', 'b', 'x']);
    expect(c2.id).not.toBe('c');
    expect(c2.parent).toBeUndefined();
    expect([a2.parent, b2.parent]).toEqual([c2.id, c2.id]);
    expect(r.selection.anchor.blockId).toBe(c2.id);
  });
  it('duplicating a child keeps it in its container', () => {
    const r = duplicateBlockUnit(base(), 'a');
    expect(r.doc.blocks[2].parent).toBe('c');
  });
  it('removeBlockUnit on a container removes its subtree', () => {
    expect(ids(removeBlockUnit(base(), 'c').doc)).toEqual(['x']);
  });
  it('insertEmptyBlockBelow a child stays in the container', () => {
    const r = insertEmptyBlockBelow(base(), 'a');
    expect(r.doc.blocks[2].parent).toBe('c');
  });
  it('a nested list moved into a callout keeps its descendants with it', () => {
    const d = doc([
      callout('c'),
      cp('a', 'c'),
      cp('b', 'c'),
      createBlock('bullet_item', 'l0', { id: 'l0', depth: 0 }),
      createBlock('bullet_item', 'l1', { id: 'l1', depth: 1 }),
    ]);
    const r = moveBlockUnitToIndex(d, 'l0', 2, 'c');
    expect(ids(r.doc)).toEqual(['c', 'a', 'l0', 'l1', 'b']);
    expect(parents(r.doc)).toEqual([undefined, 'c', 'c', 'c', 'c']);
  });
  it('a nested list moved out of a callout takes its descendants along', () => {
    const d = doc([
      callout('c'),
      createBlock('bullet_item', 'l0', { id: 'l0', depth: 0, parent: 'c' }),
      createBlock('bullet_item', 'l1', { id: 'l1', depth: 1, parent: 'c' }),
      cp('b', 'c'),
      cp('x'),
    ]);
    const r = moveBlockUnitToIndex(d, 'l0', 5);
    expect(ids(r.doc)).toEqual(['c', 'b', 'x', 'l0', 'l1']);
    expect(parents(r.doc)).toEqual([undefined, 'c', undefined, undefined, undefined]);
  });
});
