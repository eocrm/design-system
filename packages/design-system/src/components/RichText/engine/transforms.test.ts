import {
  insertText,
  deleteRange,
  splitBlock,
  mergeBlockBackward,
  applyMark,
  removeMark,
  toggleMark,
  setBlockType,
  insertFragment,
  insertMention,
  setColorMark,
} from './transforms';
import { createBlock } from './model';
import { runsText } from './inlines';
import { MAX_CONTAINER_DEPTH } from './containers';
import type { RichDoc, Range, Block } from './model';

/** Deepest stored `parent` chain (containers above a block), read without the engine's cap. */
const maxStoredDepth = (d: RichDoc) => {
  const parentOf = new Map(d.blocks.map((b) => [b.id, b.parent]));
  return Math.max(
    ...d.blocks.map((b) => {
      let n = 0;
      for (let q = b.parent; q !== undefined && n < 100; q = parentOf.get(q)) n += 1;
      return n;
    }),
  );
};

const p = (text: string, id: string) => createBlock('paragraph', text, { id });
const doc = (...texts: [string, string][]): RichDoc => ({
  blocks: texts.map(([t, id]) => p(t, id)),
});
const at = (blockId: string, offset: number) => ({ blockId, offset });
const span = (
  a: { blockId: string; offset: number },
  f: { blockId: string; offset: number },
): Range => ({ anchor: a, focus: f });

describe('transforms', () => {
  it('insertText inserts mid-run and moves the caret', () => {
    const r = insertText(doc(['ac', 'a']), at('a', 1), 'b');
    expect(runsText(r.doc.blocks[0].inlines)).toBe('abc');
    expect(r.selection.focus).toEqual(at('a', 2));
  });

  it('insertText inherits the marks of the char before the caret', () => {
    const d: RichDoc = {
      blocks: [{ id: 'a', type: 'paragraph', inlines: [{ text: 'X', marks: [{ type: 'bold' }] }] }],
    };
    const r = insertText(d, at('a', 1), 'y');
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'Xy', marks: [{ type: 'bold' }] }]);
  });

  it('insertText after a link appends UNLINKED text, leaving the link intact', () => {
    // The defect this pins: the typed char used to land inside the link's text
    // while its href stayed put, so under `renderLink` (which renders from the
    // href) it was invisible and the caret appeared frozen against the chip.
    const href = 'https://x.test/contacts/01ab';
    const d: RichDoc = {
      blocks: [
        { id: 'a', type: 'paragraph', inlines: [{ text: href, marks: [{ type: 'link', href }] }] },
      ],
    };
    const r = insertText(d, at('a', href.length), 'X');
    expect(r.doc.blocks[0].inlines).toEqual([
      { text: href, marks: [{ type: 'link', href }] },
      { text: 'X', marks: [] },
    ]);
    expect(r.selection.focus).toEqual(at('a', href.length + 1));
  });

  it('insertText inside a link still extends the link', () => {
    const href = 'https://x.test/';
    const d: RichDoc = {
      blocks: [
        { id: 'a', type: 'paragraph', inlines: [{ text: 'abc', marks: [{ type: 'link', href }] }] },
      ],
    };
    const r = insertText(d, at('a', 1), 'X');
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'aXbc', marks: [{ type: 'link', href }] }]);
  });

  it('deleteRange within a block removes the span', () => {
    const r = deleteRange(doc(['abcd', 'a']), span(at('a', 1), at('a', 3)));
    expect(runsText(r.doc.blocks[0].inlines)).toBe('ad');
    expect(r.selection.focus).toEqual(at('a', 1));
  });

  it('deleteRange across blocks merges the partial first + last', () => {
    const r = deleteRange(doc(['hello', 'a'], ['world', 'b']), span(at('a', 2), at('b', 3)));
    expect(r.doc.blocks).toHaveLength(1);
    expect(runsText(r.doc.blocks[0].inlines)).toBe('held');
  });

  it('deleteRange collapsed is a no-op', () => {
    const d = doc(['ab', 'a']);
    const r = deleteRange(d, span(at('a', 1), at('a', 1)));
    expect(r.doc).toBe(d);
  });

  it('splitBlock splits into two same-typed blocks', () => {
    const r = splitBlock(doc(['abcd', 'a']), at('a', 2));
    expect(r.doc.blocks.map((b) => runsText(b.inlines))).toEqual(['ab', 'cd']);
    expect(r.selection.focus.offset).toBe(0);
    expect(r.doc.blocks[1].type).toBe('paragraph');
  });

  it('mergeBlockBackward joins a block into the previous one', () => {
    const r = mergeBlockBackward(doc(['ab', 'a'], ['cd', 'b']), 'b');
    expect(r.doc.blocks).toHaveLength(1);
    expect(runsText(r.doc.blocks[0].inlines)).toBe('abcd');
    expect(r.selection.focus).toEqual(at('a', 2));
  });

  it('mergeBlockBackward on the first block is a no-op', () => {
    const d = doc(['ab', 'a']);
    expect(mergeBlockBackward(d, 'a').doc).toBe(d);
  });

  it('applyMark splits runs and marks the range', () => {
    const r = applyMark(doc(['abcd', 'a']), span(at('a', 1), at('a', 3)), { type: 'bold' });
    expect(r.doc.blocks[0].inlines).toEqual([
      { text: 'a', marks: [] },
      { text: 'bc', marks: [{ type: 'bold' }] },
      { text: 'd', marks: [] },
    ]);
  });

  it('toggleMark removes when the whole range already has the mark, else adds', () => {
    const bolded = applyMark(doc(['abcd', 'a']), span(at('a', 0), at('a', 4)), {
      type: 'bold',
    }).doc;
    const r = toggleMark(bolded, span(at('a', 0), at('a', 4)), { type: 'bold' });
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'abcd', marks: [] }]);
    const r2 = toggleMark(doc(['abcd', 'a']), span(at('a', 0), at('a', 2)), { type: 'bold' });
    expect(r2.doc.blocks[0].inlines[0]).toEqual({ text: 'ab', marks: [{ type: 'bold' }] });
  });

  it('removeMark clears a mark over the range', () => {
    const bolded = applyMark(doc(['abcd', 'a']), span(at('a', 0), at('a', 4)), {
      type: 'bold',
    }).doc;
    const r = removeMark(bolded, span(at('a', 1), at('a', 3)), 'bold');
    expect(r.doc.blocks[0].inlines).toEqual([
      { text: 'a', marks: [{ type: 'bold' }] },
      { text: 'bc', marks: [] },
      { text: 'd', marks: [{ type: 'bold' }] },
    ]);
  });

  it('setBlockType changes type + attrs, preserving content and dropping irrelevant attrs', () => {
    const r = setBlockType(doc(['title', 'a']), 'a', { type: 'heading', level: 2 });
    expect(r.doc.blocks[0].type).toBe('heading');
    expect(r.doc.blocks[0].level).toBe(2);
    const back = setBlockType(r.doc, 'a', { type: 'paragraph' });
    expect(back.doc.blocks[0].level).toBeUndefined();
  });
});

describe('setColorMark', () => {
  // Marks-reading helper: the textColor/bgColor marks of the first run.
  const colorMarksOf = (out: RichDoc, type: 'textColor' | 'bgColor') =>
    out.blocks[0].inlines[0].marks.filter((m) => m.type === type);

  const d = doc(['abcd', 'a']);
  const full = span(at('a', 0), at('a', 4));

  it('adds a color mark across the range', () => {
    const r = setColorMark(d, full, 'textColor', 'red');
    expect(r.blocks[0].inlines).toEqual([
      { text: 'abcd', marks: [{ type: 'textColor', color: 'red' }] },
    ]);
  });

  it('replaces (the run carries exactly one textColor)', () => {
    const red = setColorMark(d, full, 'textColor', 'red');
    const blue = setColorMark(red, full, 'textColor', 'blue');
    expect(colorMarksOf(blue, 'textColor')).toEqual([{ type: 'textColor', color: 'blue' }]);
  });

  it('clears with a null key', () => {
    const red = setColorMark(d, full, 'textColor', 'red');
    const cleared = setColorMark(red, full, 'textColor', null);
    expect(cleared.blocks[0].inlines).toEqual([{ text: 'abcd', marks: [] }]);
  });

  it('works the same for bgColor', () => {
    const r = setColorMark(d, full, 'bgColor', 'green');
    expect(colorMarksOf(r, 'bgColor')).toEqual([{ type: 'bgColor', color: 'green' }]);
  });
});

describe('insertFragment', () => {
  const fpara = (id: string, text: string) => createBlock('paragraph', text, { id });
  const fat = (blockId: string, offset: number) => ({ blockId, offset });
  const fcollapsed = (blockId: string, offset: number) => ({
    anchor: fat(blockId, offset),
    focus: fat(blockId, offset),
  });

  it('single-block fragment → inline splice with caret after it', () => {
    const doc: RichDoc = { blocks: [fpara('a', 'abcd')] };
    const frag: RichDoc = { blocks: [createBlock('paragraph', 'XY', { id: 'f' })] };
    const r = insertFragment(doc, fcollapsed('a', 2), frag);
    expect(r.doc.blocks.length).toBe(1);
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'abXYcd', marks: [] }]);
    expect(r.selection).toEqual(fcollapsed('a', 4));
  });

  it('multi-block fragment → split current block and merge ends', () => {
    const doc: RichDoc = { blocks: [fpara('a', 'abcd')] };
    const frag: RichDoc = {
      blocks: [
        createBlock('paragraph', 'X', { id: 'f0' }),
        createBlock('heading', 'Y', { id: 'f1', level: 2 }),
        createBlock('paragraph', 'Z', { id: 'f2' }),
      ],
    };
    const r = insertFragment(doc, fcollapsed('a', 2), frag);
    expect(r.doc.blocks.map((b) => [b.type, b.inlines.map((i) => i.text).join('')])).toEqual([
      ['paragraph', 'abX'],
      ['heading', 'Y'],
      ['paragraph', 'Zcd'],
    ]);
    expect(r.selection.anchor.offset).toBe(1);
    expect(r.selection.anchor.blockId).toBe(r.doc.blocks[2].id);
  });

  it('non-collapsed range is deleted first, then the fragment inserted', () => {
    const doc: RichDoc = { blocks: [fpara('a', 'abcd')] };
    const frag: RichDoc = { blocks: [createBlock('paragraph', 'X', { id: 'f' })] };
    const r = insertFragment(doc, { anchor: fat('a', 1), focus: fat('a', 3) }, frag);
    expect(r.doc.blocks[0].inlines).toEqual([{ text: 'aXd', marks: [] }]);
  });

  it('an empty fragment is a no-op (collapsed caret returned)', () => {
    const doc: RichDoc = { blocks: [fpara('a', 'abcd')] };
    const r = insertFragment(doc, fcollapsed('a', 2), {
      blocks: [createBlock('paragraph', '', { id: 'e' })],
    });
    expect(r.doc).toBe(doc);
    expect(r.selection).toEqual(fcollapsed('a', 2));
  });
});

describe('insertMention', () => {
  const docWith = (text: string): RichDoc => ({
    blocks: [{ id: 'b', type: 'paragraph', inlines: [{ text, marks: [] }] }],
  });

  it('replaces the trigger+query with a chip run + trailing space, caret after', () => {
    // "hi @al" — trigger at offset 3, caret at offset 6
    const { doc, selection } = insertMention(docWith('hi @al'), 'b', { from: 3, to: 6 }, '@', {
      id: 'u1',
      label: 'Alice',
    });
    const runs = doc.blocks[0].inlines;
    expect(runs[0]).toEqual({ text: 'hi ', marks: [] });
    expect(runs[1]).toEqual({
      text: '@Alice',
      marks: [{ type: 'mention', id: 'u1', label: 'Alice' }],
    });
    expect(runs[2].text).toBe(' ');
    // caret after "hi " (3) + "@Alice" (6) + " " (1) = 10
    expect(selection.anchor).toEqual({ blockId: 'b', offset: 10 });
    expect(selection.focus).toEqual({ blockId: 'b', offset: 10 });
  });

  it('handles a bare trigger with no query (from===to-1)', () => {
    const { doc } = insertMention(docWith('@'), 'b', { from: 0, to: 1 }, '@', {
      id: 'u1',
      label: 'Bob',
    });
    expect(doc.blocks[0].inlines[0]).toEqual({
      text: '@Bob',
      marks: [{ type: 'mention', id: 'u1', label: 'Bob' }],
    });
  });

  it('typed text right after a chip does not inherit the mention mark', () => {
    const doc: RichDoc = {
      blocks: [
        {
          id: 'b',
          type: 'paragraph',
          inlines: [{ text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] }],
        },
      ],
    };
    const { doc: out } = insertText(doc, { blockId: 'b', offset: 6 }, 'x');
    const runs = out.blocks[0].inlines;
    const last = runs[runs.length - 1];
    expect(last.text).toBe('x');
    expect(last.marks).toEqual([]);
  });
});

describe('deleteRange — mention snapping', () => {
  const docWithChip = (): RichDoc => ({
    blocks: [
      {
        id: 'b',
        type: 'paragraph',
        inlines: [
          { text: 'hi ', marks: [] },
          { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] },
          { text: ' ok', marks: [] },
        ],
      },
    ],
  });

  it('a one-char delete at the chip right edge removes the WHOLE chip (backspace)', () => {
    // chip spans [3,9); caret at 9, backspace deletes [8,9] → snaps to [3,9]
    const { doc, selection } = deleteRange(docWithChip(), {
      anchor: { blockId: 'b', offset: 8 },
      focus: { blockId: 'b', offset: 9 },
    });
    expect(runsText(doc.blocks[0].inlines)).toBe('hi  ok');
    expect(selection.anchor).toEqual({ blockId: 'b', offset: 3 });
  });

  it('a one-char delete at the chip left edge removes the WHOLE chip (forward delete)', () => {
    // caret at 3, forward delete [3,4] → snaps to [3,9]
    const { doc } = deleteRange(docWithChip(), {
      anchor: { blockId: 'b', offset: 3 },
      focus: { blockId: 'b', offset: 4 },
    });
    expect(runsText(doc.blocks[0].inlines)).toBe('hi  ok');
  });

  it('a selection that partially overlaps the chip removes the whole chip', () => {
    // select [5,7] (inside the chip) → snaps to [3,9]
    const { doc } = deleteRange(docWithChip(), {
      anchor: { blockId: 'b', offset: 5 },
      focus: { blockId: 'b', offset: 7 },
    });
    expect(runsText(doc.blocks[0].inlines)).toBe('hi  ok');
  });

  it('a delete entirely outside the chip is unaffected', () => {
    // delete "hi" [0,2]
    const { doc } = deleteRange(docWithChip(), {
      anchor: { blockId: 'b', offset: 0 },
      focus: { blockId: 'b', offset: 2 },
    });
    expect(runsText(doc.blocks[0].inlines)).toBe(' @Alice ok');
  });

  it('snaps the END endpoint when a cross-block selection ends inside a chip', () => {
    const doc: RichDoc = {
      blocks: [
        { id: 'a', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] },
        {
          id: 'b',
          type: 'paragraph',
          inlines: [{ text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] }],
        },
      ],
    };
    // select from a:2 to b:3 (inside the chip [0,6)) → end snaps to 6 → whole chip gone
    const { doc: out } = deleteRange(doc, {
      anchor: { blockId: 'a', offset: 2 },
      focus: { blockId: 'b', offset: 3 },
    });
    expect(out.blocks).toHaveLength(1);
    expect(runsText(out.blocks[0].inlines)).toBe('he');
  });
});

describe('void-aware merge/split', () => {
  const att = (id: string): Block => ({
    id,
    type: 'attachment',
    name: 'f',
    status: 'ready',
    inlines: [],
  });
  it('mergeBlockBackward removes a preceding void instead of concatenating text', () => {
    const d: RichDoc = {
      blocks: [att('v'), { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
    };
    const r = mergeBlockBackward(d, 'p');
    expect(r.doc.blocks.map((b) => b.id)).toEqual(['p']);
    expect(r.doc.blocks[0].inlines[0].text).toBe('hi');
  });
  it('mergeBlockBackward removes a following void (cur is void), caret to end of prev', () => {
    const d: RichDoc = {
      blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }, att('v')],
    };
    const r = mergeBlockBackward(d, 'v');
    expect(r.doc.blocks.map((b) => b.id)).toEqual(['p']);
    expect(r.selection.anchor).toEqual({ blockId: 'p', offset: 2 });
  });
  // A caret on a void (e.g. after a doc-final image) must still be able to
  // continue the document: Enter / typing open a paragraph AFTER the void,
  // mirroring insertFragment. The void itself is never touched.
  it('splitBlock on a void inserts an empty paragraph after it, caret there', () => {
    const d: RichDoc = { blocks: [att('v')] };
    const r = splitBlock(d, { blockId: 'v', offset: 0 });
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['attachment', 'paragraph']);
    expect(r.doc.blocks[0]).toBe(d.blocks[0]);
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[1].id, offset: 0 });
  });
  it('insertText on a void puts the text in a new paragraph after it (never corrupts the void)', () => {
    const d: RichDoc = {
      blocks: [att('v'), { id: 'p', type: 'paragraph', inlines: [{ text: 'next', marks: [] }] }],
    };
    const r = insertText(d, { blockId: 'v', offset: 0 }, 'Z');
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['attachment', 'paragraph', 'paragraph']);
    expect(r.doc.blocks[0]).toBe(d.blocks[0]);
    expect(runsText(r.doc.blocks[1].inlines)).toBe('Z');
    expect(r.doc.blocks[2].id).toBe('p');
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[1].id, offset: 1 });
  });
  it('deleteRange from a void into following text yields a TEXT survivor (no attachment-with-text)', () => {
    const d: RichDoc = {
      blocks: [att('v'), { id: 'p', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
    };
    // select from the image (v,0) into the middle of the paragraph (p,3)
    const r = deleteRange(d, {
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'p', offset: 3 },
    });
    expect(r.doc.blocks).toHaveLength(1);
    const survivor = r.doc.blocks[0];
    expect(survivor.type).toBe('paragraph'); // NOT 'attachment'
    expect(survivor.id).toBe('v'); // caret target id preserved
    expect(survivor.inlines[0].text).toBe('lo'); // 'hello' minus first 3
    expect(r.selection.anchor).toEqual({ blockId: 'v', offset: 0 });
  });
  it('deleteRange across two voids collapses to an empty paragraph', () => {
    const d: RichDoc = { blocks: [att('v1'), att('v2')] };
    const r = deleteRange(d, {
      anchor: { blockId: 'v1', offset: 0 },
      focus: { blockId: 'v2', offset: 0 },
    });
    expect(r.doc.blocks).toHaveLength(1);
    expect(r.doc.blocks[0].type).toBe('paragraph');
  });
  it('setBlockType on a void is a no-op (never strips the attachment)', () => {
    const d: RichDoc = { blocks: [att('v')] };
    const r = setBlockType(d, 'v', { type: 'heading', level: 1 });
    expect(r.doc).toBe(d);
    expect(r.doc.blocks[0].type).toBe('attachment');
  });
  it('insertFragment with the caret on a void splices AFTER it (no attachment-with-text)', () => {
    const d: RichDoc = { blocks: [att('v')] };
    const frag: RichDoc = { blocks: [createBlock('paragraph', 'HELLO', { id: 'f' })] };
    const r = insertFragment(d, { anchor: at('v', 0), focus: at('v', 0) }, frag);
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['attachment', 'paragraph']);
    // the void is untouched; the pasted text is its own sibling block
    expect(r.doc.blocks[0].inlines).toEqual([]);
    expect(runsText(r.doc.blocks[1].inlines)).toBe('HELLO');
  });
  it('insertMention on a void is a no-op', () => {
    const d: RichDoc = { blocks: [att('v')] };
    const r = insertMention(d, 'v', { from: 0, to: 0 }, '@', { id: 'u', label: 'A' });
    expect(r.doc).toBe(d);
    expect(r.doc.blocks[0].inlines).toEqual([]);
  });
});

describe('wave-2 block types', () => {
  it('splitBlock on a checked checklist_item yields an unchecked sibling at same depth', () => {
    const d: RichDoc = {
      blocks: [createBlock('checklist_item', 'todo', { id: 'c', depth: 1, checked: true })],
    };
    const r = splitBlock(d, { blockId: 'c', offset: 4 });
    expect(r.doc.blocks[0].checked).toBe(true);
    expect(r.doc.blocks[1]).toMatchObject({ type: 'checklist_item', depth: 1, checked: false });
  });
  it('setBlockType checklist_item → bullet_item keeps depth, drops checked', () => {
    const d: RichDoc = {
      blocks: [createBlock('checklist_item', 'x', { id: 'c', depth: 2, checked: true })],
    };
    const b = setBlockType(d, 'c', { type: 'bullet_item' }).doc.blocks[0];
    expect(b.depth).toBe(2);
    expect('checked' in b).toBe(false);
  });
  it('setBlockType code_block → paragraph drops language', () => {
    const d: RichDoc = {
      blocks: [createBlock('code_block', 'x', { id: 'k', language: 'ts' })],
    };
    expect('language' in setBlockType(d, 'k', { type: 'paragraph' }).doc.blocks[0]).toBe(false);
  });
  it('setBlockType on a divider is a no-op', () => {
    const d: RichDoc = { blocks: [{ id: 'd', type: 'divider', inlines: [] }] };
    expect(setBlockType(d, 'd', { type: 'paragraph' }).doc).toBe(d);
  });
});

describe('insertFragment around void blocks', () => {
  const hw = (): RichDoc => ({ blocks: [createBlock('paragraph', 'helloworld', { id: 'h' })] });
  const caret = { anchor: { blockId: 'h', offset: 5 }, focus: { blockId: 'h', offset: 5 } };
  const divider = (): Block => ({ id: 'dv', type: 'divider', inlines: [] });
  const attachment = (): Block => ({
    id: 'av',
    type: 'attachment',
    inlines: [],
    src: '/f.png',
    name: 'f.png',
  });
  const shape = (d: RichDoc) => d.blocks.map((b) => [b.type, runsText(b.inlines)]);
  const voids = [
    ['divider', divider],
    ['attachment', attachment],
  ] as const;

  it.each(voids)('a fragment ending with a %s keeps the trailing text after it', (type, v) => {
    const frag: RichDoc = { blocks: [createBlock('paragraph', 'A'), v()] };
    const r = insertFragment(hw(), caret, frag);
    expect(shape(r.doc)).toEqual([
      ['paragraph', 'helloA'],
      [type, ''],
      ['paragraph', 'world'],
    ]);
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[2].id, offset: 0 });
  });

  it.each(voids)('a fragment starting with a %s splits at the caret', (type, v) => {
    const frag: RichDoc = { blocks: [v(), createBlock('paragraph', 'B')] };
    const r = insertFragment(hw(), caret, frag);
    expect(shape(r.doc)).toEqual([
      ['paragraph', 'hello'],
      [type, ''],
      ['paragraph', 'Bworld'],
    ]);
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[2].id, offset: 1 });
  });

  it.each(voids)('a fragment that is a single %s is inserted as its own block', (type, v) => {
    const r = insertFragment(hw(), caret, { blocks: [v()] });
    expect(shape(r.doc)).toEqual([
      ['paragraph', 'hello'],
      [type, ''],
      ['paragraph', 'world'],
    ]);
    expect(r.selection.anchor).toEqual({ blockId: r.doc.blocks[2].id, offset: 0 });
    expect(new Set(r.doc.blocks.map((b) => b.id)).size).toBe(3);
  });
});

describe('container-aware transforms', () => {
  const blk = (type: Block['type'], id: string, parent?: string, text = id) =>
    createBlock(type, type === 'callout' ? '' : text, { id, parent });
  const parents = (d: RichDoc) => d.blocks.map((b) => b.parent);
  const ids = (d: RichDoc) => d.blocks.map((b) => b.id);
  const texts = (d: RichDoc) => d.blocks.map((b) => runsText(b.inlines));
  const cdoc = (): RichDoc => ({
    blocks: [
      blk('callout', 'c'),
      blk('paragraph', 'a', 'c'),
      blk('paragraph', 'b', 'c'),
      blk('paragraph', 'x'),
    ],
  });
  const collapsedAt = (blockId: string, offset: number) =>
    span(at(blockId, offset), at(blockId, offset));

  it('splitBlock inside a callout child keeps the parent', () => {
    const r = splitBlock(cdoc(), at('a', 1));
    expect(r.doc.blocks[2].parent).toBe('c');
    expect(r.doc.blocks[2].id).toBe(r.selection.anchor.blockId);
  });
  it('splitBlock on a toggle summary makes the right half its first child', () => {
    const d: RichDoc = {
      blocks: [blk('toggle', 't', undefined, 'Summary'), blk('paragraph', 'y', 't')],
    };
    const r = splitBlock(d, at('t', 3));
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['toggle', 'paragraph', 'paragraph']);
    expect(texts(r.doc)).toEqual(['Sum', 'mary', 'y']);
    expect(parents(r.doc)).toEqual([undefined, 't', 't']);
  });
  it('splitBlock / insertText on a void inside a callout keep the new paragraph inside', () => {
    const d: RichDoc = {
      blocks: [blk('callout', 'c'), blk('divider', 'v', 'c'), blk('paragraph', 'x')],
    };
    expect(splitBlock(d, at('v', 0)).doc.blocks[2].parent).toBe('c');
    expect(insertText(d, at('v', 0), 'hi').doc.blocks[2].parent).toBe('c');
  });
  it('mergeBlockBackward merges siblings inside a callout', () => {
    const r = mergeBlockBackward(cdoc(), 'b');
    expect(ids(r.doc)).toEqual(['c', 'a', 'x']);
    expect(texts(r.doc)[1]).toBe('ab');
  });
  it('mergeBlockBackward at the first child of a container is a no-op', () => {
    const d = cdoc();
    const r = mergeBlockBackward(d, 'a');
    expect(r.doc).toBe(d);
    expect(r.selection).toEqual(collapsedAt('a', 0));
  });
  it('Backspace after a container moves the caret to its last text descendant, no merge', () => {
    const d = cdoc();
    const r = mergeBlockBackward(d, 'x');
    expect(r.doc).toBe(d);
    expect(r.selection).toEqual(collapsedAt('b', 1));
  });
  it('Backspace after a toggle whose last descendant is void lands on the summary', () => {
    const d: RichDoc = {
      blocks: [
        blk('toggle', 't', undefined, 'Sum'),
        blk('divider', 'v', 't'),
        blk('paragraph', 'x'),
      ],
    };
    const r = mergeBlockBackward(d, 'x');
    expect(r.doc).toBe(d);
    expect(r.selection).toEqual(collapsedAt('t', 3));
  });
  it('mergeBlockBackward never merges a container into its predecessor', () => {
    const d: RichDoc = {
      blocks: [blk('paragraph', 'p'), blk('toggle', 't'), blk('paragraph', 'y', 't')],
    };
    expect(mergeBlockBackward(d, 't').doc).toBe(d);
  });
  it('deleteRange across a callout boundary trims both ends and does not merge', () => {
    const r = deleteRange(cdoc(), span(at('a', 0), at('x', 0)));
    expect(ids(r.doc)).toEqual(['c', 'a', 'x']);
    expect(texts(r.doc)).toEqual(['', '', 'x']);
    expect(parents(r.doc)).toEqual([undefined, 'c', undefined]);
    expect(r.selection).toEqual(collapsedAt('a', 0));
  });
  it('deleteRange from outside into a callout keeps the callout', () => {
    const d: RichDoc = { blocks: [blk('paragraph', 's'), ...cdoc().blocks] };
    const r = deleteRange(d, span(at('s', 0), at('a', 1)));
    expect(ids(r.doc)).toEqual(['s', 'c', 'a', 'b', 'x']);
    expect(texts(r.doc).slice(0, 3)).toEqual(['', '', '']);
  });
  it('deleteRange removes a fully covered container subtree and merges same-parent ends', () => {
    const d: RichDoc = { blocks: [blk('paragraph', 's'), ...cdoc().blocks] };
    const r = deleteRange(d, span(at('s', 1), at('x', 0)));
    expect(ids(r.doc)).toEqual(['s']);
    expect(texts(r.doc)).toEqual(['sx']);
  });
  it('insertFragment remaps internal parents and adopts the target parent', () => {
    const frag: RichDoc = {
      blocks: [
        blk('paragraph', 'f1'),
        blk('callout', 'fc'),
        blk('paragraph', 'f2', 'fc'),
        blk('paragraph', 'f3'),
      ],
    };
    const r = insertFragment(cdoc(), collapsedAt('a', 1), frag);
    // a + f1 | fc | f2 (in fc) | f3 + rest of a
    const [, a, fc, f2, f3] = r.doc.blocks;
    expect(a.id).toBe('a');
    expect(texts(r.doc).slice(1, 5)).toEqual(['af1', '', 'f2', 'f3']);
    expect(fc.id).not.toBe('fc');
    expect(fc.parent).toBe('c');
    expect(f2.parent).toBe(fc.id);
    expect(f3.parent).toBe('c');
  });
  it('insertFragment never merges a leading container into the caret block', () => {
    const frag: RichDoc = { blocks: [blk('callout', 'fc'), blk('paragraph', 'f2', 'fc')] };
    const r = insertFragment(cdoc(), collapsedAt('x', 1), frag);
    expect(r.doc.blocks.map((b) => b.type)).toEqual([
      'callout',
      'paragraph',
      'paragraph',
      'paragraph',
      'callout',
      'paragraph',
    ]);
    const fc = r.doc.blocks[4];
    expect(r.doc.blocks[5].parent).toBe(fc.id);
    // No rest of the line: no empty block after the container; the caret ends the paste.
    expect(texts(r.doc).slice(3)).toEqual(['x', '', 'f2']);
    expect(r.selection).toEqual(collapsedAt(r.doc.blocks[5].id, 2));
  });
  it('insertFragment ending inside a container keeps the rest of the line at the caret level', () => {
    const d: RichDoc = { blocks: [blk('paragraph', 'x', undefined, 'abcdef')] };
    const frag: RichDoc = { blocks: [blk('callout', 'fc'), blk('paragraph', 'n', 'fc', 'note')] };
    const r = insertFragment(d, collapsedAt('x', 3), frag);
    const [, fc, n, rest] = r.doc.blocks;
    expect(r.doc.blocks.map((b) => b.type)).toEqual([
      'paragraph',
      'callout',
      'paragraph',
      'paragraph',
    ]);
    expect(texts(r.doc)).toEqual(['abc', '', 'note', 'def']);
    expect(n.parent).toBe(fc.id);
    expect(rest.parent).toBeUndefined();
    expect(r.selection).toEqual(collapsedAt(rest.id, 0));
  });
  it('insertFragment ending inside a container in a toggle summary keeps the rest in the toggle body', () => {
    const d: RichDoc = {
      blocks: [blk('toggle', 't', undefined, 'summary'), blk('paragraph', 'k', 't')],
    };
    const frag: RichDoc = { blocks: [blk('callout', 'fc'), blk('paragraph', 'n', 'fc', 'note')] };
    const r = insertFragment(d, collapsedAt('t', 3), frag);
    const fc = r.doc.blocks[1];
    expect(texts(r.doc)).toEqual(['sum', '', 'note', 'mary', 'k']);
    expect(parents(r.doc)).toEqual([undefined, 't', fc.id, 't', 't']);
  });
  it('insertFragment flattens pasted containers that would nest past MAX_CONTAINER_DEPTH', () => {
    // 15 nested callouts; the caret paragraph sits at depth 15.
    const blocks: Block[] = [];
    for (let i = 0; i < 15; i += 1)
      blocks.push(blk('callout', `c${i}`, i ? `c${i - 1}` : undefined));
    blocks.push(blk('paragraph', 'x', 'c14', 'xy'));
    const frag: RichDoc = {
      blocks: [
        blk('paragraph', 'f0'),
        blk('callout', 'fa'),
        blk('callout', 'fb', 'fa'),
        blk('paragraph', 'f1', 'fb'),
      ],
    };
    const r = insertFragment({ blocks }, collapsedAt('x', 1), frag);
    expect(maxStoredDepth(r.doc)).toBeLessThanOrEqual(MAX_CONTAINER_DEPTH);
    // Text survives; `fa` fits (its children land at depth 16), `fb` is flattened into it.
    expect(texts(r.doc).slice(15)).toEqual(['xf0', '', 'f1', 'y']);
    expect(r.doc.blocks.filter((b) => b.type === 'callout')).toHaveLength(16);
  });
  it('setBlockType clears stray container-only fields', () => {
    const d: RichDoc = {
      blocks: [{ ...blk('paragraph', 'p'), defaultOpen: true, tone: 'danger', icon: '🔥' }],
    };
    const b = setBlockType(d, 'p', { type: 'heading', level: 1 }).doc.blocks[0];
    expect([b.defaultOpen, b.tone, b.icon]).toEqual([undefined, undefined, undefined]);
  });
  it('deleteRange starting on a callout snaps to its first text descendant', () => {
    const d: RichDoc = {
      blocks: [
        blk('callout', 'c'),
        blk('paragraph', 'a', 'c'),
        blk('paragraph', 'x', undefined, 'xyz'),
      ],
    };
    const r = deleteRange(d, span(at('c', 0), at('x', 1)));
    expect(ids(r.doc)).toEqual(['c', 'a', 'x']);
    expect(texts(r.doc)).toEqual(['', '', 'yz']);
    expect(r.doc.blocks[0].inlines).toEqual(d.blocks[0].inlines);
    expect(r.selection).toEqual(collapsedAt('a', 0));
  });
  it('deleteRange ending on a callout snaps to its last text descendant', () => {
    const d: RichDoc = {
      blocks: [
        blk('paragraph', 's'),
        blk('callout', 'c'),
        blk('paragraph', 'a', 'c'),
        blk('paragraph', 'b', 'c'),
      ],
    };
    const r = deleteRange(d, span(at('s', 0), at('c', 0)));
    expect(ids(r.doc)).toEqual(['s', 'c', 'b']);
    expect(texts(r.doc)).toEqual(['', '', '']);
  });
  it('deleteRange starting on a text-less callout never merges into it', () => {
    const d: RichDoc = {
      blocks: [
        blk('callout', 'c'),
        blk('divider', 'v', 'c'),
        blk('paragraph', 'x', undefined, 'xyz'),
      ],
    };
    const r = deleteRange(d, span(at('c', 0), at('x', 1)));
    expect(r.doc.blocks.find((b) => b.id === 'c')!.inlines).toEqual(d.blocks[0].inlines);
    expect(texts(r.doc)).toContain('yz');
  });
});

describe('setBlockType never converts to or from a container', () => {
  const blocks = (): RichDoc => ({
    blocks: [
      createBlock('callout', '', { id: 'c' }),
      createBlock('toggle', 'Sum', { id: 't', parent: 'c' }),
      createBlock('paragraph', 'kid', { id: 'k', parent: 't' }),
      createBlock('paragraph', 'in callout', { id: 'b', parent: 'c' }),
      createBlock('paragraph', 'x', { id: 'x' }),
    ],
  });
  it('refuses toggle → other (would orphan its children) and callout → other', () => {
    const d = blocks();
    expect(setBlockType(d, 't', { type: 'paragraph' }).doc).toBe(d);
    expect(setBlockType(d, 'c', { type: 'heading', level: 1 }).doc).toBe(d);
  });
  it('refuses other → container', () => {
    const d = blocks();
    expect(setBlockType(d, 'x', { type: 'callout' }).doc).toBe(d);
    expect(setBlockType(d, 'x', { type: 'toggle' }).doc).toBe(d);
  });
  it('still patches a container without changing its type', () => {
    const d = blocks();
    expect(setBlockType(d, 't', { type: 'toggle' }).doc.blocks[1]).toMatchObject({
      type: 'toggle',
    });
  });
});

describe('pre-push r1: a caret on a callout block acts in its first line', () => {
  const c = (id: string, parent?: string): Block => createBlock('callout', '', { id, parent });
  const q = (id: string, text: string, parent?: string): Block =>
    createBlock('paragraph', text, { id, parent });
  const shape = (d: RichDoc) => d.blocks.map((b) => [b.type, runsText(b.inlines ?? []), b.parent]);
  const box = (): RichDoc => ({ blocks: [c('C'), q('P', 'pp', 'C'), q('Q', 'qq', 'C')] });
  const onC = at('C', 0);
  const calloutClean = (d: RichDoc) =>
    d.blocks.filter((b) => b.type === 'callout').every((b) => runsText(b.inlines) === '');

  it('insertText types at the start of the first text child', () => {
    const r = insertText(box(), onC, 'x');
    expect(shape(r.doc)).toEqual([
      ['callout', '', undefined],
      ['paragraph', 'xpp', 'C'],
      ['paragraph', 'qq', 'C'],
    ]);
    expect(r.selection).toEqual(span(at('P', 1), at('P', 1)));
  });

  it('splitBlock splits the first text child, never the callout', () => {
    const r = splitBlock(box(), onC);
    expect(shape(r.doc).map(([t, , p]) => [t, p])).toEqual([
      ['callout', undefined],
      ['paragraph', 'C'],
      ['paragraph', 'C'],
      ['paragraph', 'C'],
    ]);
  });

  it('insertFragment pastes into the first text child (never between the callout and its body)', () => {
    const frag: RichDoc = { blocks: [q('f1', 'A'), q('f2', 'B')] };
    const r = insertFragment(box(), span(onC, onC), frag);
    expect(calloutClean(r.doc)).toBe(true);
    expect(shape(r.doc)).toEqual([
      ['callout', '', undefined],
      ['paragraph', 'A', 'C'],
      ['paragraph', 'Bpp', 'C'],
      ['paragraph', 'qq', 'C'],
    ]);
    const one = insertFragment(box(), span(onC, onC), { blocks: [q('f', 'Z')] });
    expect(shape(one.doc)[1]).toEqual(['paragraph', 'Zpp', 'C']);
  });

  it('an empty callout gets a new first-child paragraph to act in', () => {
    const d: RichDoc = { blocks: [c('C'), q('y', 'y')] };
    const r = insertText(d, onC, 'hi');
    expect(shape(r.doc)).toEqual([
      ['callout', '', undefined],
      ['paragraph', 'hi', 'C'],
      ['paragraph', 'y', undefined],
    ]);
    const s = splitBlock(d, onC);
    expect(s.doc.blocks.map((b) => [b.type, b.parent])).toEqual([
      ['callout', undefined],
      ['paragraph', 'C'],
      ['paragraph', 'C'],
      ['paragraph', undefined],
    ]);
  });

  it('a deleteRange that leaves the caret on a text-less callout feeds a clean paste', () => {
    // [p x, callout C [divider]] — delete from x's start into the callout.
    const d: RichDoc = {
      blocks: [q('x', 'x'), c('C'), createBlock('divider', '', { id: 'D', parent: 'C' })],
    };
    const r = insertFragment(d, span(at('C', 0), at('C', 0)), {
      blocks: [q('f1', 'A'), q('f2', 'B')],
    });
    expect(calloutClean(r.doc)).toBe(true);
    expect(r.doc.blocks.slice(2).every((b) => b.parent === 'C')).toBe(true);
  });
});

describe('pre-push r1: Enter at the start of a non-empty toggle summary', () => {
  it('opens an empty paragraph above the toggle, caret stays at the summary start', () => {
    const d: RichDoc = {
      blocks: [
        createBlock('callout', '', { id: 'C' }),
        createBlock('toggle', 'Sum', { id: 'T', parent: 'C' }),
        createBlock('paragraph', 'b', { id: 'B', parent: 'T' }),
      ],
    };
    const r = splitBlock(d, at('T', 0));
    expect(r.doc.blocks.map((b) => [b.type, runsText(b.inlines), b.parent])).toEqual([
      ['callout', '', undefined],
      ['paragraph', '', 'C'],
      ['toggle', 'Sum', 'C'],
      ['paragraph', 'b', 'T'],
    ]);
    expect(r.selection).toEqual(span(at('T', 0), at('T', 0)));
  });
});
