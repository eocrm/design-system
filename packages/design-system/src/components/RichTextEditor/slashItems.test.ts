import { en } from '../../i18n/en';
import { lookupKey } from '../../i18n/format';
import { createBlock, type RichDoc } from '../RichText/engine/model';
import { applySlashItem, defaultSlashItems, filterSlashItems, type SlashItem } from './slashItems';

const t = (key: string) => lookupKey(en as unknown as Record<string, unknown>, key) as string;
const ids = (items: SlashItem[]) => items.map((i) => i.id);
const defaults = defaultSlashItems({ t, hasUpload: true });

describe('defaultSlashItems', () => {
  it('offers the block set, with image/file only when upload is configured', () => {
    expect(ids(defaultSlashItems({ t, hasUpload: false }))).toEqual([
      'paragraph',
      'heading1',
      'heading2',
      'heading3',
      'quote',
      'code',
      'bullet',
      'numbered',
      'checklist',
      'divider',
    ]);
    expect(ids(defaults)).toEqual(expect.arrayContaining(['image', 'file']));
  });

  it('offers callout and toggle (Advanced) only when enabled', () => {
    expect(ids(defaults)).not.toContain('callout');
    expect(ids(defaults)).not.toContain('toggle');
    const on = defaultSlashItems({ t, hasUpload: false, containers: { callout: true } });
    expect(ids(on)).toContain('callout');
    expect(ids(on)).not.toContain('toggle');
    const both = defaultSlashItems({
      t,
      hasUpload: false,
      containers: { callout: true, toggle: true },
    });
    expect(both.filter((i) => i.id === 'callout' || i.id === 'toggle').map((i) => i.group)).toEqual(
      ['advanced', 'advanced'],
    );
  });

  it('labels and hints every item from the catalogue', () => {
    for (const item of defaults) {
      expect(item.label).toBeTruthy();
      expect(item.hint).toBeTruthy();
      expect(item.label).not.toContain('richTextEditor.');
      expect(item.hint).not.toContain('richTextEditor.');
    }
  });
});

describe('filterSlashItems', () => {
  it("matches keywords ('h2' → Heading 2)", () => {
    expect(ids(filterSlashItems(defaults, 'h2'))).toEqual(['heading2']);
  });
  it("matches a label prefix ('quo')", () => {
    expect(ids(filterSlashItems(defaults, 'QUO'))).toEqual(['quote']);
  });
  it("'' returns every item; 'zzz' none", () => {
    expect(ids(filterSlashItems(defaults, '')).sort()).toEqual(ids(defaults).sort());
    expect(filterSlashItems(defaults, 'zzz')).toEqual([]);
  });
  it('keeps group order, so a custom item lands with its group', () => {
    const custom: SlashItem = { id: 'x', group: 'text', label: 'Xtra', run: () => {} };
    const out = ids(filterSlashItems([...defaults, custom], ''));
    expect(out.indexOf('x')).toBeLessThan(out.indexOf('bullet'));
  });
});

describe('applySlashItem', () => {
  const doc = (text: string): RichDoc => ({
    blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }] }],
  });
  const byId = (id: string) => defaults.find((i) => i.id === id)!;

  it('strips /query and turns the block into the chosen type', () => {
    const { result } = applySlashItem(
      doc('ab /hea'),
      { blockId: 'k', from: 3, to: 7 },
      byId('heading2'),
    );
    expect(result.doc.blocks[0]).toMatchObject({ id: 'k', type: 'heading', level: 2 });
    expect(result.doc.blocks[0].inlines[0].text).toBe('ab ');
  });

  it('turnInto a heading without a level makes a level-1 heading', () => {
    const item: SlashItem = {
      id: 'h',
      group: 'text',
      label: 'h',
      run: (api) => api.turnInto({ type: 'heading' }),
    };
    const { result } = applySlashItem(doc('/h'), { blockId: 'k', from: 0, to: 2 }, item);
    expect(result.doc.blocks[0]).toMatchObject({ type: 'heading', level: 1 });
  });

  it('turnInto refuses void targets', () => {
    const item: SlashItem = {
      id: 'v',
      group: 'text',
      label: 'v',
      run: (api) => api.turnInto({ type: 'divider' }),
    };
    const { result } = applySlashItem(doc('/v'), { blockId: 'k', from: 0, to: 2 }, item);
    expect(result.doc.blocks).toHaveLength(1);
    expect(result.doc.blocks[0].type).toBe('paragraph');
  });

  it('divider replaces an empty block and leaves a paragraph for the caret', () => {
    const { result } = applySlashItem(
      doc('/div'),
      { blockId: 'k', from: 0, to: 4 },
      byId('divider'),
    );
    expect(result.doc.blocks.map((b) => b.type)).toEqual(['divider', 'paragraph']);
    expect(result.selection.anchor.blockId).toBe(result.doc.blocks[1].id);
  });

  it('insertBlocks keeps a non-empty block and gives inserted blocks fresh ids', () => {
    const item: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'Template',
      run: (api) => api.insertBlocks([createBlock('paragraph', 'T', { id: 'k' })]),
    };
    const { result } = applySlashItem(doc('ab /t'), { blockId: 'k', from: 3, to: 5 }, item);
    expect(result.doc.blocks.map((b) => b.inlines[0].text)).toEqual(['ab ', 'T']);
    expect(new Set(result.doc.blocks.map((b) => b.id)).size).toBe(2);
  });

  it('openUpload is reported back, not run inline', () => {
    const { result, upload } = applySlashItem(
      doc('/im'),
      { blockId: 'k', from: 0, to: 3 },
      byId('image'),
    );
    expect(upload).toBe('image');
    expect(result.doc.blocks[0].inlines[0].text).toBe('');
  });
});

describe('applySlashItem with containers', () => {
  const enabled = { callout: true, toggle: true };
  const items = defaultSlashItems({ t, hasUpload: false, containers: enabled });
  const byId = (id: string) => items.find((i) => i.id === id)!;
  const doc = (text: string): RichDoc => ({
    blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }] }],
  });

  it('callout wraps the block (routed through wrap, not setBlockType)', () => {
    const { result } = applySlashItem(
      doc('hi /call'),
      { blockId: 'k', from: 3, to: 8, enabled },
      byId('callout'),
    );
    const [c, k] = result.doc.blocks;
    expect(c.type).toBe('callout');
    expect(k).toMatchObject({ id: 'k', type: 'paragraph', parent: c.id });
    expect(k.inlines[0].text).toBe('hi ');
  });

  it('toggle makes the block its summary with one empty child', () => {
    const { result } = applySlashItem(
      doc('/tog'),
      { blockId: 'k', from: 0, to: 4, enabled },
      byId('toggle'),
    );
    expect(result.doc.blocks.map((b) => [b.type, b.parent])).toEqual([
      ['toggle', undefined],
      ['paragraph', 'k'],
    ]);
  });

  it('turnInto a disabled container, or from a container, is refused', () => {
    const item = (type: 'callout' | 'paragraph'): SlashItem => ({
      id: 'x',
      group: 'text',
      label: 'x',
      run: (api) => api.turnInto({ type }),
    });
    const off = applySlashItem(doc('/x'), { blockId: 'k', from: 0, to: 2 }, item('callout'));
    expect(off.result.doc.blocks.map((b) => b.type)).toEqual(['paragraph']);
    const tog: RichDoc = {
      blocks: [
        { id: 't', type: 'toggle', inlines: [{ text: '/x', marks: [] }] },
        { id: 'c', type: 'paragraph', parent: 't', inlines: [{ text: 'kid', marks: [] }] },
      ],
    };
    const r = applySlashItem(tog, { blockId: 't', from: 0, to: 2, enabled }, item('paragraph'));
    expect(r.result.doc.blocks.map((b) => [b.type, b.parent])).toEqual([
      ['toggle', undefined],
      ['paragraph', 't'],
    ]);
  });

  it('insertBlocks inside a callout keeps the inserted blocks (and their internal refs) inside', () => {
    const inCallout: RichDoc = {
      blocks: [
        { id: 'c', type: 'callout', inlines: [{ text: '', marks: [] }] },
        { id: 'k', type: 'paragraph', parent: 'c', inlines: [{ text: 'ab /d', marks: [] }] },
        { id: 'z', type: 'paragraph', parent: 'c', inlines: [{ text: 'z', marks: [] }] },
      ],
    };
    const tpl: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'T',
      run: (api) =>
        api.insertBlocks([
          createBlock('toggle', 'S', { id: 'tt' }),
          createBlock('paragraph', 'body', { id: 'bb', parent: 'tt' }),
        ]),
    };
    const { result } = applySlashItem(inCallout, { blockId: 'k', from: 3, to: 5, enabled }, tpl);
    const [, , t, body, z] = result.doc.blocks;
    expect(t).toMatchObject({ type: 'toggle', parent: 'c' });
    expect(body.parent).toBe(t.id);
    expect(z).toMatchObject({ id: 'z', parent: 'c' });
  });
});

describe('applySlashItem insertBlocks gating', () => {
  const tpl: SlashItem = {
    id: 'tpl',
    group: 'advanced',
    label: 'T',
    run: (api) =>
      api.insertBlocks([
        createBlock('callout', '', { id: 'cc' }),
        createBlock('paragraph', 'inside', { id: 'ii', parent: 'cc' }),
      ]),
  };
  it('degrades a template callout when callouts are disabled; its text joins the anchor container', () => {
    const doc: RichDoc = {
      blocks: [
        { id: 't', type: 'toggle', inlines: [{ text: 'S', marks: [] }] },
        { id: 'k', type: 'paragraph', parent: 't', inlines: [{ text: 'ab /t', marks: [] }] },
      ],
    };
    const { result } = applySlashItem(
      doc,
      { blockId: 'k', from: 3, to: 5, enabled: { toggle: true } },
      tpl,
    );
    expect(result.doc.blocks.map((b) => [b.type, b.parent, b.inlines[0].text])).toEqual([
      ['toggle', undefined, 'S'],
      ['paragraph', 't', 'ab '],
      ['paragraph', 't', 'inside'],
    ]);
  });
  it('keeps the callout when enabled', () => {
    const doc: RichDoc = {
      blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '/t', marks: [] }] }],
    };
    const { result } = applySlashItem(
      doc,
      { blockId: 'k', from: 0, to: 2, enabled: { callout: true } },
      tpl,
    );
    expect(result.doc.blocks.map((b) => b.type)).toEqual(['callout', 'paragraph']);
  });
});

describe('applySlashItem insertBlocks containers', () => {
  const box = (id: string, parent?: string) => createBlock('callout', '', { id, parent });
  it('a chained insertBlocks lands after the previously inserted container, not inside it', () => {
    const doc: RichDoc = { blocks: [createBlock('paragraph', '/t', { id: 'k' })] };
    const tpl: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'T',
      run: (api) => {
        api.insertBlocks([
          box('cc'),
          createBlock('paragraph', 'inside', { id: 'ii', parent: 'cc' }),
        ]);
        api.insertBlocks([createBlock('paragraph', 'after', { id: 'aa' })]);
      },
    };
    const { result } = applySlashItem(
      doc,
      { blockId: 'k', from: 0, to: 2, enabled: { callout: true } },
      tpl,
    );
    const [c, inside, after] = result.doc.blocks;
    expect(result.doc.blocks.map((b) => b.type)).toEqual(['callout', 'paragraph', 'paragraph']);
    expect(inside.parent).toBe(c.id);
    expect(after.parent).toBeUndefined();
    expect(result.selection.focus).toEqual({ blockId: after.id, offset: 5 });
  });
  it('flattens inserted containers that would nest past MAX_CONTAINER_DEPTH', () => {
    const blocks: RichDoc['blocks'] = [];
    for (let i = 0; i < 16; i += 1) blocks.push(box(`c${i}`, i ? `c${i - 1}` : undefined));
    blocks.push(createBlock('paragraph', 'x /t', { id: 'k', parent: 'c15' }));
    const tpl: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'T',
      run: (api) =>
        api.insertBlocks([
          box('cc'),
          createBlock('paragraph', 'inside', { id: 'ii', parent: 'cc' }),
        ]),
    };
    const { result } = applySlashItem(
      { blocks },
      { blockId: 'k', from: 2, to: 4, enabled: { callout: true } },
      tpl,
    );
    const tail = result.doc.blocks.slice(16);
    expect(tail.map((b) => [b.type, b.parent, b.inlines[0].text])).toEqual([
      ['paragraph', 'c15', 'x '],
      ['paragraph', 'c15', 'inside'],
    ]);
  });
});

it('insertBlocks with a cyclic template (no block left top-level) does not throw', () => {
  const doc: RichDoc = { blocks: [createBlock('paragraph', '/t', { id: 'k' })] };
  const tpl: SlashItem = {
    id: 'tpl',
    group: 'advanced',
    label: 'T',
    run: (api) => {
      api.insertBlocks([
        createBlock('paragraph', 'p', { id: 'pp', parent: 'qq' }),
        createBlock('paragraph', 'q', { id: 'qq', parent: 'pp' }),
      ]);
      api.insertBlocks([createBlock('paragraph', 'next', { id: 'nn' })]);
    },
  };
  const { result } = applySlashItem(doc, { blockId: 'k', from: 0, to: 2 }, tpl);
  expect(result.doc.blocks.map((b) => b.inlines[0].text)).toEqual(['p', 'q', 'next']);
});

describe('tables (DS-97)', () => {
  // 1 × 2 table; the slash block sits in the SECOND cell.
  const tableDoc = (text: string): RichDoc => ({
    blocks: [
      { ...createBlock('table', '', { id: 'T' }), rowIds: ['r'], colIds: ['a', 'b'] },
      createBlock('paragraph', 'first', { id: 'f', parent: 'T', cell: 'r:a' }),
      createBlock('paragraph', text, { id: 'k', parent: 'T', cell: 'r:b' }),
    ],
  });
  const cellOf = (doc: RichDoc, id: string) => doc.blocks.find((b) => b.id === id)?.cell;

  it('offers Table (Advanced) only when enabled', () => {
    expect(ids(defaults)).not.toContain('table');
    const on = defaultSlashItems({ t, hasUpload: false, containers: { table: true } });
    expect(on.find((i) => i.id === 'table')?.group).toBe('advanced');
  });

  it('Table replaces the empty block with a 3 × 3 table, header row on, caret in the first cell', () => {
    const items = defaultSlashItems({ t, hasUpload: false, containers: { table: true } });
    const doc: RichDoc = { blocks: [createBlock('paragraph', '/tab', { id: 'k' })] };
    const { result } = applySlashItem(
      doc,
      { blockId: 'k', from: 0, to: 4, enabled: { table: true } },
      items.find((i) => i.id === 'table')!,
    );
    const [tbl, first] = result.doc.blocks;
    expect(tbl).toMatchObject({ type: 'table', headerRow: true });
    expect(tbl.rowIds).toHaveLength(3);
    expect(tbl.colIds).toHaveLength(3);
    expect(result.doc.blocks.some((b) => b.id === 'k')).toBe(false);
    expect(result.selection.focus.blockId).toBe(first.id);
    expect(first.cell).toBe(`${tbl.rowIds![0]}:${tbl.colIds![0]}`);
  });

  it('turnInto table is refused when tables are disabled', () => {
    const items = defaultSlashItems({ t, hasUpload: false, containers: { table: true } });
    const doc: RichDoc = { blocks: [createBlock('paragraph', '/tab', { id: 'k' })] };
    const { result } = applySlashItem(
      doc,
      { blockId: 'k', from: 0, to: 4 },
      items.find((i) => i.id === 'table')!,
    );
    expect(result.doc.blocks.map((b) => b.type)).toEqual(['paragraph']);
  });

  it('insertBlocks in a non-first cell lands in THAT cell (and so does the trailing paragraph after a void)', () => {
    const tpl: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'T',
      run: (api) =>
        api.insertBlocks([
          createBlock('paragraph', 'one', { id: 'o' }),
          createBlock('divider', '', { id: 'dv' }),
        ]),
    };
    const { result } = applySlashItem(tableDoc('x /t'), { blockId: 'k', from: 1, to: 4 }, tpl);
    const added = result.doc.blocks.slice(3);
    expect(added.map((b) => b.type)).toEqual(['paragraph', 'divider', 'paragraph']);
    for (const b of added) expect(b).toMatchObject({ parent: 'T', cell: 'r:b' });
    expect(cellOf(result.doc, 'f')).toBe('r:a');
  });

  it('insertBlocks of a table template inside a cell flattens it (no table in a cell)', () => {
    const tpl: SlashItem = {
      id: 'tpl',
      group: 'advanced',
      label: 'T',
      run: (api) =>
        api.insertBlocks([
          { ...createBlock('table', '', { id: 'U' }), rowIds: ['x'], colIds: ['y'] },
          createBlock('paragraph', 'inner', { id: 'i', parent: 'U', cell: 'x:y' }),
        ]),
    };
    const { result } = applySlashItem(
      tableDoc('/t'),
      { blockId: 'k', from: 0, to: 2, enabled: { table: true } },
      tpl,
    );
    expect(result.doc.blocks.filter((b) => b.type === 'table')).toHaveLength(1);
    const inner = result.doc.blocks.find((b) => b.inlines[0]?.text === 'inner')!;
    expect(inner).toMatchObject({ parent: 'T', cell: 'r:b' });
  });
});
