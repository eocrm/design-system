// RichTextEditor.table.test.tsx — table editing wiring (DS-97): typing into an
// empty cell, Tab / arrow cell navigation, leaving the table, id renaming for new
// rows / columns. Range rules over cells live in the engine (tableRange.test.ts).
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { RichTextEditor } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { createBlock } from '../RichText/engine/model';
import type { Block, RichDoc } from '../RichText/engine/model';
import { runsText } from '../RichText/engine/inlines';
import { readSelection } from './selection';

const p = (id: string, text: string, parent?: string, cell?: string): Block =>
  createBlock('paragraph', text, { id, parent, cell });
const table = (id: string, rows: string[], cols: string[]): Block => ({
  ...createBlock('table', '', { id }),
  rowIds: rows,
  colIds: cols,
});
// 2 × 2: r1:c2 is empty (virtual paragraph); doc order interleaves cells.
const grid = (...after: Block[]): RichDoc => ({
  blocks: [
    p('x', 'before'),
    table('T', ['r1', 'r2'], ['c1', 'c2']),
    p('d', 'dd', 'T', 'r2:c2'),
    p('a', 'aa', 'T', 'r1:c1'),
    p('c', 'cc', 'T', 'r2:c1'),
    ...after,
  ],
});

function setup(
  initial: RichDoc,
  opts: { createBlockId?: () => string; readOnly?: boolean; dir?: 'rtl' } = {},
) {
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
        createBlockId={opts.createBlockId}
        readOnly={opts.readOnly}
        blocks={{ table: true }}
      />
    );
  }
  const view = render(
    <I18nProvider locale="en">
      <div dir={opts.dir}>
        <Harness />
      </div>
    </I18nProvider>,
  );
  const editor = view.container.querySelector<HTMLElement>('[role="textbox"]')!;
  return { editor, docs, edits, last: () => docs.at(-1)! };
}
function textNode(editor: HTMLElement, id: string): Node {
  const el = editor.querySelector(`[data-block-id="${id}"]`)!;
  return document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el;
}
function setRange(node: Node, offset: number, fnode = node, foffset = offset) {
  const r = document.createRange();
  r.setStart(node, offset);
  r.setEnd(fnode, foffset);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(r);
}
function select(editor: HTMLElement, a: string, ao: number, f = a, fo = ao) {
  editor.focus();
  setRange(textNode(editor, a), ao, textNode(editor, f), fo);
}
const virtualIn = (editor: HTMLElement, cell: string) =>
  editor.querySelector(`[data-cell="${cell}"] p:not([data-block-id])`)!;
function selectVirtual(editor: HTMLElement, cell: string) {
  editor.focus();
  setRange(virtualIn(editor, cell), 0);
}
function input(editor: HTMLElement, inputType: string, data: string | null = null) {
  const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'inputType', { value: inputType });
  Object.defineProperty(evt, 'data', { value: data });
  act(() => {
    editor.dispatchEvent(evt);
  });
  return evt;
}
function key(editor: HTMLElement, k: string, extra: Record<string, unknown> = {}) {
  let prevented = false;
  act(() => {
    prevented = !fireEvent.keyDown(editor, { key: k, ...extra });
  });
  return prevented;
}
const caretOf = (editor: HTMLElement) => readSelection(editor)?.anchor ?? null;
/** The cell key holding the DOM caret (a virtual paragraph included). */
const caretCell = () =>
  (document.getSelection()!.anchorNode as Node | null)?.parentElement
    ?.closest('[data-cell]')
    ?.getAttribute('data-cell') ??
  (document.getSelection()!.anchorNode as Element | null)
    ?.closest?.('[data-cell]')
    ?.getAttribute('data-cell');
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });

describe('empty cell: the virtual paragraph', () => {
  it('typing creates the cell’s first block (parent + cell) in one commit', () => {
    const { editor, docs, edits, last } = setup(grid());
    selectVirtual(editor, 'r1:c2');
    expect(input(editor, 'insertText', 'h').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['type']);
    const made = last().blocks.find((b) => runsText(b.inlines) === 'h')!;
    expect(made).toMatchObject({ parent: 'T', cell: 'r1:c2' });
    expect(caretOf(editor)).toEqual({ blockId: made.id, offset: 1 });
  });
  it('IME composition there commits the composed text into the cell', () => {
    const { editor, last } = setup(grid());
    selectVirtual(editor, 'r1:c2');
    fireEvent.compositionStart(editor);
    virtualIn(editor, 'r1:c2').textContent = 'に';
    fireEvent.compositionEnd(editor, { data: 'に' });
    expect(last().blocks.find((b) => runsText(b.inlines) === 'に')).toMatchObject({
      parent: 'T',
      cell: 'r1:c2',
    });
  });
  it('plain-text paste lands in the cell', () => {
    const { editor, last } = setup(grid());
    selectVirtual(editor, 'r1:c2');
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', {
      value: { getData: (k: string) => (k === 'text/plain' ? 'pasted' : ''), files: [] },
    });
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(last().blocks.find((b) => runsText(b.inlines) === 'pasted')).toMatchObject({
      parent: 'T',
      cell: 'r1:c2',
    });
  });
  it('Backspace there does nothing (never unwraps the table)', () => {
    const { editor, docs } = setup(grid());
    selectVirtual(editor, 'r1:c2');
    expect(input(editor, 'deleteContentBackward').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(0);
  });
  it('Enter there makes the cell’s blocks and stays in the cell', () => {
    const { editor, last } = setup(grid());
    selectVirtual(editor, 'r1:c2');
    input(editor, 'insertParagraph');
    expect(last().blocks.filter((b) => b.cell === 'r1:c2')).toHaveLength(2);
  });
});

describe('Enter / Backspace in a cell', () => {
  it('Enter makes a new block in the same cell', () => {
    const { editor, last } = setup(grid());
    select(editor, 'a', 2);
    input(editor, 'insertParagraph');
    expect(last().blocks.filter((b) => b.cell === 'r1:c1')).toHaveLength(2);
  });
  it('Backspace at a cell start changes nothing', () => {
    const { editor, docs } = setup(grid());
    select(editor, 'c', 0);
    input(editor, 'deleteContentBackward');
    expect(docs.at(-1) ?? grid()).toEqual(grid());
  });
});

describe('Tab between cells', () => {
  it('Tab → next cell start (row-major), Shift+Tab → previous', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 1);
    expect(key(editor, 'Tab')).toBe(true);
    expect(caretCell()).toBe('r1:c2'); // the empty cell's virtual paragraph
    expect(key(editor, 'Tab')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'c', offset: 0 });
    expect(key(editor, 'Tab', { shiftKey: true })).toBe(true);
    expect(caretCell()).toBe('r1:c2');
    key(editor, 'Tab', { shiftKey: true });
    expect(caretOf(editor)).toEqual({ blockId: 'a', offset: 0 });
  });
  it('Tab in the last cell adds a row below (one "other" commit) and moves there; undo restores', () => {
    const { editor, docs, edits, last } = setup(grid());
    select(editor, 'd', 1);
    key(editor, 'Tab');
    expect(docs).toHaveLength(1);
    expect(edits).toEqual(['other']);
    const t = last().blocks.find((b) => b.id === 'T')!;
    expect(t.rowIds).toHaveLength(3);
    const at = caretOf(editor)!;
    const block = last().blocks.find((b) => b.id === at.blockId)!;
    expect(block.cell).toBe(`${t.rowIds![2]}:c1`);
    undo(editor);
    expect(last()).toEqual(grid());
    // Back in the cell the Tab left (the first edit's undo has no recorded caret offset).
    expect(caretOf(editor)?.blockId).toBe('d');
  });
  it('Escape then Tab leaves the editor (not prevented)', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 1);
    key(editor, 'Escape');
    expect(key(editor, 'Tab')).toBe(false);
  });
  it('readOnly: Tab is not captured', () => {
    const { editor } = setup(grid(), { readOnly: true });
    expect(key(editor, 'Tab')).toBe(false);
  });
});

describe('arrows at cell edges', () => {
  it('ArrowDown at the last line → same column, row below; ArrowUp → row above (end)', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 2);
    expect(key(editor, 'ArrowDown')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'c', offset: 0 });
    expect(key(editor, 'ArrowUp')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'a', offset: 2 });
  });
  it('ArrowLeft at a cell start → previous cell end; ArrowRight at a cell end → next cell start', () => {
    const { editor } = setup(grid());
    select(editor, 'c', 0);
    expect(key(editor, 'ArrowLeft')).toBe(true);
    expect(caretCell()).toBe('r1:c2');
    expect(key(editor, 'ArrowRight')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'c', offset: 0 });
    select(editor, 'c', 1);
    expect(key(editor, 'ArrowRight')).toBe(false); // mid-text: the browser's
  });
  it('ArrowUp at the first row leaves the table above', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 0);
    expect(key(editor, 'ArrowUp')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'x', offset: 6 });
  });
  it('ArrowDown at the last row with nothing after creates one empty paragraph (one commit)', () => {
    const { editor, docs, edits, last } = setup(grid());
    select(editor, 'd', 2);
    expect(key(editor, 'ArrowDown')).toBe(true);
    expect(edits).toEqual(['other']);
    expect(docs).toHaveLength(1);
    const made = last().blocks.at(-1)!;
    expect(made).toMatchObject({ type: 'paragraph' });
    expect(made.parent).toBeUndefined();
    expect(made.cell).toBeUndefined();
    expect(caretOf(editor)).toEqual({ blockId: made.id, offset: 0 });
  });
  it('ArrowDown at the last row moves to the paragraph after the table when there is one', () => {
    const { editor, docs } = setup(grid(p('y', 'after')));
    select(editor, 'c', 2);
    key(editor, 'ArrowDown');
    expect(docs).toHaveLength(0);
    expect(caretOf(editor)).toEqual({ blockId: 'y', offset: 0 });
  });
  // Shift+Arrow at a cell edge selects cells (RichTextEditor.tableSelection.test.tsx).
  it('modified arrows are left to the browser', () => {
    const { editor } = setup(grid());
    select(editor, 'a', 2);
    expect(key(editor, 'ArrowDown', { altKey: true })).toBe(false);
    expect(key(editor, 'ArrowDown', { ctrlKey: true })).toBe(false);
  });
});

describe('IME composition and RTL', () => {
  it('keys during an IME composition are left alone (no caret move, no row / paragraph added)', () => {
    const { editor, docs } = setup(grid());
    select(editor, 'd', 2);
    expect(key(editor, 'Tab', { isComposing: true })).toBe(false);
    expect(key(editor, 'ArrowDown', { isComposing: true })).toBe(false);
    select(editor, 'a', 2);
    expect(key(editor, 'ArrowRight', { isComposing: true })).toBe(false);
    expect(docs).toHaveLength(0);
    expect(caretOf(editor)).toEqual({ blockId: 'a', offset: 2 });
  });
  it('RTL: ArrowRight at a cell start → the logically previous cell; ArrowLeft at its end → the next', () => {
    const { editor } = setup(grid(), { dir: 'rtl' });
    select(editor, 'c', 0);
    expect(key(editor, 'ArrowLeft')).toBe(false); // into the text: the browser's
    expect(key(editor, 'ArrowRight')).toBe(true);
    expect(caretCell()).toBe('r1:c2');
    select(editor, 'c', 2);
    expect(key(editor, 'ArrowRight')).toBe(false);
    expect(key(editor, 'ArrowLeft')).toBe(true);
    expect(caretOf(editor)).toEqual({ blockId: 'd', offset: 0 });
  });
});

describe('over-cap (overflow) blocks are ordinary blocks after the table', () => {
  // Columns past MAX_TABLE_COLS (128) are over-cap: c128's content shows after the table.
  const cols = Array.from({ length: 129 }, (_, i) => `c${i}`);
  const big = (): RichDoc => ({
    blocks: [
      table('B', ['r'], cols),
      p('live', 'live', 'B', 'r:c127'),
      p('over', 'over', 'B', 'r:c128'),
    ],
  });
  it('Tab in an overflow block is not cell navigation', () => {
    const { editor } = setup(big());
    select(editor, 'over', 1);
    expect(key(editor, 'Tab')).toBe(false);
  });
  it('ArrowDown from the last row lands on the overflow block (visually next)', () => {
    const { editor, docs } = setup(big());
    select(editor, 'live', 4);
    key(editor, 'ArrowDown');
    expect(docs).toHaveLength(0);
    expect(caretOf(editor)).toEqual({ blockId: 'over', offset: 0 });
  });
});

describe('cross-cell range edits (wiring)', () => {
  it('typing over a range from one cell into another only replaces the start cell part', () => {
    const { editor, last } = setup(grid());
    select(editor, 'a', 1, 'd', 1);
    input(editor, 'insertText', 'X');
    const text = (id: string) => runsText(last().blocks.find((b) => b.id === id)!.inlines);
    expect([text('a'), text('c'), text('d')]).toEqual(['aX', 'cc', 'dd']);
  });
});

describe('createBlockId renames new rows and columns', () => {
  it('two peers each adding a row get distinct row ids; cell keys follow', () => {
    let n1 = 0;
    let n2 = 0;
    const one = setup(grid(), { createBlockId: () => `one-${++n1}` });
    select(one.editor, 'd', 2);
    key(one.editor, 'Tab');
    const two = setup(grid(), { createBlockId: () => `two-${++n2}` });
    select(two.editor, 'd', 2);
    key(two.editor, 'Tab');
    const r1 = one.last().blocks.find((b) => b.id === 'T')!.rowIds![2];
    const r2 = two.last().blocks.find((b) => b.id === 'T')!.rowIds![2];
    expect(r1).toMatch(/^one-/);
    expect(r2).toMatch(/^two-/);
    expect(r1).not.toBe(r2);
    for (const [d, r] of [
      [one.last(), r1],
      [two.last(), r2],
    ] as const) {
      const cells = d.blocks.filter((b) => b.parent === 'T').map((b) => b.cell);
      expect(cells).toEqual(expect.arrayContaining([`${r}:c1`, `${r}:c2`]));
      expect(cells.every((c) => c!.startsWith('r') || c!.startsWith(`${r}:`))).toBe(true);
    }
  });
});
