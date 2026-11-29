import {
  activeMarks,
  activeColors,
  currentBlock,
  runToggleMark,
  runSetBlock,
  runToggleList,
  runIndent,
  applyExactMarks,
  runInsertDivider,
  runToggleCheck,
  runSetCodeLanguage,
  runCodeIndent,
  runWrap,
  runUnwrap,
  runSetCalloutTone,
  runSetCalloutIcon,
  runContainerEnter,
  runContainerBackspace,
  runExitContainer,
  selectionSlice,
  cutSlice,
  toLinkCard,
  toEmbed,
  toLink,
} from './commands';
import { embedProviders } from '../RichText/engine/embedProviders';
import { createBlock } from '../RichText/engine/model';
import { MAX_CONTAINER_DEPTH } from '../RichText/engine/containers';
import type { RichDoc, Range, Inline } from '../RichText/engine/model';

const at = (blockId: string, offset: number) => ({ blockId, offset });
const span = (
  a: { blockId: string; offset: number },
  f: { blockId: string; offset: number },
): Range => ({ anchor: a, focus: f });
const bold = { type: 'bold' as const };

function para(id: string, inlines: Inline[]): RichDoc['blocks'][number] {
  return { id, type: 'paragraph', inlines };
}

describe('activeMarks', () => {
  it('returns marks present on EVERY char of the selection (intersection)', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          { text: 'ab', marks: [bold] },
          { text: 'cd', marks: [] },
        ]),
      ],
    };
    expect(activeMarks(doc, span(at('a', 0), at('a', 2)), null)).toEqual(['bold']);
    expect(activeMarks(doc, span(at('a', 0), at('a', 4)), null)).toEqual([]); // not all bold
  });

  it('collapsed → marks of the char before the caret', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [bold] }])] };
    expect(activeMarks(doc, span(at('a', 1), at('a', 1)), null)).toEqual(['bold']);
    expect(activeMarks(doc, span(at('a', 0), at('a', 0)), null)).toEqual([]); // start → none
  });

  it('collapsed + pending → the pending marks', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [] }])] };
    expect(activeMarks(doc, span(at('a', 0), at('a', 0)), [bold])).toEqual(['bold']);
  });

  // Issue #261: an external attachment block can omit `inlines` entirely. The
  // toolbar derives pressed-state from a selection that may span such a block —
  // the zero-length void slice must be skipped, not iterated.
  it('does not throw over a selection spanning an attachment with no inlines', () => {
    const attachment = {
      id: 'img',
      type: 'attachment',
      src: 'x.png',
    } as RichDoc['blocks'][number];
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [bold] }]), attachment] };
    const range = span(at('a', 0), at('img', 0));
    expect(() => activeMarks(doc, range, null)).not.toThrow();
    expect(activeMarks(doc, range, null)).toEqual(['bold']);
  });
});

describe('activeColors', () => {
  const red = { type: 'textColor' as const, color: 'red' };
  const blueBg = { type: 'bgColor' as const, color: 'blue' };

  it('returns the single color present on EVERY char of the selection', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'abcd', marks: [red] }])] };
    expect(activeColors(doc, span(at('a', 0), at('a', 4)), null)).toEqual({ textColor: 'red' });
  });

  it('returns {} when colors are mixed', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          { text: 'ab', marks: [red] },
          { text: 'cd', marks: [{ type: 'textColor', color: 'green' }] },
        ]),
      ],
    };
    expect(activeColors(doc, span(at('a', 0), at('a', 4)), null)).toEqual({});
  });

  it('returns {} when the color is absent on some char', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          { text: 'ab', marks: [red] },
          { text: 'cd', marks: [] },
        ]),
      ],
    };
    expect(activeColors(doc, span(at('a', 0), at('a', 4)), null)).toEqual({});
    expect(activeColors(doc, span(at('a', 0), at('a', 2)), null)).toEqual({ textColor: 'red' });
  });

  it('collapsed → color of the char before the caret', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [red] }])] };
    expect(activeColors(doc, span(at('a', 1), at('a', 1)), null)).toEqual({ textColor: 'red' });
    expect(activeColors(doc, span(at('a', 0), at('a', 0)), null)).toEqual({}); // start → none
  });

  it('collapsed + pending → reflects the pending color mark', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [] }])] };
    expect(activeColors(doc, span(at('a', 1), at('a', 1)), [red])).toEqual({ textColor: 'red' });
  });

  it('returns both textColor and bgColor when both span the range', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'abcd', marks: [red, blueBg] }])] };
    expect(activeColors(doc, span(at('a', 0), at('a', 4)), null)).toEqual({
      textColor: 'red',
      bgColor: 'blue',
    });
  });

  // Issue #261: mirror of the activeMarks guard — a selection that runs into a
  // void attachment block (no `inlines`) must not crash the color derivation.
  it('does not throw over a selection spanning an attachment with no inlines', () => {
    const attachment = {
      id: 'img',
      type: 'attachment',
      src: 'x.png',
    } as RichDoc['blocks'][number];
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [red] }]), attachment] };
    const range = span(at('a', 0), at('img', 0));
    expect(() => activeColors(doc, range, null)).not.toThrow();
    expect(activeColors(doc, range, null)).toEqual({ textColor: 'red' });
  });
});

describe('currentBlock', () => {
  it('single block → its type (+ level)', () => {
    const doc: RichDoc = { blocks: [createBlock('heading', 'H', { level: 2, id: 'a' })] };
    expect(currentBlock(doc, span(at('a', 0), at('a', 1)))).toEqual({ type: 'heading', level: 2 });
  });
  it('multi-block same type → that type', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('paragraph', 'a', { id: 'a' }),
        createBlock('paragraph', 'b', { id: 'b' }),
      ],
    };
    expect(currentBlock(doc, span(at('a', 0), at('b', 1)))).toEqual({ type: 'paragraph' });
  });
  it('multi-block mixed → null', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('paragraph', 'a', { id: 'a' }),
        createBlock('heading', 'b', { level: 1, id: 'b' }),
      ],
    };
    expect(currentBlock(doc, span(at('a', 0), at('b', 1)))).toBeNull();
  });
});

describe('runners', () => {
  it('runToggleMark toggles over the selection', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'abcd', { id: 'a' })] };
    const r = runToggleMark(doc, span(at('a', 0), at('a', 4)), bold);
    expect(r.doc.blocks[0].inlines[0].marks).toEqual([bold]);
  });

  it('runSetBlock applies to every block in the selection', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('paragraph', 'a', { id: 'a' }),
        createBlock('paragraph', 'b', { id: 'b' }),
      ],
    };
    const r = runSetBlock(doc, span(at('a', 0), at('b', 1)), { type: 'heading', level: 2 });
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['heading', 'heading']);
    expect(r.doc.blocks.map((b) => b.level)).toEqual([2, 2]);
  });

  it('runSetBlock over a mixed range converts text blocks but leaves an attachment intact', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('paragraph', 'a', { id: 'a' }),
        { id: 'v', type: 'attachment', status: 'ready', src: 'http://u/p.png', inlines: [] },
        createBlock('paragraph', 'b', { id: 'b' }),
      ],
    };
    const r = runSetBlock(doc, span(at('a', 0), at('b', 1)), { type: 'heading', level: 2 });
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['heading', 'attachment', 'heading']);
    // the attachment keeps its file fields (not corrupted into a heading)
    expect(r.doc.blocks[1].src).toBe('http://u/p.png');
  });

  it('runToggleList: not-list → list; all-list → paragraph', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'a', { id: 'a' })] };
    const on = runToggleList(doc, span(at('a', 0), at('a', 1)), 'bullet_item');
    expect(on.doc.blocks[0].type).toBe('bullet_item');
    expect(on.doc.blocks[0].depth).toBe(0);
    const off = runToggleList(on.doc, span(at('a', 0), at('a', 1)), 'bullet_item');
    expect(off.doc.blocks[0].type).toBe('paragraph');
    expect(off.doc.blocks[0].depth).toBeUndefined();
  });

  it('runIndent in/out clamps depth at 0 and only affects list items', () => {
    const doc: RichDoc = { blocks: [createBlock('bullet_item', 'a', { id: 'a', depth: 0 })] };
    const indented = runIndent(doc, span(at('a', 0), at('a', 1)), 'in');
    expect(indented.doc.blocks[0].depth).toBe(1);
    const out = runIndent(indented.doc, span(at('a', 0), at('a', 1)), 'out');
    expect(out.doc.blocks[0].depth).toBe(0);
    const clamped = runIndent(out.doc, span(at('a', 0), at('a', 1)), 'out');
    expect(clamped.doc.blocks[0].depth).toBe(0);
  });

  it('runToggleList / runIndent handle checklist items', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'a', { id: 'a' })] };
    const r = span(at('a', 0), at('a', 1));
    const on = runToggleList(doc, r, 'checklist_item');
    expect(on.doc.blocks[0]).toMatchObject({ type: 'checklist_item', depth: 0 });
    expect(runIndent(on.doc, r, 'in').doc.blocks[0].depth).toBe(1);
    const off = runToggleList(on.doc, r, 'checklist_item');
    expect(off.doc.blocks[0].type).toBe('paragraph');
  });

  it('runToggleCheck flips checked on a checklist item; other blocks unchanged', () => {
    const doc: RichDoc = {
      blocks: [
        createBlock('checklist_item', 'a', { id: 'a', depth: 0 }),
        createBlock('paragraph', 'b', { id: 'b' }),
      ],
    };
    const on = runToggleCheck(doc, 'a');
    expect(on.blocks[0].checked).toBe(true);
    expect(runToggleCheck(on, 'a').blocks[0].checked).toBe(false);
    expect(runToggleCheck(doc, 'b')).toBe(doc);
    expect(runToggleCheck(doc, 'missing')).toBe(doc);
  });
});

describe('applyExactMarks', () => {
  it('forces the range marks to exactly the given set (adds missing, removes others)', () => {
    const doc: RichDoc = {
      blocks: [para('a', [{ text: 'ab', marks: [{ type: 'italic' }] }])],
    };
    const next = applyExactMarks(doc, span(at('a', 0), at('a', 2)), [bold]);
    expect(next.blocks[0].inlines).toEqual([{ text: 'ab', marks: [bold] }]);
  });

  it('clears all marks when given an empty set', () => {
    const doc: RichDoc = {
      blocks: [para('a', [{ text: 'ab', marks: [bold, { type: 'italic' }] }])],
    };
    const next = applyExactMarks(doc, span(at('a', 0), at('a', 2)), []);
    expect(next.blocks[0].inlines).toEqual([{ text: 'ab', marks: [] }]);
  });

  it('realizes a pending textColor mark onto the range (value-carrying)', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [] }])] };
    const next = applyExactMarks(doc, span(at('a', 0), at('a', 2)), [
      { type: 'textColor', color: 'red' },
    ]);
    expect(next.blocks[0].inlines).toEqual([
      { text: 'ab', marks: [{ type: 'textColor', color: 'red' }] },
    ]);
  });

  it('clears any existing color mark when the given set omits it', () => {
    const doc: RichDoc = {
      blocks: [
        para('a', [
          {
            text: 'ab',
            marks: [
              { type: 'textColor', color: 'red' },
              { type: 'bgColor', color: 'blue' },
            ],
          },
        ]),
      ],
    };
    const next = applyExactMarks(doc, span(at('a', 0), at('a', 2)), []);
    expect(next.blocks[0].inlines).toEqual([{ text: 'ab', marks: [] }]);
  });
});

describe('runInsertDivider', () => {
  const text = (b: RichDoc['blocks'][number]) => b.inlines.map((i) => i.text).join('');
  const caret = (blockId: string, offset: number) => span(at(blockId, offset), at(blockId, offset));

  it('splits "ab|cd" into [p "ab", divider, p "cd"], caret at the start of "cd"', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'abcd', { id: 'a' })] };
    const r = runInsertDivider(doc, caret('a', 2));
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['paragraph', 'divider', 'paragraph']);
    expect(r.doc.blocks.map(text)).toEqual(['ab', '', 'cd']);
    expect(r.selection).toEqual(caret(r.doc.blocks[2].id, 0));
  });

  it('replaces an empty paragraph: [divider, p], caret in the p', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '', { id: 'a' })] };
    const r = runInsertDivider(doc, caret('a', 0));
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['divider', 'paragraph']);
    expect(r.selection).toEqual(caret(r.doc.blocks[1].id, 0));
  });

  it('at the end of a heading, the trailing block is an empty paragraph', () => {
    const doc: RichDoc = { blocks: [createBlock('heading', 'Title', { id: 'h', level: 1 })] };
    const r = runInsertDivider(doc, caret('h', 5));
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['heading', 'divider', 'paragraph']);
    expect(r.selection).toEqual(caret(r.doc.blocks[2].id, 0));
  });

  it('deletes a non-collapsed selection first', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', 'abcd', { id: 'a' })] };
    const r = runInsertDivider(doc, span(at('a', 1), at('a', 3)));
    expect(r.doc.blocks.map(text)).toEqual(['a', '', 'd']);
  });
});

describe('inline code exclusivity', () => {
  it('applying code strips bold/italic/underline/strike/colors but keeps the link', () => {
    const link = { type: 'link' as const, href: 'https://x.y' };
    const doc: RichDoc = {
      blocks: [
        para('a', [
          {
            text: 'abc',
            marks: [bold, { type: 'italic' }, { type: 'textColor', color: 'red' }, link],
          },
        ]),
      ],
    };
    const r = runToggleMark(doc, span(at('a', 0), at('a', 3)), { type: 'code' });
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'abc', marks: [link, { type: 'code' }] }]);
  });

  it('removing code leaves other marks alone', () => {
    const doc: RichDoc = { blocks: [para('a', [{ text: 'ab', marks: [{ type: 'code' }] }])] };
    const r = runToggleMark(doc, span(at('a', 0), at('a', 2)), { type: 'code' });
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'ab', marks: [] }]);
  });
});

describe('runSetCodeLanguage', () => {
  const code = (language?: string): RichDoc => ({
    blocks: [{ id: 'c', type: 'code_block', inlines: [{ text: 'x', marks: [] }], language }],
  });
  it('sets, clears (key removed) and no-ops', () => {
    expect(runSetCodeLanguage(code(), 'c', 'python').blocks[0].language).toBe('python');
    expect('language' in runSetCodeLanguage(code('go'), 'c', undefined).blocks[0]).toBe(false);
    const same = code('go');
    expect(runSetCodeLanguage(same, 'c', 'go')).toBe(same);
    const para: RichDoc = docFromTextBlock();
    expect(runSetCodeLanguage(para, 'p', 'go')).toBe(para);
  });
  function docFromTextBlock(): RichDoc {
    return { blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'x', marks: [] }] }] };
  }
});

describe('runCodeIndent', () => {
  const code = (text: string): RichDoc => ({
    blocks: [{ id: 'c', type: 'code_block', inlines: [{ text, marks: [] }] }],
  });
  const text = (d: RichDoc) => d.blocks[0].inlines.map((r) => r.text).join('');
  it('indents every line the selection touches and shifts the selection', () => {
    const r = runCodeIndent(code('ab\ncd\nef'), span(at('c', 1), at('c', 4)), 'in');
    expect(text(r.doc)).toBe('  ab\n  cd\nef');
    expect(r.selection).toEqual(span(at('c', 3), at('c', 8)));
  });
  it('outdents up to two leading spaces per line', () => {
    const r = runCodeIndent(code('   ab\n cd\nef'), span(at('c', 4), at('c', 8)), 'out');
    expect(text(r.doc)).toBe(' ab\ncd\nef');
    expect(r.selection).toEqual(span(at('c', 2), at('c', 5)));
  });
  it('outdent with a collapsed caret affects only its line; nothing to remove = same doc', () => {
    const r = runCodeIndent(code('ab\n  cd'), span(at('c', 5), at('c', 5)), 'out');
    expect(text(r.doc)).toBe('ab\ncd');
    expect(r.selection).toEqual(span(at('c', 3), at('c', 3)));
    const flat = code('ab');
    expect(runCodeIndent(flat, span(at('c', 1), at('c', 1)), 'out').doc).toBe(flat);
  });
});

describe('container commands', () => {
  type B = RichDoc['blocks'][number];
  const p = (id: string, text: string, parent?: string): B =>
    createBlock('paragraph', text, { id, parent });
  const callout = (id: string, parent?: string): B => createBlock('callout', '', { id, parent });
  const toggle = (id: string, text: string, parent?: string): B =>
    createBlock('toggle', text, { id, parent });
  const shape = (d: RichDoc) => d.blocks.map((b) => [b.id, b.type, b.parent]);
  const caret = (id: string, offset: number) => span(at(id, offset), at(id, offset));

  describe('runWrap', () => {
    it("wraps the caret's block in a callout (fresh id, caret kept)", () => {
      const d: RichDoc = { blocks: [p('a', 'one'), p('b', 'two')] };
      const r = runWrap(d, caret('a', 2), 'callout');
      const c = r.doc.blocks[0];
      expect(c).toMatchObject({ type: 'callout' });
      expect(shape(r.doc)).toEqual([
        [c.id, 'callout', undefined],
        ['a', 'paragraph', c.id],
        ['b', 'paragraph', undefined],
      ]);
      expect(r.selection).toEqual(caret('a', 2));
    });

    it("wraps a list item's whole unit (its nested items come along)", () => {
      const d: RichDoc = {
        blocks: [
          createBlock('bullet_item', 'a', { id: 'a', depth: 0 }),
          createBlock('bullet_item', 'a1', { id: 'a1', depth: 1 }),
          createBlock('bullet_item', 'b', { id: 'b', depth: 0 }),
        ],
      };
      const r = runWrap(d, caret('a', 0), 'callout');
      const c = r.doc.blocks[0].id;
      expect(shape(r.doc).slice(1)).toEqual([
        ['a', 'bullet_item', c],
        ['a1', 'bullet_item', c],
        ['b', 'bullet_item', undefined],
      ]);
    });

    it('wraps every top-level unit a selection touches, also across a container edge', () => {
      const d: RichDoc = {
        blocks: [p('x', 'x'), callout('c'), p('a', 'in', 'c'), p('y', 'y'), p('z', 'z')],
      };
      const r = runWrap(d, span(at('a', 1), at('y', 1)), 'callout');
      const w = r.doc.blocks[1].id;
      expect(shape(r.doc)).toEqual([
        ['x', 'paragraph', undefined],
        [w, 'callout', undefined],
        ['c', 'callout', w],
        ['a', 'paragraph', 'c'],
        ['y', 'paragraph', w],
        ['z', 'paragraph', undefined],
      ]);
    });

    it("a toggle takes a first paragraph's text (and id) as its summary, plus one empty child", () => {
      const d: RichDoc = { blocks: [p('a', 'Title'), p('b', 'x')] };
      const r = runWrap(d, caret('a', 3), 'toggle');
      expect(r.doc.blocks[0]).toMatchObject({
        id: 'a',
        type: 'toggle',
        inlines: [{ text: 'Title' }],
      });
      expect(r.doc.blocks[1]).toMatchObject({ type: 'paragraph', parent: 'a' });
      expect(blockLen(r.doc.blocks[1])).toBe(0);
      expect(r.doc.blocks[2].id).toBe('b');
      expect(r.selection).toEqual(caret('a', 3));
    });

    it('a toggle over a non-paragraph keeps the block as its body under an empty summary', () => {
      const d: RichDoc = { blocks: [createBlock('heading', 'H', { id: 'h', level: 2 })] };
      const r = runWrap(d, caret('h', 0), 'toggle');
      const t = r.doc.blocks[0];
      expect(t).toMatchObject({ type: 'toggle', inlines: [{ text: '' }] });
      expect(shape(r.doc)).toEqual([
        [t.id, 'toggle', undefined],
        ['h', 'heading', t.id],
      ]);
    });

    it('keeps the wrap inside the enclosing container', () => {
      const d: RichDoc = { blocks: [callout('c'), p('a', 'a', 'c'), p('b', 'b', 'c')] };
      const r = runWrap(d, caret('b', 0), 'toggle');
      expect(shape(r.doc)).toEqual([
        ['c', 'callout', undefined],
        ['a', 'paragraph', 'c'],
        ['b', 'toggle', 'c'],
        [r.doc.blocks[3].id, 'paragraph', 'b'],
      ]);
    });

    it('is a no-op on a toggle summary turned into a toggle, and on an unknown block', () => {
      const d: RichDoc = { blocks: [toggle('t', 'S'), p('k', 'k', 't')] };
      expect(runWrap(d, caret('t', 0), 'toggle').doc).toBe(d);
      expect(runWrap(d, caret('nope', 0), 'callout').doc).toBe(d);
    });

    it('refuses a wrap that would nest past MAX_CONTAINER_DEPTH (18 wraps → depth stays 16)', () => {
      let d: RichDoc = { blocks: [p('a', 'x')] };
      const before: RichDoc[] = [];
      for (let i = 0; i < 18; i += 1) {
        before.push(d);
        d = runWrap(d, caret('a', 0), 'callout').doc;
      }
      // Stored chain above `a`, read without the engine's cap.
      const parentOf = new Map(d.blocks.map((b) => [b.id, b.parent]));
      let depth = 0;
      for (let q = parentOf.get('a'); q !== undefined && depth < 100; q = parentOf.get(q))
        depth += 1;
      expect(depth).toBe(MAX_CONTAINER_DEPTH);
      expect(d).toBe(before[17]); // wraps 17 and 18 were no-ops (same ref)
      // A toggle wrap at the cap (its summary's body would sit at depth 17) is refused too.
      expect(runWrap(d, caret('a', 0), 'toggle').doc).toBe(d);
    });

    it('never wraps a void-only selection awkwardly: a divider is wrapped like any block', () => {
      const d: RichDoc = { blocks: [createBlock('divider', '', { id: 'd' }), p('a', 'a')] };
      const r = runWrap(d, caret('d', 0), 'callout');
      expect(r.doc.blocks[1]).toMatchObject({ id: 'd', parent: r.doc.blocks[0].id });
    });
  });

  describe('runUnwrap', () => {
    it("lifts a callout's children to its own parent; caret at the first child", () => {
      const d: RichDoc = {
        blocks: [callout('o'), callout('c', 'o'), p('a', 'a', 'c'), p('b', 'b', 'c')],
      };
      const r = runUnwrap(d, 'c');
      expect(shape(r.doc)).toEqual([
        ['o', 'callout', undefined],
        ['a', 'paragraph', 'o'],
        ['b', 'paragraph', 'o'],
      ]);
      expect(r.selection).toEqual(caret('a', 0));
    });
    it('a toggle leaves its summary as a paragraph (same id)', () => {
      const d: RichDoc = { blocks: [toggle('t', 'Sum'), p('k', 'k', 't')] };
      const r = runUnwrap(d, 't');
      expect(shape(r.doc)).toEqual([
        ['t', 'paragraph', undefined],
        ['k', 'paragraph', undefined],
      ]);
    });
    it('an empty callout becomes an empty paragraph holding the caret', () => {
      const d: RichDoc = { blocks: [callout('c'), p('x', 'x')] };
      const r = runUnwrap(d, 'c');
      expect(r.doc.blocks).toHaveLength(2);
      expect(r.doc.blocks[0]).toMatchObject({ type: 'paragraph' });
      expect(r.doc.blocks[0].parent).toBeUndefined();
      expect(r.selection).toEqual(caret(r.doc.blocks[0].id, 0));
    });
    it('an empty toggle becomes its summary paragraph, caret at its end', () => {
      const d: RichDoc = { blocks: [toggle('t', 'Sum')] };
      const r = runUnwrap(d, 't');
      expect(shape(r.doc)).toEqual([['t', 'paragraph', undefined]]);
      expect(r.selection).toEqual(caret('t', 3));
    });
    it('is a no-op for a non-container', () => {
      const d: RichDoc = { blocks: [p('a', 'a')] };
      expect(runUnwrap(d, 'a').doc).toBe(d);
    });
  });

  describe('tone and icon', () => {
    const d: RichDoc = { blocks: [callout('c'), p('a', 'a', 'c')] };
    it('sets a tone; same ref when unchanged or not a callout', () => {
      expect(runSetCalloutTone(d, 'c', 'danger').blocks[0].tone).toBe('danger');
      expect(runSetCalloutTone(d, 'c', 'info')).toBe(d); // absent = info
      expect(runSetCalloutTone(d, 'a', 'danger')).toBe(d);
    });
    it('sets and removes an icon; rejects a non-emoji', () => {
      const withIcon = runSetCalloutIcon(d, 'c', '🔥');
      expect(withIcon.blocks[0].icon).toBe('🔥');
      const removed = runSetCalloutIcon(withIcon, 'c', undefined);
      expect('icon' in removed.blocks[0]).toBe(false);
      expect(runSetCalloutIcon(d, 'c', '<b>')).toBe(d);
      expect(runSetCalloutIcon(d, 'c', undefined)).toBe(d);
    });
  });

  describe('Enter / Backspace at container edges', () => {
    it('Enter on an empty last child moves it after the container (same parent as the container)', () => {
      const d: RichDoc = {
        blocks: [callout('o'), callout('c', 'o'), p('a', 'a', 'c'), p('e', '', 'c'), p('x', 'x')],
      };
      const r = runContainerEnter(d, caret('e', 0))!;
      expect(shape(r.doc)).toEqual([
        ['o', 'callout', undefined],
        ['c', 'callout', 'o'],
        ['a', 'paragraph', 'c'],
        ['e', 'paragraph', 'o'],
        ['x', 'paragraph', undefined],
      ]);
      expect(r.selection).toEqual(caret('e', 0));
    });
    it('Enter on an empty only child keeps it (well-formed) and opens a paragraph after', () => {
      const d: RichDoc = { blocks: [toggle('t', 'S'), p('e', '', 't')] };
      const r = runContainerEnter(d, caret('e', 0))!;
      const n = r.doc.blocks[2];
      expect(shape(r.doc)).toEqual([
        ['t', 'toggle', undefined],
        ['e', 'paragraph', 't'],
        [n.id, 'paragraph', undefined],
      ]);
      expect(r.selection).toEqual(caret(n.id, 0));
    });
    it('Enter elsewhere is not a container exit', () => {
      const d: RichDoc = { blocks: [callout('c'), p('e', '', 'c'), p('a', 'a', 'c'), p('x', '')] };
      expect(runContainerEnter(d, caret('e', 0))).toBeNull(); // not last
      expect(runContainerEnter(d, caret('a', 1))).toBeNull(); // not empty
      expect(runContainerEnter(d, caret('x', 0))).toBeNull(); // top level
    });
    it('runExitContainer inserts a paragraph after the subtree, at the container level', () => {
      const d: RichDoc = { blocks: [callout('o'), callout('c', 'o'), p('x', 'x')] };
      const r = runExitContainer(d, 'c');
      const n = r.doc.blocks[2];
      expect(n).toMatchObject({ type: 'paragraph', parent: 'o' });
      expect(r.selection).toEqual(caret(n.id, 0));
    });
    it('Backspace at the start of an empty only child unwraps the container', () => {
      const d: RichDoc = { blocks: [callout('c'), p('e', '', 'c'), p('x', 'x')] };
      const r = runContainerBackspace(d, caret('e', 0))!;
      expect(shape(r.doc)).toEqual([
        ['e', 'paragraph', undefined],
        ['x', 'paragraph', undefined],
      ]);
      expect(r.selection).toEqual(caret('e', 0));
    });
    it('Backspace at an empty toggle summary with an empty body turns it into a paragraph', () => {
      for (const d of [
        { blocks: [toggle('t', ''), p('e', '', 't')] },
        { blocks: [toggle('t', '')] },
      ] as RichDoc[]) {
        const r = runContainerBackspace(d, caret('t', 0))!;
        expect(shape(r.doc)).toEqual([['t', 'paragraph', undefined]]);
        expect(r.selection).toEqual(caret('t', 0));
      }
    });
    it('Backspace elsewhere is not a container edit', () => {
      const d: RichDoc = {
        blocks: [p('x', 'x'), callout('c'), p('e', '', 'c'), p('a', 'a', 'c')],
      };
      expect(runContainerBackspace(d, caret('a', 0))).toBeNull(); // not the first child
      expect(runContainerBackspace(d, caret('x', 0))).toBeNull(); // top level
      expect(runContainerBackspace(d, caret('e', 1))).toBeNull(); // not at offset 0
    });
    it('Backspace at the start of a toggle summary unwraps it (summary → paragraph, body lifted)', () => {
      for (const summary of ['Sum', '']) {
        const d: RichDoc = {
          blocks: [callout('o'), toggle('t', summary, 'o'), p('k', 'k', 't'), p('z', 'z', 'o')],
        };
        const r = runContainerBackspace(d, caret('t', 0))!;
        expect(shape(r.doc)).toEqual([
          ['o', 'callout', undefined],
          ['t', 'paragraph', 'o'],
          ['k', 'paragraph', 'o'],
          ['z', 'paragraph', 'o'],
        ]);
        expect(r.selection).toEqual(caret('t', 0));
      }
    });
    it("Backspace at the start of a container's first child lifts that unit out above it", () => {
      const flat: RichDoc = { blocks: [callout('c'), p('a', 'a', 'c'), p('b', 'b', 'c')] };
      const r = runContainerBackspace(flat, caret('a', 0))!;
      expect(shape(r.doc)).toEqual([
        ['a', 'paragraph', undefined],
        ['c', 'callout', undefined],
        ['b', 'paragraph', 'c'],
      ]);
      expect(r.selection).toEqual(caret('a', 0));
      // Nested: one level out, into the enclosing callout.
      const nested: RichDoc = {
        blocks: [callout('o'), callout('c', 'o'), p('a', 'a', 'c'), p('b', 'b', 'c')],
      };
      expect(shape(runContainerBackspace(nested, caret('a', 0))!.doc)).toEqual([
        ['o', 'callout', undefined],
        ['a', 'paragraph', 'o'],
        ['c', 'callout', 'o'],
        ['b', 'paragraph', 'c'],
      ]);
      // An empty first child with siblings lifts too.
      const empty: RichDoc = { blocks: [callout('c'), p('e', '', 'c'), p('b', 'b', 'c')] };
      expect(shape(runContainerBackspace(empty, caret('e', 0))!.doc)[0]).toEqual([
        'e',
        'paragraph',
        undefined,
      ]);
    });
    it("Backspace at the start of a toggle body's first text child merges it into the summary", () => {
      const d: RichDoc = {
        blocks: [
          callout('o'),
          toggle('t', 'Sum', 'o'),
          createBlock('bullet_item', 'a', { id: 'a', depth: 0, parent: 't' }),
          createBlock('bullet_item', 'a1', { id: 'a1', depth: 1, parent: 't' }),
          p('b', 'b', 't'),
        ],
      };
      const r = runContainerBackspace(d, caret('a', 0))!;
      expect(shape(r.doc)).toEqual([
        ['o', 'callout', undefined],
        ['t', 'toggle', 'o'],
        ['a1', 'bullet_item', 't'],
        ['b', 'paragraph', 't'],
      ]);
      expect(blockLen(r.doc.blocks[1])).toBe(4); // "Suma"
      expect(r.selection).toEqual(caret('t', 3));
    });
    it("Backspace at the start of a toggle body's first code block / container only moves the caret to the summary end", () => {
      for (const first of [
        createBlock('code_block', 'x', { id: 'f', parent: 't' }),
        callout('f', 't'),
      ]) {
        const d: RichDoc = { blocks: [toggle('t', 'Sum'), first, p('b', 'b', 't')] };
        const r = runContainerBackspace(d, caret('f', 0))!;
        expect(r.doc).toBe(d);
        expect(r.selection).toEqual(caret('t', 3));
      }
    });
    it("Backspace at the start of a callout's only (non-empty) child unwraps the callout", () => {
      const d: RichDoc = { blocks: [callout('c'), p('a', 'a', 'c'), p('x', 'x')] };
      const r = runContainerBackspace(d, caret('a', 0))!;
      expect(shape(r.doc)).toEqual([
        ['a', 'paragraph', undefined],
        ['x', 'paragraph', undefined],
      ]);
      expect(r.selection).toEqual(caret('a', 0));
    });
  });
});

function blockLen(b: RichDoc['blocks'][number]) {
  return b.inlines.reduce((n, r) => n + r.text.length, 0);
}

describe('pre-push r1: partial callout copy / cut, container-safe divider', () => {
  type B = RichDoc['blocks'][number];
  const p = (id: string, text: string, parent?: string): B =>
    createBlock('paragraph', text, { id, parent });
  const callout = (id: string, parent?: string): B => createBlock('callout', '', { id, parent });
  const toggle = (id: string, text: string, parent?: string): B =>
    createBlock('toggle', text, { id, parent });
  const text = (d: RichDoc) =>
    d.blocks.map((b) => [
      b.type,
      blockLen(b) ? b.inlines.map((r) => r.text).join('') : '',
      b.parent,
    ]);
  const never = () => false;
  const calloutDoc = (): RichDoc => ({
    blocks: [
      p('x', 'x'),
      callout('c'),
      p('a', 'Hello world', 'c'),
      p('b', 'More', 'c'),
      p('y', 'y'),
    ],
  });

  it('a selection starting at a callout’s first line start but ending inside it copies / cuts only that text', () => {
    const d = calloutDoc();
    const range = span(at('a', 0), at('a', 5));
    const s = selectionSlice(d, range, never);
    expect(s.whole).toEqual([]);
    expect(s.doc.blocks.map((b) => b.type)).toEqual(['paragraph']);
    expect(s.text).toBe('Hello');
    const r = cutSlice(d, range, s.whole);
    expect(text(r.doc)).toEqual([
      ['paragraph', 'x', undefined],
      ['callout', '', undefined],
      ['paragraph', ' world', 'c'],
      ['paragraph', 'More', 'c'],
      ['paragraph', 'y', undefined],
    ]);
  });

  it('a selection ending at a callout’s last line end but starting inside it copies / cuts only that text', () => {
    const d = calloutDoc();
    const range = span(at('a', 6), at('b', 4));
    const s = selectionSlice(d, range, never);
    expect(s.whole).toEqual([]);
    expect(s.doc.blocks.some((b) => b.type === 'callout')).toBe(false);
    expect(s.text).toBe('world\nMore');
    const r = cutSlice(d, range, s.whole);
    expect(text(r.doc)).toEqual([
      ['paragraph', 'x', undefined],
      ['callout', '', undefined],
      ['paragraph', 'Hello ', 'c'],
      ['paragraph', 'y', undefined],
    ]);
  });

  it('a selection covering a callout’s whole content takes the callout', () => {
    const d = calloutDoc();
    const range = span(at('a', 0), at('b', 4));
    const s = selectionSlice(d, range, never);
    expect(s.whole).toEqual(['c']);
    expect(s.doc.blocks.map((b) => b.type)).toEqual(['callout', 'paragraph', 'paragraph']);
    expect(text(cutSlice(d, range, s.whole).doc)).toEqual([
      ['paragraph', 'x', undefined],
      ['paragraph', 'y', undefined],
    ]);
  });

  it('across two callouts: the fully covered one is taken whole, the partial one only its text', () => {
    const d: RichDoc = {
      blocks: [
        callout('c1'),
        p('a', 'one', 'c1'),
        callout('c2'),
        p('b', 'two', 'c2'),
        p('z', 'z', 'c2'),
      ],
    };
    const range = span(at('a', 0), at('b', 2));
    const s = selectionSlice(d, range, never);
    expect(s.whole).toEqual(['c1']);
    expect(s.text).toBe('one\ntw');
    const r = cutSlice(d, range, s.whole);
    expect(text(r.doc)).toEqual([
      ['callout', '', undefined],
      ['paragraph', 'o', 'c2'],
      ['paragraph', 'z', 'c2'],
    ]);
    // …and the reverse: partial first callout, then all of the second
    const range2 = span(at('a', 1), at('z', 1));
    const s2 = selectionSlice(d, range2, never);
    expect(s2.whole).toEqual(['c2']); // c1 partial; c2 covered from before it
    expect(s2.text).toBe('ne\ntwo\nz');
    // Cut removes exactly what copy took: c1's tail and all of c2, shell included.
    expect(text(cutSlice(d, range2, s2.whole).doc)).toEqual([
      ['callout', '', undefined],
      ['paragraph', 'o', 'c1'],
    ]);
  });

  it('a range ending on a callout block copies what cut deletes (the callout’s text, snapped like deleteRange)', () => {
    // Found by the container fuzz test (seed 18).
    const d: RichDoc = { blocks: [p('x', 'a'), callout('c'), p('k', 'abc', 'c')] };
    const range = span(at('x', 0), at('c', 0));
    const s = selectionSlice(d, range, never);
    expect(s.text).toBe('a\nabc');
    expect(s.whole).toEqual(['c']);
    expect(text(cutSlice(d, range, s.whole).doc)).toEqual([['paragraph', '', undefined]]);
  });

  it('cutting from before a callout through the end of its last line removes the callout shell too', () => {
    const d = calloutDoc();
    const range = span(at('x', 1), at('b', 4));
    const s = selectionSlice(d, range, never);
    expect(s.whole).toEqual(['c']);
    expect(s.doc.blocks.map((b) => b.type)).toEqual([
      'paragraph',
      'callout',
      'paragraph',
      'paragraph',
    ]);
    expect(text(cutSlice(d, range, s.whole).doc)).toEqual([
      ['paragraph', 'x', undefined],
      ['paragraph', 'y', undefined],
    ]);
  });

  const box = (): RichDoc => ({ blocks: [callout('C'), p('P', 'pp', 'C'), p('Q', 'qq', 'C')] });
  const caret = (id: string, o: number) => span(at(id, o), at(id, o));
  const parents = (d: RichDoc) => d.blocks.map((b) => [b.type, b.parent]);

  it('runInsertDivider at a callout child’s start keeps the divider in the callout', () => {
    const r = runInsertDivider(box(), caret('P', 0));
    expect(parents(r.doc)).toEqual([
      ['callout', undefined],
      ['divider', 'C'],
      ['paragraph', 'C'],
      ['paragraph', 'C'],
    ]);
  });

  it('runInsertDivider at a callout child’s end keeps the divider and the new paragraph in the callout', () => {
    const r = runInsertDivider(box(), caret('P', 2));
    expect(parents(r.doc)).toEqual([
      ['callout', undefined],
      ['paragraph', 'C'],
      ['divider', 'C'],
      ['paragraph', 'C'],
      ['paragraph', 'C'],
    ]);
    expect(r.selection).toEqual(caret(r.doc.blocks[3].id, 0));
  });

  it('runInsertDivider in a toggle summary opens its body with the divider', () => {
    for (const o of [0, 3]) {
      const d: RichDoc = { blocks: [toggle('T', 'Sum'), p('B', 'b', 'T')] };
      const r = runInsertDivider(d, caret('T', o));
      expect(parents(r.doc)).toEqual([
        ['toggle', undefined],
        ['divider', 'T'],
        ['paragraph', 'T'],
        ['paragraph', 'T'],
      ]);
      expect(r.doc.blocks[0].inlines[0].text).toBe('Sum');
      expect(r.selection).toEqual(caret(r.doc.blocks[2].id, 0));
    }
  });

  it('runInsertDivider with the caret on a callout block lands inside the callout', () => {
    const r = runInsertDivider(box(), caret('C', 0));
    expect(r.doc.blocks[0]).toMatchObject({ type: 'callout', inlines: [{ text: '', marks: [] }] });
    expect(r.doc.blocks.slice(1).every((b) => b.parent === 'C')).toBe(true);
  });
});

describe('link ↔ card ↔ embed conversions', () => {
  const YT = 'https://youtu.be/dQw4w9WgXcQ';
  const linkP = (href: string, extra = {}): RichDoc => ({
    blocks: [
      { id: 'c', type: 'callout', inlines: [{ text: '', marks: [] }] },
      {
        id: 'p',
        type: 'paragraph',
        parent: 'c',
        inlines: [{ text: 'watch', marks: [{ type: 'link', href }] }],
        ...extra,
      },
    ],
  });

  it('toLinkCard turns a link-only paragraph (or a card on the same href) into a card, keeping id/parent', () => {
    const card = toLinkCard(linkP(YT), 'p', YT, { title: 'T', siteName: 'S' });
    expect(card.blocks[1]).toMatchObject({
      id: 'p',
      parent: 'c',
      type: 'linkCard',
      href: YT,
      title: 'T',
    });
    // Refresh replaces the snapshot.
    const again = toLinkCard(card, 'p', YT, { title: 'U' });
    expect(again.blocks[1]).toMatchObject({ type: 'linkCard', title: 'U' });
    expect(again.blocks[1].siteName).toBeUndefined();
  });

  it('toLinkCard is a same-ref no-op for another href, a missing id or a non-link block', () => {
    const d = linkP(YT);
    expect(toLinkCard(d, 'p', 'https://other.test/', { title: 'T' })).toBe(d);
    expect(toLinkCard(d, 'nope', YT, { title: 'T' })).toBe(d);
    expect(toLinkCard(d, 'c', YT, { title: 'T' })).toBe(d);
  });

  it('toEmbed needs a provider that matches the paragraph link', () => {
    const d = linkP(YT);
    expect(toEmbed(d, 'p', embedProviders.youtube).blocks[1]).toMatchObject({
      id: 'p',
      parent: 'c',
      type: 'embed',
      provider: 'youtube',
      href: YT,
    });
    expect(toEmbed(d, 'p', embedProviders.vimeo)).toBe(d);
  });

  it('toLink turns a card / embed back into a link paragraph (text = title, else href)', () => {
    const card = toLinkCard(linkP(YT), 'p', YT, { title: 'T' });
    expect(toLink(card, 'p').blocks[1]).toEqual({
      id: 'p',
      type: 'paragraph',
      parent: 'c',
      inlines: [{ text: 'T', marks: [{ type: 'link', href: YT }] }],
    });
    const embed = toEmbed(linkP(YT), 'p', embedProviders.youtube);
    expect(toLink(embed, 'p').blocks[1].inlines[0].text).toBe(YT);
    const d = linkP(YT);
    expect(toLink(d, 'p')).toBe(d);
  });
});
