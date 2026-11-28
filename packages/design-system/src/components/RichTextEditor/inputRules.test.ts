import { matchBlockRule, applyBlockRule } from './inputRules';
import { createBlock } from '../RichText/engine/model';
import type { RichDoc } from '../RichText/engine/model';

describe('matchBlockRule', () => {
  it('matches heading markers #/##/###', () => {
    expect(matchBlockRule('paragraph', '#', ' ')).toEqual({
      change: { type: 'heading', level: 1 },
      markerLen: 1,
    });
    expect(matchBlockRule('paragraph', '##', ' ')).toEqual({
      change: { type: 'heading', level: 2 },
      markerLen: 2,
    });
    expect(matchBlockRule('paragraph', '###', ' ')).toEqual({
      change: { type: 'heading', level: 3 },
      markerLen: 3,
    });
  });

  it('matches bullet markers -/*/+', () => {
    for (const m of ['-', '*', '+']) {
      expect(matchBlockRule('paragraph', m, ' ')).toEqual({
        change: { type: 'bullet_item', depth: 0 },
        markerLen: 1,
      });
    }
  });

  it('matches ordered markers like 1. and 2)', () => {
    expect(matchBlockRule('paragraph', '1.', ' ')).toEqual({
      change: { type: 'ordered_item', depth: 0 },
      markerLen: 2,
    });
    expect(matchBlockRule('paragraph', '2)', ' ')).toEqual({
      change: { type: 'ordered_item', depth: 0 },
      markerLen: 2,
    });
  });

  it('matches blockquote and code fence', () => {
    expect(matchBlockRule('paragraph', '>', ' ')).toEqual({
      change: { type: 'blockquote' },
      markerLen: 1,
    });
    expect(matchBlockRule('paragraph', '```', ' ')).toEqual({
      change: { type: 'code_block' },
      markerLen: 3,
    });
  });

  it('returns null for non-paragraph source, non-space trigger, and non-markers', () => {
    expect(matchBlockRule('heading', '#', ' ')).toBeNull();
    expect(matchBlockRule('paragraph', '#', 'x')).toBeNull();
    expect(matchBlockRule('paragraph', '#x', ' ')).toBeNull();
    expect(matchBlockRule('paragraph', 'text', ' ')).toBeNull();
    expect(matchBlockRule('paragraph', '####', ' ')).toBeNull();
  });

  it('matches --- as a divider on space or Enter (Enter is --- only)', () => {
    const divider = { change: { type: 'divider' }, markerLen: 3 };
    expect(matchBlockRule('paragraph', '---', ' ')).toEqual(divider);
    expect(matchBlockRule('paragraph', '---', 'Enter')).toEqual(divider);
    expect(matchBlockRule('paragraph', '--', ' ')).toBeNull();
    expect(matchBlockRule('heading', '---', ' ')).toBeNull();
    expect(matchBlockRule('paragraph', '#', 'Enter')).toBeNull();
  });

  it('matches checklist markers [] / [ ] (unchecked) and [x] / [X] (checked)', () => {
    for (const m of ['[]', '[ ]']) {
      expect(matchBlockRule('paragraph', m, ' ')).toEqual({
        change: { type: 'checklist_item', depth: 0 },
        markerLen: m.length,
      });
    }
    for (const m of ['[x]', '[X]']) {
      expect(matchBlockRule('paragraph', m, ' ')).toEqual({
        change: { type: 'checklist_item', depth: 0, checked: true },
        markerLen: 3,
      });
    }
    expect(matchBlockRule('paragraph', '[y]', ' ')).toBeNull();
  });
});

describe('applyBlockRule', () => {
  const collapsed = (blockId: string, offset: number) => ({
    anchor: { blockId, offset },
    focus: { blockId, offset },
  });

  it('strips the marker and sets the heading type/level, caret at 0', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '#foo', { id: 'a' })] };
    const r = applyBlockRule(doc, 'a', { change: { type: 'heading', level: 1 }, markerLen: 1 });
    expect(r.doc.blocks[0].type).toBe('heading');
    expect(r.doc.blocks[0].level).toBe(1);
    expect(r.doc.blocks[0].inlines.map((i) => i.text).join('')).toBe('foo');
    expect(r.selection).toEqual(collapsed('a', 0));
  });

  it('converts a bare marker to an empty block', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '>', { id: 'a' })] };
    const r = applyBlockRule(doc, 'a', { change: { type: 'blockquote' }, markerLen: 1 });
    expect(r.doc.blocks[0].type).toBe('blockquote');
    expect(r.doc.blocks[0].inlines.map((i) => i.text).join('')).toBe('');
  });

  it('sets list depth 0 for a bullet rule', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '-item', { id: 'a' })] };
    const r = applyBlockRule(doc, 'a', { change: { type: 'bullet_item', depth: 0 }, markerLen: 1 });
    expect(r.doc.blocks[0].type).toBe('bullet_item');
    expect(r.doc.blocks[0].depth).toBe(0);
  });

  it('a divider rule replaces the marker paragraph: [divider, empty p], caret in the p', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '---', { id: 'a' })] };
    const r = applyBlockRule(doc, 'a', { change: { type: 'divider' }, markerLen: 3 });
    expect(r.doc.blocks.map((b) => b.type)).toEqual(['divider', 'paragraph']);
    expect(r.doc.blocks[1].id).toBe('a');
    expect(r.doc.blocks[1].inlines.map((i) => i.text).join('')).toBe('');
    expect(r.selection).toEqual(collapsed('a', 0));
  });

  it('a checked checklist rule sets checked: true', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '[x]', { id: 'a' })] };
    const r = applyBlockRule(doc, 'a', {
      change: { type: 'checklist_item', depth: 0, checked: true },
      markerLen: 3,
    });
    expect(r.doc.blocks[0]).toMatchObject({ type: 'checklist_item', depth: 0, checked: true });
  });
});

describe('toggle input rule (">> ")', () => {
  it('matches ">>" only with toggles enabled; "> " stays a blockquote', () => {
    expect(matchBlockRule('paragraph', '>>', ' ', { toggle: true })).toEqual({
      change: { type: 'toggle' },
      markerLen: 2,
    });
    expect(matchBlockRule('paragraph', '>>', ' ')).toBeNull();
    expect(matchBlockRule('paragraph', '>>', ' ', { callout: true })).toBeNull();
    expect(matchBlockRule('paragraph', '>', ' ', { toggle: true })).toEqual({
      change: { type: 'blockquote' },
      markerLen: 1,
    });
  });

  it("makes a toggle with the paragraph's remaining text as summary and one empty child", () => {
    const doc: RichDoc = {
      blocks: [createBlock('paragraph', '>>Title', { id: 'a' }), createBlock('paragraph', 'x')],
    };
    const r = applyBlockRule(doc, 'a', { change: { type: 'toggle' }, markerLen: 2 });
    expect(r.doc.blocks[0]).toMatchObject({
      id: 'a',
      type: 'toggle',
      inlines: [{ text: 'Title' }],
    });
    expect(r.doc.blocks[1]).toMatchObject({
      type: 'paragraph',
      parent: 'a',
      inlines: [{ text: '' }],
    });
    expect(r.doc.blocks[2].parent).toBeUndefined();
    expect(r.selection).toEqual({
      anchor: { blockId: 'a', offset: 0 },
      focus: { blockId: 'a', offset: 0 },
    });
  });
});

describe('toggle input rule at the nesting cap', () => {
  it('">> " in a paragraph at MAX_CONTAINER_DEPTH is refused (doc unchanged, same ref)', () => {
    const blocks: RichDoc['blocks'] = [];
    for (let i = 0; i < 16; i += 1)
      blocks.push(createBlock('callout', '', { id: `c${i}`, parent: i ? `c${i - 1}` : undefined }));
    blocks.push(createBlock('paragraph', '>>T', { id: 'a', parent: 'c15' }));
    const doc: RichDoc = { blocks };
    expect(applyBlockRule(doc, 'a', { change: { type: 'toggle' }, markerLen: 2 }).doc).toBe(doc);
  });
});
