// RichTextEditor.tableSelection.test.tsx — cell-rectangle wiring (DS-97): making it
// (Shift+Arrow, pointer drag, Shift+click), its highlight and announcement,
// clearing / typing over / copy / cut / paste, undo, readOnly, the public
// selection. The pure rules (rectangle, TSV, fills) live in tableSelection.test.ts.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, useState } from 'react';
import { RichTextEditor, type RichTextEditorController } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { ru } from '../../i18n/ru';
import { createBlock } from '../RichText/engine/model';
import type { Block, Range, RichDoc } from '../RichText/engine/model';
import { runsText } from '../RichText/engine/inlines';
import { gridIds } from '../RichText/engine/containers';
import { fromHtml } from '../RichText/engine/fromHtml';

const p = (id: string, text: string, parent?: string, cell?: string): Block =>
  createBlock('paragraph', text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[]): Block => ({
  ...createBlock('table', '', { id }),
  rowIds: rows,
  colIds: cols,
});
const grid = (): RichDoc => ({
  blocks: [
    p('x', 'before'),
    table('T', ['r1', 'r2'], ['c1', 'c2']),
    p('a', 'aa', 'T', 'r1:c1'),
    p('b', 'bb', 'T', 'r1:c2'),
    p('c', 'cc', 'T', 'r2:c1'),
    p('d', 'dd', 'T', 'r2:c2'),
    p('y', 'after'),
  ],
});

function setup(
  initial: RichDoc,
  opts: { readOnly?: boolean; locale?: 'en' | 'ru'; tables?: boolean; external?: boolean } = {},
) {
  const docs: RichDoc[] = [];
  const edits: string[] = [];
  const sels: (Range | null)[] = [];
  const controller = createRef<RichTextEditorController>();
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
        onSelectionChange={(s) => sels.push(s)}
        controller={controller}
        readOnly={opts.readOnly}
        history={opts.external ? 'external' : undefined}
        onUndo={opts.external ? () => {} : undefined}
        blocks={{ table: opts.tables ?? true }}
      />
    );
  }
  const view = render(
    <I18nProvider locale={opts.locale ?? 'en'} messages={opts.locale === 'ru' ? ru : undefined}>
      <Harness />
    </I18nProvider>,
  );
  const editor = view.container.querySelector<HTMLElement>('[role="textbox"]')!;
  return { editor, docs, edits, sels, controller, last: () => docs.at(-1)!, unmount: view.unmount };
}
const textNode = (editor: HTMLElement, id: string): Node => {
  const el = editor.querySelector(`[data-block-id="${id}"]`)!;
  return document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el;
};
function select(editor: HTMLElement, id: string, offset: number) {
  editor.focus();
  const r = document.createRange();
  r.setStart(textNode(editor, id), offset);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(r);
}
const cellEl = (editor: HTMLElement, key: string) =>
  editor.querySelector<HTMLElement>(`[data-cell="${key}"]`)!;
const selectedCells = (editor: HTMLElement) =>
  Array.from(editor.querySelectorAll('[data-cell][data-selected]')).map((c) =>
    c.getAttribute('data-cell'),
  );
function key(editor: HTMLElement, k: string, extra: Record<string, unknown> = {}) {
  let prevented = false;
  act(() => {
    prevented = !fireEvent.keyDown(editor, { key: k, ...extra });
  });
  return prevented;
}
function clip(editor: HTMLElement, type: 'copy' | 'cut' | 'paste', data: Record<string, string>) {
  const evt = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'clipboardData', {
    value: {
      getData: (k: string) => data[k] ?? '',
      setData: (k: string, v: string) => {
        data[k] = v;
      },
      files: [],
    },
  });
  act(() => {
    editor.dispatchEvent(evt);
  });
  return evt;
}
/** Pointer drag from cell `from` over cell `to`, released there. */
function drag(editor: HTMLElement, from: string, to: string) {
  editor.focus();
  act(() => {
    fireEvent.pointerDown(textNode(editor, from).parentElement!, { button: 0 });
    fireEvent.pointerMove(textNode(editor, to).parentElement!);
    fireEvent.pointerUp(textNode(editor, to).parentElement!);
  });
}
const text = (d: RichDoc, id: string) => runsText(d.blocks.find((b) => b.id === id)!.inlines);
/** Texts of cell `cell`'s direct children. */
const cellTexts = (d: RichDoc, cell: string) =>
  d.blocks.filter((b) => b.parent === 'T' && b.cell === cell).map((b) => runsText(b.inlines));
// The live region writes its text after a short delay.
const announced = (t: string) =>
  waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(t));
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });

describe('making a cell rectangle', () => {
  it('Shift+Arrow at a cell edge selects into the next cell; highlight, announcement, Escape', async () => {
    const { editor, docs } = setup(grid());
    select(editor, 'a', 2);
    expect(key(editor, 'ArrowRight', { shiftKey: true })).toBe(true);
    expect(selectedCells(editor)).toEqual(['r1:c1', 'r1:c2']);
    await announced('2 cells selected, A1 to B1');
    // Not ARIA on a plain cell (aria-allowed-attr): the announcement carries it.
    expect(editor.querySelector('[aria-selected]')).toBeNull();
    expect(key(editor, 'ArrowDown', { shiftKey: true })).toBe(true);
    expect(selectedCells(editor)).toEqual(['r1:c1', 'r1:c2', 'r2:c1', 'r2:c2']);
    key(editor, 'Escape');
    expect(selectedCells(editor)).toEqual([]);
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
    expect(docs).toHaveLength(0);
  });
  it('the cell-count region is mounted (empty) with tables on or a table in the doc, else absent', () => {
    const on = setup({ blocks: [p('x', 'plain')] });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    on.unmount();
    const inDoc = setup(grid(), { tables: false });
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    inDoc.unmount();
    setup({ blocks: [p('x', 'plain')] }, { tables: false });
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('[data-table-selection-status]')).toBeNull();
  });
  it('shrinking back to one cell restores the caret where it was', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 2);
    key(editor, 'ArrowRight', { shiftKey: true });
    key(editor, 'ArrowLeft', { shiftKey: true });
    expect(selectedCells(editor)).toEqual([]);
    const s = document.getSelection()!;
    expect([s.anchorNode, s.anchorOffset]).toEqual([textNode(editor, 'a'), 2]);
  });
  it('a drag rectangle shrunk to one cell never restores an older rectangle’s caret', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 2);
    key(editor, 'ArrowRight', { shiftKey: true });
    key(editor, 'Escape');
    drag(editor, 'b', 'a');
    key(editor, 'ArrowRight', { shiftKey: true });
    expect(selectedCells(editor)).toEqual([]);
    // Not back at a:2 (the earlier Shift rectangle's start): in the drag's anchor cell.
    expect(document.getSelection()!.anchorNode?.parentElement?.closest('[data-cell]')).toBe(
      cellEl(editor, 'r1:c2'),
    );
  });
  it('Shift+Arrow at the last cell of a row clamps (no wrap to the next row)', () => {
    const { editor } = setup(grid());
    select(editor, 'b', 2);
    expect(key(editor, 'ArrowRight', { shiftKey: true })).toBe(false);
    expect(selectedCells(editor)).toEqual([]);
  });
  it('Shift+Arrow inside a cell stays a text selection', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 1);
    expect(key(editor, 'ArrowRight', { shiftKey: true })).toBe(false);
    expect(selectedCells(editor)).toEqual([]);
  });
  it('pointer drag from one cell over another; a plain click clears it', () => {
    const { editor } = setup(grid());
    drag(editor, 'a', 'd');
    expect(selectedCells(editor)).toHaveLength(4);
    act(() => {
      fireEvent.pointerDown(textNode(editor, 'x').parentElement!, { button: 0 });
    });
    expect(selectedCells(editor)).toEqual([]);
  });
  it('Shift+click into another cell', () => {
    const { editor } = setup(grid());
    select(editor, 'b', 0);
    act(() => {
      fireEvent.pointerDown(textNode(editor, 'c').parentElement!, { button: 0, shiftKey: true });
    });
    expect(selectedCells(editor)).toHaveLength(4);
    // Its compatibility mousedown never came: the next plain click is not swallowed.
    const plain = fireEvent.mouseDown(textNode(editor, 'x').parentElement!);
    expect(plain).toBe(true);
  });
  it('a touch / pen drag (captured to the start cell) reads the cell under the pointer', () => {
    const { editor } = setup(grid());
    const d = cellEl(editor, 'r2:c2');
    const was = document.elementFromPoint;
    document.elementFromPoint = () => d;
    try {
      editor.focus();
      act(() => {
        fireEvent.pointerDown(textNode(editor, 'a').parentElement!, { button: 0 });
        fireEvent.pointerMove(textNode(editor, 'a').parentElement!);
        fireEvent.pointerUp(textNode(editor, 'a').parentElement!);
      });
    } finally {
      document.elementFromPoint = was;
    }
    expect(selectedCells(editor)).toHaveLength(4);
  });
  it('Russian plural forms', async () => {
    const { editor } = setup(grid(), { locale: 'ru' });
    select(editor, 'a', 2);
    key(editor, 'ArrowRight', { shiftKey: true });
    await announced('Выделено 2 ячейки, с A1 по B1');
    key(editor, 'ArrowDown', { shiftKey: true });
    await announced('Выделено 4 ячейки, с A1 по B2');
  });
  it('public selection: anchor cell start → focus cell end', () => {
    const { editor, controller, sels } = setup(grid());
    drag(editor, 'b', 'c');
    const want = { anchor: { blockId: 'b', offset: 0 }, focus: { blockId: 'c', offset: 2 } };
    expect(controller.current!.getSelection()).toEqual(want);
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(sels.at(-1)).toEqual(want);
  });
});

describe('editing a cell rectangle', () => {
  it('Delete clears the cells (one empty paragraph each) in one delete commit; undo restores', () => {
    const { editor, docs, edits, last } = setup(grid());
    drag(editor, 'a', 'c');
    expect(key(editor, 'Delete')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['delete']);
    expect(cellTexts(last(), 'r1:c1')).toEqual(['']);
    expect(cellTexts(last(), 'r2:c1')).toEqual(['']);
    expect(text(last(), 'b')).toBe('bb');
    expect(selectedCells(editor)).toEqual([]);
    undo(editor);
    expect(last()).toEqual(grid());
    expect(selectedCells(editor)).toEqual([]);
  });
  it('a rectangle clear is its own undo step (never merged with typing before it)', () => {
    const { editor, last } = setup(grid());
    select(editor, 'y', 5);
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: '!' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    drag(editor, 'a', 'b');
    key(editor, 'Q');
    undo(editor);
    expect(text(last(), 'y')).toBe('after!');
    expect(text(last(), 'a')).toBe('aa');
  });
  it('external history: undo still drops the rectangle', () => {
    const { editor } = setup(grid(), { external: true });
    drag(editor, 'a', 'b');
    undo(editor);
    expect(selectedCells(editor)).toEqual([]);
  });
  it('typing replaces the anchor cell’s content and clears the others, one commit', () => {
    const { editor, docs, last } = setup(grid());
    drag(editor, 'b', 'd');
    expect(key(editor, 'Q')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(cellTexts(last(), 'r1:c2')).toEqual(['Q']);
    expect(cellTexts(last(), 'r2:c2')).toEqual(['']);
    expect(selectedCells(editor)).toEqual([]);
  });
  it('IME composition: the rectangle goes, the caret moves into the anchor cell, nothing edited', () => {
    const { editor, docs } = setup(grid());
    drag(editor, 'b', 'd');
    act(() => {
      fireEvent.compositionStart(editor);
    });
    expect(selectedCells(editor)).toEqual([]);
    expect(document.getSelection()!.anchorNode?.parentElement?.closest('[data-cell]')).toBe(
      cellEl(editor, 'r1:c2'),
    );
    expect(docs).toHaveLength(0);
  });
  it('copy: TSV text and an HTML table of exactly the rectangle', () => {
    const { editor, docs } = setup(grid());
    drag(editor, 'b', 'd');
    const data: Record<string, string> = {};
    expect(clip(editor, 'copy', data).defaultPrevented).toBe(true);
    expect(data['text/plain']).toBe('bb\ndd');
    const t = fromHtml(data['text/html']).blocks.find((b) => b.type === 'table')!;
    expect(gridIds(t).rows).toHaveLength(2);
    expect(gridIds(t).cols).toHaveLength(1);
    expect(docs).toHaveLength(0);
  });
  it('cut: copy, then the cells cleared in one commit', () => {
    const { editor, docs, last } = setup(grid());
    drag(editor, 'a', 'b');
    const data: Record<string, string> = {};
    clip(editor, 'cut', data);
    expect(data['text/plain']).toBe('aa\tbb');
    expect(docs).toHaveLength(1);
    expect([cellTexts(last(), 'r1:c1'), cellTexts(last(), 'r1:c2')]).toEqual([[''], ['']]);
  });
  it('readOnly: a rectangle copies, but never clears, cuts or pastes', () => {
    const { editor, docs } = setup(grid(), { readOnly: true });
    drag(editor, 'a', 'd');
    expect(selectedCells(editor)).toHaveLength(4);
    const data: Record<string, string> = {};
    clip(editor, 'cut', data);
    expect(data['text/plain']).toBe('aa\tbb\ncc\tdd');
    key(editor, 'Delete');
    clip(editor, 'paste', { 'text/plain': '1\t2' });
    expect(docs).toHaveLength(0);
  });
});

describe('pasting into cells', () => {
  it('TSV at the caret fills from its cell, growing the grid, one commit; undo restores', () => {
    const { editor, docs, edits, last } = setup(grid());
    select(editor, 'd', 1);
    expect(clip(editor, 'paste', { 'text/plain': '1\t2\n3\t4\n' }).defaultPrevented).toBe(true);
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    const t = last().blocks.find((b) => b.id === 'T')!;
    const { rows, cols } = gridIds(t);
    expect([rows.length, cols.length]).toEqual([3, 3]);
    expect(cellTexts(last(), 'r2:c2')).toEqual(['1']);
    expect(cellTexts(last(), `${rows[2]}:${cols[2]}`)).toEqual(['4']);
    undo(editor);
    expect(last()).toEqual(grid());
  });
  it('IDE code (non-table HTML + tab-indented text) is a normal paste', () => {
    const { editor, last } = setup(grid());
    select(editor, 'd', 1);
    clip(editor, 'paste', {
      'text/html': '<div><span style="color:#569cd6">if</span><span> (x) {</span></div>',
      'text/plain': '\tfoo',
    });
    expect(gridIds(last().blocks.find((b) => b.id === 'T')!).cols).toHaveLength(2);
    expect(cellTexts(last(), 'r2:c1')).toEqual(['cc']);
  });
  it('plain text without a tab is a normal paste', () => {
    const { editor } = setup(grid());
    select(editor, 'd', 1);
    expect(clip(editor, 'paste', { 'text/plain': 'one\ntwo' }).defaultPrevented).toBe(false);
  });
  it('with a rectangle, fills from its top-left', () => {
    const { editor, last } = setup(grid());
    drag(editor, 'd', 'b');
    clip(editor, 'paste', { 'text/plain': 'P\tQ' });
    expect(cellTexts(last(), 'r1:c2')).toEqual(['P']);
    expect(gridIds(last().blocks.find((b) => b.id === 'T')!).cols).toHaveLength(3);
  });
  // Review Focus 3: tables as Google Sheets, Google Docs and Word put them on the clipboard.
  const sheets =
    '<google-sheets-html-origin><style>td{}</style><table xmlns="http://www.w3.org/1999/xhtml" cellspacing="0" cellpadding="0" dir="ltr" border="1" data-sheets-root="1"><colgroup><col width="100"/><col width="100"/></colgroup><tbody><tr style="height:21px;"><td>s1</td><td>s2</td></tr><tr style="height:21px;"><td>s3</td><td></td></tr></tbody></table>';
  const gdocs =
    '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><div dir="ltr"><table><colgroup><col width="300"/><col width="300"/></colgroup><tbody><tr><td><p dir="ltr"><span>s1</span></p></td><td><p dir="ltr"><span>s2</span></p></td></tr><tr><td><p dir="ltr"><span>s3</span></p></td><td><br></td></tr></tbody></table></div><br></b>';
  const word =
    '<html><body><!--StartFragment--><table class="MsoTableGrid" border="1"><tr><td><p class="MsoNormal">s1<o:p></o:p></p></td><td><p class="MsoNormal">s2</p></td></tr><tr><td><p class="MsoNormal">s3</p></td><td><p class="MsoNormal"><o:p>&nbsp;</o:p></p></td></tr></table><p class="MsoNormal"><o:p>&nbsp;</o:p></p><!--EndFragment--></body></html>';
  it.each([
    ['Sheets', sheets],
    ['Docs', gdocs],
    ['Word', word],
  ])('a %s table into a cell fills the cells', (_, html) => {
    const { editor, docs, last } = setup(grid());
    select(editor, 'a', 0);
    clip(editor, 'paste', { 'text/html': html, 'text/plain': 's1\ts2\ns3\t' });
    expect(docs).toHaveLength(1);
    expect(last().blocks.filter((b) => b.type === 'table')).toHaveLength(1);
    expect([
      cellTexts(last(), 'r1:c1'),
      cellTexts(last(), 'r1:c2'),
      cellTexts(last(), 'r2:c1'),
    ]).toEqual([['s1'], ['s2'], ['s3']]);
    expect(cellTexts(last(), 'r2:c2').join('').trim()).toBe('');
  });
  it.each([
    ['Sheets', sheets],
    ['Docs', gdocs],
    ['Word', word],
  ])('a %s table into a paragraph creates a table', (_, html) => {
    const { editor, last } = setup(grid());
    select(editor, 'y', 5);
    clip(editor, 'paste', { 'text/html': html, 'text/plain': 's1\ts2\ns3\t' });
    expect(last().blocks.filter((b) => b.type === 'table')).toHaveLength(2);
  });
  it('tables off: a TSV paste into a cell is a normal paste', () => {
    const { editor } = setup(grid(), { tables: false });
    select(editor, 'd', 1);
    expect(clip(editor, 'paste', { 'text/plain': '1\t2' }).defaultPrevented).toBe(false);
  });
});
