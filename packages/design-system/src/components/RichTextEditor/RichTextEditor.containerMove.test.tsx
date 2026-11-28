// RichTextEditor.containerMove.test.tsx — moving blocks into and out of callouts
// and toggles (DS-100/102): keyboard move, gutter drag, and undo (Review Focus 1).
// The move rules themselves are the engine's (blockUnit.test.ts) and the drop
// geometry is gapTarget's (blockDrop.test.ts); these prove the editor wiring.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { RichTextEditor } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import type { RichDoc } from '../RichText/engine/model';
import { readSelection } from './selection';

type B = RichDoc['blocks'][number];
const p = (id: string, text: string, parent?: string): B => ({
  id,
  type: 'paragraph',
  inlines: [{ text, marks: [] }],
  ...(parent ? { parent } : {}),
});
const callout = (id: string): B => ({ id, type: 'callout', inlines: [{ text: '', marks: [] }] });
const caret = (blockId: string, offset: number) => ({
  anchor: { blockId, offset },
  focus: { blockId, offset },
});
const shape = (d: RichDoc) => d.blocks.map((b) => [b.id, b.parent]);

function setup(initial: RichDoc) {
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
        onEdit={(e: { kind: string }) => edits.push(e.kind)}
        blockControls
        blocks={{ callout: true, toggle: true }}
      />
    );
  }
  render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  return { editor: screen.getByRole('textbox'), docs, edits };
}
function caretAt(editor: HTMLElement, id: string, offset: number) {
  editor.focus();
  const r = document.createRange();
  r.setStart(editor.querySelector(`[data-block-id="${id}"]`)!.firstChild!, offset);
  r.collapse(true);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(r);
}
function type(editor: HTMLElement, data: string) {
  const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'inputType', { value: 'insertText' });
  Object.defineProperty(evt, 'data', { value: data });
  act(() => {
    editor.dispatchEvent(evt);
  });
}
const move = (editor: HTMLElement, key: 'ArrowUp' | 'ArrowDown') =>
  act(() => {
    fireEvent.keyDown(editor, { key, ctrlKey: true, shiftKey: true });
  });
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });

describe('keyboard move (Mod+Shift+↑/↓)', () => {
  it('↑ from directly below a callout enters it as the last child; undo restores structure and caret', () => {
    const { editor, docs, edits } = setup({
      blocks: [callout('c'), p('a', 'one', 'c'), p('x', 'two')],
    });
    caretAt(editor, 'x', 1);
    type(editor, '!');
    const typed = docs.at(-1)!;
    move(editor, 'ArrowUp');
    expect(shape(docs.at(-1)!)).toEqual([
      ['c', undefined],
      ['a', 'c'],
      ['x', 'c'],
    ]);
    expect(edits.at(-1)).toBe('other');
    expect(editor.querySelector('aside [data-block-id="x"]')).not.toBeNull();
    undo(editor);
    expect(docs.at(-1)).toEqual(typed);
    expect(editor.querySelector('aside [data-block-id="x"]')).toBeNull();
    expect(readSelection(editor)).toEqual(caret('x', 2));
  });

  it('↑ at the first child steps out above the container; ↓ steps back in as its first child', () => {
    const { editor, docs } = setup({
      blocks: [callout('c'), p('a', 'one', 'c'), p('b', 'two', 'c')],
    });
    caretAt(editor, 'a', 0);
    move(editor, 'ArrowUp');
    expect(shape(docs.at(-1)!)).toEqual([
      ['a', undefined],
      ['c', undefined],
      ['b', 'c'],
    ]);
    move(editor, 'ArrowDown');
    expect(shape(docs.at(-1)!)).toEqual([
      ['c', undefined],
      ['a', 'c'],
      ['b', 'c'],
    ]);
  });

  it('↑ into a collapsed toggle opens it, so the moved caret stays visible', () => {
    const { editor, docs } = setup({
      blocks: [
        { id: 't', type: 'toggle', inlines: [{ text: 'T', marks: [] }] },
        p('a', 'one', 't'),
        p('x', 'two'),
      ],
    });
    // A toggle from outside without `defaultOpen` starts closed.
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    caretAt(editor, 'x', 0);
    move(editor, 'ArrowUp');
    expect(shape(docs.at(-1)!)).toEqual([
      ['t', undefined],
      ['a', 't'],
      ['x', 't'],
    ]);
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(editor.querySelector('[data-block-id="x"]')!.closest('[hidden]')).toBeNull();
  });

  it('↓ into a collapsed toggle opens it and enters as its first child', () => {
    const { editor, docs } = setup({
      blocks: [
        p('x', 'two'),
        { id: 't', type: 'toggle', inlines: [{ text: 'T', marks: [] }] },
        p('a', 'one', 't'),
      ],
    });
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    caretAt(editor, 'x', 0);
    move(editor, 'ArrowDown');
    expect(shape(docs.at(-1)!)).toEqual([
      ['t', undefined],
      ['x', 't'],
      ['a', 't'],
    ]);
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(editor.querySelector('[data-block-id="x"]')!.closest('[hidden]')).toBeNull();
  });
});

describe('gutter on containers and drag', () => {
  // jsdom has no layout: stand in boxes by data attribute.
  // callout c 0..56 (children inset 16px), a 8..28, b 28..48, x 56..76.
  const boxes: Record<string, [top: number, height: number, left: number]> = {
    'container:c': [0, 56, 0],
    a: [8, 20, 16],
    b: [28, 20, 16],
    x: [56, 20, 0],
  };
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const id = this.getAttribute('data-block-id');
      const box = this.getAttribute('data-container-id');
      const [top, height, left] = boxes[id ?? `container:${box}`] ?? [0, 0, 0];
      return {
        top,
        height,
        left,
        width: 200,
        bottom: top + height,
        right: left + 200,
        x: left,
        y: top,
        toJSON: () => ({}),
      } as DOMRect;
    });
  });
  afterEach(() => vi.restoreAllMocks());
  const initial = (): RichDoc => ({
    blocks: [callout('c'), p('a', 'one', 'c'), p('b', 'two', 'c'), p('x', 'three')],
  });
  const gutter = () =>
    screen
      .getByRole('button', { name: 'Insert block below' })
      .closest('[contenteditable="false"]') as HTMLElement;

  it('hovering a callout wrapper (not a child) targets the callout itself', () => {
    const { editor, docs } = setup(initial());
    fireEvent.mouseOver(editor.querySelector('aside')!);
    expect(gutter().style.top).toBe('0px');
    act(() => {
      screen.getByRole('button', { name: 'Insert block below' }).click();
    });
    const d = docs.at(-1)!;
    expect(d.blocks.map((b) => b.id).slice(0, 3)).toEqual(['c', 'a', 'b']);
    expect(d.blocks[3].parent).toBeUndefined(); // the new paragraph sits after the callout
    expect(d.blocks[4].id).toBe('x');
  });

  it('dragging a top-level block between two callout children re-parents it; undo restores', () => {
    const { editor, docs, edits } = setup(initial());
    fireEvent.mouseOver(editor.querySelector('[data-block-id="x"]')!);
    fireEvent.pointerDown(gutter(), { clientX: 0, clientY: 66, button: 0, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 0, clientY: 56 });
    fireEvent.pointerMove(document, { clientX: 0, clientY: 30 });
    fireEvent.pointerUp(document, { clientX: 0, clientY: 30 });
    expect(shape(docs.at(-1)!)).toEqual([
      ['c', undefined],
      ['a', 'c'],
      ['x', 'c'],
      ['b', 'c'],
    ]);
    expect(edits).toEqual(['other']);
    undo(editor);
    expect(docs.at(-1)).toEqual(initial());
  });
});

describe('drag into and out of table cells', () => {
  // jsdom has no layout. table t 0..100 (rows 0..50 / 50..100, columns 0..100 /
  // 100..200); a in A1 5..25; b in B2 55..75; x 100..120.
  const boxes: Record<string, [top: number, height: number, left: number, width: number]> = {
    'container:t': [0, 100, 0, 200],
    scroll: [0, 100, 0, 200],
    'cell:r1:c1': [0, 50, 0, 100],
    'cell:r1:c2': [0, 50, 100, 100],
    'cell:r2:c1': [50, 50, 0, 100],
    'cell:r2:c2': [50, 50, 100, 100],
    a: [5, 20, 4, 92],
    b: [55, 20, 104, 92],
    x: [100, 20, 0, 200],
  };
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const id = this.getAttribute('data-block-id');
      const box = this.getAttribute('data-container-id');
      const cell = this.getAttribute('data-cell');
      const key =
        id ??
        (box
          ? `container:${box}`
          : cell
            ? `cell:${cell}`
            : this.hasAttribute('data-table-scroll')
              ? 'scroll'
              : '');
      const [top, height, left, width] = boxes[key] ?? [0, 0, 0, 0];
      return {
        top,
        height,
        left,
        width,
        bottom: top + height,
        right: left + width,
        x: left,
        y: top,
        toJSON: () => ({}),
      } as DOMRect;
    });
  });
  afterEach(() => vi.restoreAllMocks());
  const initial = (): RichDoc => ({
    blocks: [
      {
        id: 't',
        type: 'table',
        inlines: [{ text: '', marks: [] }],
        rowIds: ['r1', 'r2'],
        colIds: ['c1', 'c2'],
      },
      { ...p('a', 'one', 't'), cell: 'r1:c1' },
      { ...p('b', 'two', 't'), cell: 'r2:c2' },
      p('x', 'three'),
    ],
  });
  const cells = (d: RichDoc) => d.blocks.map((b) => [b.id, b.parent, b.cell]);
  function setupTable() {
    const docs: RichDoc[] = [];
    const edits: string[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial());
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
          onEdit={(e: { kind: string }) => edits.push(e.kind)}
          blockControls
          blocks={{ table: true }}
        />
      );
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    return { editor: screen.getByRole('textbox'), docs, edits };
  }
  const gutter = () =>
    screen
      .getByRole('button', { name: 'Insert block below' })
      .closest('[contenteditable="false"]') as HTMLElement;
  function dragTo(fromY: number, toX: number, toY: number) {
    fireEvent.pointerDown(gutter(), { clientX: 0, clientY: fromY, button: 0, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 0, clientY: fromY + 10 });
    fireEvent.pointerMove(document, { clientX: toX, clientY: toY });
    fireEvent.pointerUp(document, { clientX: toX, clientY: toY });
  }

  it('drags a paragraph into cell B2 (one commit); undo restores', () => {
    const { editor, docs, edits } = setupTable();
    fireEvent.mouseOver(editor.querySelector('[data-block-id="x"]')!);
    dragTo(110, 150, 90);
    expect(cells(docs.at(-1)!)).toEqual([
      ['t', undefined, undefined],
      ['a', 't', 'r1:c1'],
      ['b', 't', 'r2:c2'],
      ['x', 't', 'r2:c2'],
    ]);
    expect(edits).toEqual(['other']);
    undo(editor);
    expect(docs.at(-1)).toEqual(initial());
  });

  it('drags a block out of a cell to top level, dropping its cell', () => {
    const { editor, docs } = setupTable();
    fireEvent.mouseOver(editor.querySelector('[data-block-id="b"]')!);
    dragTo(65, -100, 130);
    expect(cells(docs.at(-1)!)).toEqual([
      ['t', undefined, undefined],
      ['a', 't', 'r1:c1'],
      ['x', undefined, undefined],
      ['b', undefined, undefined],
    ]);
  });
});
