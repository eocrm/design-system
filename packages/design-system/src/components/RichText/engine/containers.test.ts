import { createBlock } from './model';
import type { Block, BlockType, RichDoc } from './model';
import {
  isContainer,
  resolveParents,
  subtreeEnd,
  childRange,
  parentChain,
  wrapInContainer,
  unwrapContainer,
  degradeContainers,
  resolveTree,
  MAX_CONTAINER_DEPTH,
} from './containers';

const b = (type: BlockType, id: string, parent?: string, text = id): Block =>
  createBlock(type, type === 'callout' ? '' : text, { id, parent });
const doc = (...blocks: Block[]): RichDoc => ({ blocks });
const ids = (d: RichDoc) => d.blocks.map((x) => x.id);
const parents = (d: RichDoc) => d.blocks.map((x) => x.parent);

describe('isContainer', () => {
  it('is true for callout and toggle only', () => {
    expect(isContainer(b('callout', 'c'))).toBe(true);
    expect(isContainer(b('toggle', 't'))).toBe(true);
    expect(isContainer(b('paragraph', 'p'))).toBe(false);
    expect(isContainer(b('blockquote', 'q'))).toBe(false);
  });
});

describe('resolveParents (tolerant view)', () => {
  it('reads well-formed nesting', () => {
    const d = doc(
      b('callout', 'c'),
      b('paragraph', 'a', 'c'),
      b('toggle', 't', 'c'),
      b('paragraph', 'y', 't'),
      b('paragraph', 'z', 'c'),
      b('paragraph', 'x'),
    );
    const m = resolveParents(d);
    expect([...m.entries()]).toEqual([
      ['c', undefined],
      ['a', 'c'],
      ['t', 'c'],
      ['y', 't'],
      ['z', 'c'],
      ['x', undefined],
    ]);
  });
  it('an orphan (parent id does not exist) resolves to top level', () => {
    const m = resolveParents(doc(b('paragraph', 'a', 'gone'), b('paragraph', 'x')));
    expect(m.get('a')).toBeUndefined();
  });
  it('a parent that is not a container does not adopt', () => {
    const m = resolveParents(doc(b('paragraph', 'p'), b('paragraph', 'a', 'p')));
    expect(m.get('a')).toBeUndefined();
  });
  it('an empty callout is fine and does not adopt the next top-level block', () => {
    const d = doc(b('callout', 'c'), b('paragraph', 'x'));
    expect(resolveParents(d).get('x')).toBeUndefined();
    expect(subtreeEnd(d, 0)).toBe(1);
    expect(childRange(d, 0)).toEqual([1, 1]);
  });
  it('a child separated from its container by an unrelated block resolves to top level', () => {
    const d = doc(
      b('callout', 'c'),
      b('paragraph', 'a', 'c'),
      b('paragraph', 'x'),
      b('paragraph', 'b', 'c'),
    );
    const m = resolveParents(d);
    expect(m.get('a')).toBe('c');
    expect(m.get('b')).toBeUndefined();
    expect(subtreeEnd(d, 0)).toBe(2);
  });
  it('a self-referencing parent resolves to top level', () => {
    expect(resolveParents(doc(b('toggle', 't', 't'))).get('t')).toBeUndefined();
  });
});

describe('subtreeEnd / childRange / parentChain', () => {
  const d = doc(
    b('callout', 'c'),
    b('paragraph', 'a', 'c'),
    b('paragraph', 'b', 'c'),
    b('paragraph', 'x'),
  );
  it('subtreeEnd covers the descendants (exclusive)', () => {
    expect(subtreeEnd(d, 0)).toBe(3);
    expect(subtreeEnd(d, 1)).toBe(2);
    expect(subtreeEnd(d, 3)).toBe(4);
  });
  it('childRange is the body after the container', () => {
    expect(childRange(d, 0)).toEqual([1, 3]);
  });
  it('subtreeEnd spans nested containers', () => {
    const n = doc(
      b('callout', 'c'),
      b('toggle', 't', 'c'),
      b('paragraph', 'y', 't'),
      b('paragraph', 'z', 'c'),
      b('paragraph', 'x'),
    );
    expect(subtreeEnd(n, 0)).toBe(4);
    expect(subtreeEnd(n, 1)).toBe(3);
    expect(parentChain(n, 'y')).toEqual(['t', 'c']);
    expect(parentChain(n, 'x')).toEqual([]);
    expect(parentChain(n, 'missing')).toEqual([]);
  });
});

describe('wrapInContainer', () => {
  it('inserts the container before the range and adopts its top-level blocks', () => {
    const d = doc(b('paragraph', 'p'), b('paragraph', 'q'), b('paragraph', 'r'));
    const r = wrapInContainer(d, 0, 2, b('callout', 'k'));
    expect(ids(r)).toEqual(['k', 'p', 'q', 'r']);
    expect(parents(r)).toEqual([undefined, 'k', 'k', undefined]);
  });
  it('keeps inner structure and nests under the range parent', () => {
    const d = doc(
      b('callout', 'c'),
      b('toggle', 't', 'c'),
      b('paragraph', 'y', 't'),
      b('paragraph', 'z', 'c'),
    );
    const r = wrapInContainer(d, 1, 3, b('toggle', 'k'));
    expect(ids(r)).toEqual(['c', 'k', 't', 'y', 'z']);
    expect(parents(r)).toEqual([undefined, 'c', 'k', 't', 'c']);
  });
});

describe('unwrapContainer', () => {
  it('removes a callout and lifts its direct children to its parent', () => {
    const d = doc(
      b('toggle', 't'),
      b('callout', 'c', 't'),
      b('paragraph', 'a', 'c'),
      b('toggle', 'u', 'c'),
      b('paragraph', 'y', 'u'),
      b('paragraph', 'x'),
    );
    const r = unwrapContainer(d, 'c');
    expect(ids(r)).toEqual(['t', 'a', 'u', 'y', 'x']);
    expect(parents(r)).toEqual([undefined, 't', 't', 'u', undefined]);
  });
  it('turns a toggle summary into a paragraph in its place', () => {
    const d = doc(b('toggle', 't', undefined, 'Sum'), b('paragraph', 'a', 't'));
    d.blocks[0].defaultOpen = true;
    const r = unwrapContainer(d, 't');
    expect(r.blocks[0]).toEqual(createBlock('paragraph', 'Sum', { id: 't' }));
    expect(r.blocks[1].parent).toBeUndefined();
  });
  it('unknown id is a no-op', () => {
    const d = doc(b('paragraph', 'p'));
    expect(unwrapContainer(d, 'nope')).toBe(d);
  });
});

describe('degradeContainers', () => {
  const nested = () =>
    doc(
      b('callout', 'c'),
      b('paragraph', 'a', 'c'),
      b('toggle', 't', 'c', 'Sum'),
      b('paragraph', 'y', 't'),
      b('paragraph', 'z', 'c'),
      b('paragraph', 'x'),
    );
  it('is a no-op (same ref) when both types are enabled', () => {
    const d = nested();
    expect(degradeContainers(d, { callout: true, toggle: true })).toBe(d);
  });
  it('callout off → its children lifted to its own parent', () => {
    const r = degradeContainers(nested(), { toggle: true });
    expect(ids(r)).toEqual(['a', 't', 'y', 'z', 'x']);
    expect(parents(r)).toEqual([undefined, undefined, 't', undefined, undefined]);
  });
  it('toggle off → summary paragraph + lifted children (into the enclosing callout)', () => {
    const r = degradeContainers(nested(), { callout: true });
    expect(ids(r)).toEqual(['c', 'a', 't', 'y', 'z', 'x']);
    expect(r.blocks[2]).toEqual(createBlock('paragraph', 'Sum', { id: 't', parent: 'c' }));
    expect(parents(r)).toEqual([undefined, 'c', 'c', 'c', 'c', undefined]);
  });
  it('both off → flat document, no parents left', () => {
    const r = degradeContainers(nested(), {});
    expect(r.blocks.map((x) => [x.id, x.type, x.parent])).toEqual([
      ['a', 'paragraph', undefined],
      ['t', 'paragraph', undefined],
      ['y', 'paragraph', undefined],
      ['z', 'paragraph', undefined],
      ['x', 'paragraph', undefined],
    ]);
  });
  it('re-points stale parent refs to a removed container, so a reused id cannot re-nest them', () => {
    // `y` claims parent `c` but sits outside its run (orphan); `z` claims the toggle.
    const d = doc(
      b('callout', 'c'),
      b('paragraph', 'a', 'c'),
      b('paragraph', 'x'),
      b('paragraph', 'y', 'c'),
      b('toggle', 't'),
      b('paragraph', 'q', 't'),
      b('paragraph', 'w'),
      b('paragraph', 'z', 't'),
    );
    const r = degradeContainers(d, {});
    expect(parents(r)).toEqual(Array(r.blocks.length).fill(undefined));
    // A later callout minted with the same id right before `y` must not adopt it.
    const later = { blocks: [...r.blocks] };
    later.blocks.splice(2, 0, b('callout', 'c'));
    expect(resolveParents(later).get('y')).toBeUndefined();
  });
  it('a stale ref inside an enclosing callout lifts to that callout', () => {
    const d = doc(
      b('callout', 'o'),
      b('toggle', 't', 'o'),
      b('paragraph', 'a', 't'),
      b('paragraph', 'm', 'o'),
      b('paragraph', 'z', 't'),
    );
    expect(parents(degradeContainers(d, { callout: true }))).toEqual([
      undefined,
      'o',
      'o',
      'o',
      'o',
    ]);
  });
});

describe('container nesting cap (MAX_CONTAINER_DEPTH)', () => {
  const chain = (n: number): Block[] => [
    ...Array.from({ length: n }, (_, k) => b('callout', `c${k}`, k ? `c${k - 1}` : undefined)),
    b('paragraph', 'leaf', `c${n - 1}`),
  ];

  it('containers past the cap read as siblings at the cap; their children too', () => {
    const blocks = chain(MAX_CONTAINER_DEPTH + 4);
    const { parent, depth } = resolveTree(blocks);
    expect(Math.max(...depth)).toBe(MAX_CONTAINER_DEPTH);
    const last = `c${MAX_CONTAINER_DEPTH - 1}`; // deepest container that still opens
    expect(parent.slice(MAX_CONTAINER_DEPTH)).toEqual(
      Array(5).fill(last), // 4 capped containers + the leaf
    );
    expect(depth[MAX_CONTAINER_DEPTH - 1]).toBe(MAX_CONTAINER_DEPTH - 1);
  });

  it('a 10,000-deep chain resolves without exceeding the cap', () => {
    const { depth } = resolveTree(chain(10_000));
    expect(Math.max(...depth)).toBe(MAX_CONTAINER_DEPTH);
  });
});

describe('hostile docs (duplicate-id parent cycles, deep chains)', () => {
  // a{callout}, b{callout, parent a}, a{callout, parent b}: the id-keyed map reads a→b→a.
  const cyclic = () => doc(b('callout', 'a'), b('callout', 'b', 'a'), b('callout', 'a', 'b'));

  it('parentChain terminates on a duplicate-id cycle', () => {
    const chain = parentChain(cyclic(), 'a');
    expect(chain.length).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
  });

  it('degradeContainers terminates on a duplicate-id cycle', () => {
    const r = degradeContainers(cyclic(), {});
    expect(r.blocks.length).toBe(0);
    const t = doc(b('toggle', 'a'), b('toggle', 'b', 'a'), b('toggle', 'a', 'b'));
    expect(degradeContainers(t, {}).blocks.length).toBe(3);
  });

  it('degrades a 10,000-deep callout chain quickly', () => {
    const blocks: Block[] = [];
    for (let i = 0; i < 10_000; i += 1)
      blocks.push(b('callout', `c${i}`, i ? `c${i - 1}` : undefined));
    blocks.push(b('paragraph', 'leaf', 'c9999'));
    const t0 = performance.now();
    const r = degradeContainers(doc(...blocks), {});
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(ids(r)).toEqual(['leaf']);
    expect(r.blocks[0].parent).toBeUndefined();
  });
});
