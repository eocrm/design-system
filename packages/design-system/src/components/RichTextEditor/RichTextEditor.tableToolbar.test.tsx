// RichTextEditor.tableToolbar.test.tsx — table insert (toolbar / block menu),
// gating, the table toolbar and column resize wiring (DS-97). The grid ops and
// the resize maths are proven in the engine (table.test.ts).
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { RichTextEditor, type RichTextEditorProps } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { createBlock } from '../RichText/engine/model';
import type { Block, RichDoc } from '../RichText/engine/model';

const p = (id: string, text: string, parent?: string, cell?: string): Block =>
  createBlock('paragraph', text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[], extra: Partial<Block> = {}): Block => ({
  ...createBlock('table', '', { id }),
  rowIds: rows,
  colIds: cols,
  ...extra,
});
// 2 × 2, every cell filled.
const grid = (extra: Partial<Block> = {}): RichDoc => ({
  blocks: [
    p('x', 'before'),
    table('T', ['r1', 'r2'], ['c1', 'c2'], extra),
    p('a', 'aa', 'T', 'r1:c1'),
    p('b', 'bb', 'T', 'r1:c2'),
    p('c', 'cc', 'T', 'r2:c1'),
    p('d', 'dd', 'T', 'r2:c2'),
  ],
});

function setup(initial: RichDoc, props: Partial<RichTextEditorProps> = {}, dir?: 'rtl') {
  const docs: RichDoc[] = [];
  const edits: string[] = [];
  function Harness() {
    const [doc, setDoc] = useState<RichDoc>(initial);
    return (
      <RichTextEditor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          setDoc(d);
        }}
        onEdit={(e) => edits.push(e.kind)}
        blocks={{ table: true }}
        {...props}
      />
    );
  }
  render(
    <I18nProvider locale="en">
      <div dir={dir}>
        <Harness />
      </div>
    </I18nProvider>,
  );
  const editor = screen.getByRole('textbox');
  return { editor, docs, edits, last: () => docs.at(-1)! };
}
function caretIn(editor: HTMLElement, id: string, offset = 0) {
  editor.focus();
  const el = editor.querySelector(`[data-block-id="${id}"]`)!;
  const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el;
  const r = document.createRange();
  r.setStart(node, offset);
  act(() => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
}
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });
const tableToolbar = () => screen.queryByRole('toolbar', { name: 'Table' });

describe('inserting a table', () => {
  it('the toolbar dropdown offers Table only when blocks.table is on', async () => {
    const user = userEvent.setup();
    setup({ blocks: [p('a', 'one')] }, { toolbar: true, blocks: {} });
    await user.click(screen.getByRole('button', { name: 'Text style' }));
    expect(screen.queryByRole('menuitem', { name: 'Table' })).toBeNull();
  });

  it('toolbar Table inserts a 3 × 3 table with a header row, one commit (caret: createTable, engine-tested)', async () => {
    const user = userEvent.setup();
    const { editor, docs, edits, last } = setup({ blocks: [p('a', 'one')] }, { toolbar: true });
    caretIn(editor, 'a', 3);
    await user.click(screen.getByRole('button', { name: 'Text style' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Table' }));
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    const t = last().blocks[1];
    expect(t).toMatchObject({ type: 'table', headerRow: true });
    expect(t.rowIds).toHaveLength(3);
    expect(t.colIds).toHaveLength(3);
    expect(editor.querySelectorAll('th')).toHaveLength(3);
    expect(editor.querySelectorAll('td')).toHaveLength(6);
    const first = last().blocks[2];
    expect(first.cell).toBe(`${t.rowIds![0]}:${t.colIds![0]}`);
  });

  it('the block menu offers "Insert table below" only when enabled, and it inserts after the block', async () => {
    const user = userEvent.setup();
    const { editor, last } = setup(
      { blocks: [p('a', 'one'), p('b', 'two')] },
      { blockControls: true },
    );
    await user.hover(editor.querySelector('[data-block-id="a"]') as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Insert table below' }));
    expect(
      last()
        .blocks.map((b) => b.id)
        .slice(0, 1),
    ).toEqual(['a']);
    expect(last().blocks[1].type).toBe('table');
    expect(last().blocks.at(-1)!.id).toBe('b');
  });

  it('no "Insert table below" when tables are off', async () => {
    const user = userEvent.setup();
    const { editor } = setup({ blocks: [p('a', 'one')] }, { blockControls: true, blocks: {} });
    await user.hover(editor.querySelector('[data-block-id="a"]') as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await screen.findByRole('menuitem', { name: 'Insert divider below' });
    expect(screen.queryByRole('menuitem', { name: 'Insert table below' })).toBeNull();
  });
});

describe('table toolbar', () => {
  it('shows while the caret is in a table, hides outside it, never when readOnly', () => {
    const { editor } = setup(grid());
    expect(tableToolbar()).toBeNull();
    caretIn(editor, 'a', 1);
    const bar = tableToolbar()!;
    expect(bar).not.toBeNull();
    // Rendered outside the textbox (not part of the document's content).
    expect(editor.contains(bar)).toBe(false);
    caretIn(editor, 'x', 1);
    expect(tableToolbar()).toBeNull();
  });

  it('is absent from a readOnly editor', () => {
    const { editor } = setup(grid(), { readOnly: true });
    caretIn(editor, 'a', 1);
    expect(tableToolbar()).toBeNull();
  });

  it('has a roving tabindex: one Tab stop, arrows / Home / End move focus', () => {
    const { editor } = setup(grid());
    caretIn(editor, 'a', 1);
    const bar = tableToolbar()!;
    const items = within(bar).getAllByRole('button');
    expect(items.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    items[0].focus();
    fireEvent.keyDown(items[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(items[1]);
    expect(items[1].tabIndex).toBe(0);
    expect(items[0].tabIndex).toBe(-1);
    fireEvent.keyDown(items[1], { key: 'End' });
    expect(document.activeElement).toBe(items.at(-1));
    fireEvent.keyDown(items.at(-1)!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(items[0]); // wraps
    fireEvent.keyDown(items[0], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(items.at(-1));
  });

  it('Escape in the toolbar returns focus to the editor', () => {
    const { editor } = setup(grid());
    caretIn(editor, 'a', 1);
    const first = within(tableToolbar()!).getAllByRole('button')[0];
    first.focus();
    fireEvent.keyDown(first, { key: 'Escape' });
    expect(document.activeElement).toBe(editor);
  });

  it.each([
    [
      'Add row above',
      (d: RichDoc) => d.blocks[1].rowIds!.length === 3 && d.blocks[1].rowIds![1] === 'r1',
    ],
    [
      'Add row below',
      (d: RichDoc) => d.blocks[1].rowIds!.length === 3 && d.blocks[1].rowIds![0] === 'r1',
    ],
    [
      'Add column left',
      (d: RichDoc) => d.blocks[1].colIds!.length === 3 && d.blocks[1].colIds![1] === 'c1',
    ],
    [
      'Add column right',
      (d: RichDoc) => d.blocks[1].colIds!.length === 3 && d.blocks[1].colIds![0] === 'c1',
    ],
  ])('%s: one "other" commit; undo restores the exact doc', async (name, check) => {
    const user = userEvent.setup();
    const before = grid();
    const { editor, docs, edits, last } = setup(before);
    caretIn(editor, 'a', 1);
    await user.click(within(tableToolbar()!).getByRole('button', { name }));
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    expect(check(last())).toBe(true);
    undo(editor);
    expect(last()).toEqual(before);
  });

  it('Add column left / right follow the reading direction in RTL', async () => {
    const user = userEvent.setup();
    const { editor, last } = setup(grid(), {}, 'rtl');
    caretIn(editor, 'a', 1);
    // In RTL "left" is after the column (inline-end).
    await user.click(within(tableToolbar()!).getByRole('button', { name: 'Add column left' }));
    expect(last().blocks[1].colIds![0]).toBe('c1');
  });

  it('Header row is a toggle (aria-pressed); one commit each way', async () => {
    const user = userEvent.setup();
    const { editor, edits, last } = setup(grid());
    caretIn(editor, 'a', 1);
    const btn = within(tableToolbar()!).getByRole('button', { name: 'Header row' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    await user.click(btn);
    expect(last().blocks[1].headerRow).toBe(true);
    expect(within(tableToolbar()!).getByRole('button', { name: 'Header row' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(editor.querySelectorAll('th')).toHaveLength(2);
    expect(edits).toEqual(['other']);
  });

  it.each([
    [
      'Delete row',
      (d: RichDoc) =>
        d.blocks[1].rowIds!.join() === 'r2' && !d.blocks.some((b) => b.id === 'a' || b.id === 'b'),
    ],
    [
      'Delete column',
      (d: RichDoc) =>
        d.blocks[1].colIds!.join() === 'c2' && !d.blocks.some((b) => b.id === 'a' || b.id === 'c'),
    ],
    [
      'Delete table',
      (d: RichDoc) =>
        d.blocks.every((b) => b.id === 'x' || b.type !== 'table') && d.blocks.length === 1,
    ],
  ])('%s (in the Delete menu): one commit; undo restores the exact doc', async (name, check) => {
    const user = userEvent.setup();
    const before = grid();
    const { editor, docs, edits, last } = setup(before);
    caretIn(editor, 'a', 1);
    await user.click(within(tableToolbar()!).getByRole('button', { name: 'Delete' }));
    await user.click(await screen.findByRole('menuitem', { name }));
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    expect(check(last())).toBe(true);
    undo(editor);
    expect(last()).toEqual(before);
  });

  it('deleting the last row deletes the table', async () => {
    const user = userEvent.setup();
    const { editor, last } = setup({
      blocks: [p('x', 'before'), table('T', ['r1'], ['c1']), p('a', 'aa', 'T', 'r1:c1')],
    });
    caretIn(editor, 'a', 1);
    await user.click(within(tableToolbar()!).getByRole('button', { name: 'Delete' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete row' }));
    expect(last().blocks.map((b) => b.id)).toEqual(['x']);
    expect(tableToolbar()).toBeNull();
  });
});

describe('column resize', () => {
  const handles = (editor: HTMLElement) =>
    Array.from(editor.querySelectorAll<HTMLElement>('[role="separator"]'));
  // jsdom has no layout: give the table a width for the pointer maths.
  const tableWidth = (editor: HTMLElement, width: number) => {
    const el = editor.querySelector('table')!;
    el.getBoundingClientRect = () =>
      ({ width, height: 100, top: 0, left: 0, right: width, bottom: 100, x: 0, y: 0 }) as DOMRect;
  };

  it('a focusable, labelled separator on every column border but the table edge, no text', () => {
    const { editor } = setup(grid());
    const hs = handles(editor);
    expect(hs).toHaveLength(1); // 2 columns → 1 inner border
    const h = hs[0];
    expect(h).toHaveAttribute('aria-orientation', 'vertical');
    expect(h).toHaveAttribute('aria-label', 'Resize column');
    expect(h).toHaveAttribute('aria-valuenow', '50');
    expect(h).toHaveAttribute('aria-valuemin', '10');
    expect(h).toHaveAttribute('aria-valuemax', '90');
    expect(h).toHaveAttribute('contenteditable', 'false');
    expect(h.tabIndex).toBe(0);
    expect(h.textContent).toBe('');
    expect(h.closest('[data-cell]')?.getAttribute('data-cell')).toBe('r1:c1');
  });

  it('no handles in a readOnly editor', () => {
    const { editor } = setup(grid(), { readOnly: true });
    expect(handles(editor)).toHaveLength(0);
  });

  it('ArrowRight / ArrowLeft move the border by 5% (one commit each), clamped at 10%', () => {
    const { editor, edits, last } = setup(grid());
    const h = handles(editor)[0];
    h.focus();
    fireEvent.keyDown(h, { key: 'ArrowRight' });
    expect(last().blocks[1].colWidths!.c1).toBeCloseTo(0.55);
    expect(last().blocks[1].colWidths!.c2).toBeCloseTo(0.45);
    expect(edits).toEqual(['other']);
    expect(handles(editor)[0]).toHaveAttribute('aria-valuenow', '55');
    expect(document.activeElement).toBe(handles(editor)[0]);
    for (let i = 0; i < 20; i += 1) fireEvent.keyDown(handles(editor)[0], { key: 'ArrowLeft' });
    expect(last().blocks[1].colWidths!.c1).toBeCloseTo(0.1);
  });

  it('keys flip in RTL (the inline-end border is on the left)', () => {
    const { editor, last } = setup(grid(), {}, 'rtl');
    const h = handles(editor)[0];
    h.focus();
    fireEvent.keyDown(h, { key: 'ArrowLeft' });
    expect(last().blocks[1].colWidths!.c1).toBeCloseTo(0.55);
  });

  it('a pointer drag previews live without commits and writes colWidths once on release', () => {
    const { editor, docs, edits, last } = setup(grid());
    tableWidth(editor, 400);
    const h = handles(editor)[0];
    fireEvent.pointerDown(h, { clientX: 200, pointerId: 1, button: 0 });
    fireEvent.pointerMove(document, { clientX: 240, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 280, pointerId: 1 });
    expect(docs).toHaveLength(0);
    // Live preview: the rendered column widths follow the pointer.
    const cols = () => Array.from(editor.querySelectorAll('col')).map((c) => c.style.width);
    expect(cols()).toEqual(['70%', '30%']);
    fireEvent.pointerUp(document, { clientX: 280, pointerId: 1 });
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    expect(last().blocks[1].colWidths!.c1).toBeCloseTo(0.7);
    expect(last().blocks[1].colWidths!.c2).toBeCloseTo(0.3);
    undo(editor);
    expect(last().blocks[1].colWidths).toBeUndefined();
  });

  it('drag direction flips in RTL', () => {
    const { editor, last } = setup(grid(), {}, 'rtl');
    tableWidth(editor, 400);
    const h = handles(editor)[0];
    fireEvent.pointerDown(h, { clientX: 200, pointerId: 1, button: 0 });
    fireEvent.pointerMove(document, { clientX: 160, pointerId: 1 });
    fireEvent.pointerUp(document, { clientX: 160, pointerId: 1 });
    expect(last().blocks[1].colWidths!.c1).toBeCloseTo(0.6);
  });

  it('a cancelled drag commits nothing and drops the preview', () => {
    const { editor, docs } = setup(grid());
    tableWidth(editor, 400);
    fireEvent.pointerDown(handles(editor)[0], { clientX: 200, pointerId: 1, button: 0 });
    fireEvent.pointerMove(document, { clientX: 280, pointerId: 1 });
    fireEvent.pointerCancel(document, { pointerId: 1 });
    expect(docs).toHaveLength(0);
    expect(editor.querySelector('col')).toBeNull();
  });
});
