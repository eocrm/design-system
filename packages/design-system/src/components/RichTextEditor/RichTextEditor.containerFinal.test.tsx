// RichTextEditor.containerFinal.test.tsx — container wiring from the wave-3a final
// review (DS-100/102): copy / cut, editable callout chrome, container Backspace,
// toggle keyboard + naming, toggle start state. Engine rules live in the engine tests
// (transforms / commands / fromHtml); these prove the editor wiring.
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { RichTextEditor } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import type { RichDoc } from '../RichText/engine/model';
import { fromHtml } from '../RichText/engine/fromHtml';
import { runsText } from '../RichText/engine/inlines';
import { readSelection } from './selection';

type B = RichDoc['blocks'][number];
const p = (id: string, text: string, parent?: string): B => ({
  id,
  type: 'paragraph',
  inlines: [{ text, marks: [] }],
  ...(parent ? { parent } : {}),
});
const callout = (id: string, extra: Partial<B> = {}, parent?: string): B => ({
  id,
  type: 'callout',
  inlines: [{ text: '', marks: [] }],
  ...(parent ? { parent } : {}),
  ...extra,
});
const toggle = (id: string, text: string, parent?: string): B => ({
  id,
  type: 'toggle',
  inlines: [{ text, marks: [] }],
  ...(parent ? { parent } : {}),
});
const caret = (blockId: string, offset: number) => ({
  anchor: { blockId, offset },
  focus: { blockId, offset },
});
// Structure with fresh ids mapped to indexes: [type, text, parent index].
const shape = (d: RichDoc) => {
  const at = new Map(d.blocks.map((b, i) => [b.id, i]));
  return d.blocks.map((b) => [
    b.type,
    runsText(b.inlines ?? []),
    b.parent === undefined ? undefined : at.get(b.parent),
  ]);
};
const ids = (d: RichDoc) => d.blocks.map((b) => [b.id, b.type, b.parent]);

function setup(initial: RichDoc, opts: { clone?: boolean; onKeyDown?: () => void } = {}) {
  const docs: RichDoc[] = [];
  const edits: string[] = [];
  function Harness() {
    const [doc, setDoc] = useState<RichDoc>(initial);
    return (
      <div onKeyDown={opts.onKeyDown}>
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            // `clone`: a consumer re-deriving `value` (e.g. from Yjs) — never the emitted object.
            const next = opts.clone ? structuredClone(d) : d;
            docs.push(next);
            setDoc(next);
          }}
          onEdit={(e: { kind: string }) => edits.push(e.kind)}
          blocks={{ callout: true, toggle: true }}
        />
      </div>
    );
  }
  const view = render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  const editor = view.container.querySelector<HTMLElement>('[role="textbox"]')!;
  return { editor, docs, edits };
}
function textNode(editor: HTMLElement, id: string): Node {
  const el = editor.querySelector(`[data-block-id="${id}"]`)!;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  return walker.nextNode() ?? el;
}
function select(editor: HTMLElement, a: string, ao: number, f = a, fo = ao) {
  editor.focus();
  const r = document.createRange();
  r.setStart(textNode(editor, a), ao);
  r.setEnd(textNode(editor, f), fo);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(r);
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
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });

describe('copy / cut serialize the model slice', () => {
  // A toggle from outside without `defaultOpen` starts closed: its body is hidden.
  const doc = (): RichDoc => ({
    blocks: [
      p('x', 'before'),
      callout('c', { tone: 'warning' }),
      p('a', 'in callout', 'c'),
      toggle('t', 'Sum'),
      p('k', 'hidden', 't'),
      p('y', 'after'),
    ],
  });
  const expected = [
    ['paragraph', 'fore', undefined],
    ['callout', '', undefined],
    ['paragraph', 'in callout', 1],
    ['toggle', 'Sum', undefined],
    ['paragraph', 'hidden', 3],
    ['paragraph', 'aft', undefined],
  ];

  it('copy writes the selection as model HTML + plain text; pasting it into another editor reproduces it', () => {
    const { editor } = setup(doc());
    select(editor, 'x', 2, 'y', 3);
    const data: Record<string, string> = {};
    expect(clip(editor, 'copy', data).defaultPrevented).toBe(true);
    expect(data['text/plain']).toBe('fore\nin callout\nSum\nhidden\naft');
    expect(shape(fromHtml(data['text/html']))).toEqual(expected);

    const other = setup({ blocks: [p('e', '')] });
    select(other.editor, 'e', 0);
    clip(other.editor, 'paste', data);
    const pasted = other.docs.at(-1)!;
    // The paste lands in the empty paragraph: its first block continues that line.
    expect(shape(pasted)).toEqual(expected);
  });

  it('a collapsed toggle whose summary ends the selection copies its hidden body too', () => {
    const { editor } = setup(doc());
    select(editor, 'x', 0, 't', 3);
    const data: Record<string, string> = {};
    clip(editor, 'copy', data);
    expect(shape(fromHtml(data['text/html'])).slice(3)).toEqual([
      ['toggle', 'Sum', undefined],
      ['paragraph', 'hidden', 3],
    ]);
  });

  it('a collapsed selection leaves copy to the browser', () => {
    const { editor } = setup(doc());
    select(editor, 'x', 2);
    expect(clip(editor, 'copy', {}).defaultPrevented).toBe(false);
  });

  it('cut = copy + one "other" commit; undo restores', () => {
    const { editor, docs, edits } = setup(doc());
    select(editor, 'x', 2, 'y', 3);
    const data: Record<string, string> = {};
    expect(clip(editor, 'cut', data).defaultPrevented).toBe(true);
    expect(shape(fromHtml(data['text/html']))).toEqual(expected);
    expect(edits).toEqual(['other']); // its own undo step, never coalesced with typing
    expect(docs.at(-1)!.blocks.map((b) => runsText(b.inlines))).toEqual(['beer']);
    undo(editor);
    expect(docs.at(-1)).toEqual(doc());
  });

  it('copying a word from a toggle summary pastes plain text inline', () => {
    const { editor } = setup(doc());
    select(editor, 't', 1, 't', 3);
    const data: Record<string, string> = {};
    clip(editor, 'copy', data);
    const other = setup({ blocks: [p('e', 'ab')] });
    select(other.editor, 'e', 1);
    clip(other.editor, 'paste', data);
    expect(shape(other.docs.at(-1)!)).toEqual([['paragraph', 'aumb', undefined]]);
  });

  it("selecting a callout's whole content copies the callout (tone, icon, children)", () => {
    const { editor } = setup({
      blocks: [
        p('x', 'x'),
        callout('c', { tone: 'danger', icon: '🔥' }),
        p('a', 'one', 'c'),
        p('b', 'two', 'c'),
        p('y', 'y'),
      ],
    });
    select(editor, 'a', 0, 'b', 3);
    const data: Record<string, string> = {};
    clip(editor, 'copy', data);
    const other = setup({ blocks: [p('e', '')] });
    select(other.editor, 'e', 0);
    clip(other.editor, 'paste', data);
    const pasted = other.docs.at(-1)!;
    expect(shape(pasted)).toEqual([
      ['paragraph', '', undefined],
      ['callout', '', undefined],
      ['paragraph', 'one', 1],
      ['paragraph', 'two', 1],
    ]);
    expect(pasted.blocks[1]).toMatchObject({ tone: 'danger', icon: '🔥' });
  });

  it('cutting through a collapsed toggle removes what was copied; paste restores it exactly', () => {
    const { editor, docs, edits } = setup(doc());
    select(editor, 'x', 2, 't', 3);
    const data: Record<string, string> = {};
    clip(editor, 'cut', data);
    expect(edits).toEqual(['other']);
    expect(shape(docs.at(-1)!)).toEqual([
      ['paragraph', 'be', undefined],
      ['paragraph', 'after', undefined],
    ]);
    select(editor, 'x', 2);
    clip(editor, 'paste', data);
    expect(shape(docs.at(-1)!)).toEqual(shape(doc()));
    undo(editor);
    undo(editor);
    expect(docs.at(-1)).toEqual(doc());
  });

  it("the editable markup itself (a browser's native copy) imports back as the same containers", () => {
    const { editor } = setup(doc());
    expect(shape(fromHtml(editor.innerHTML))).toEqual([
      ['paragraph', 'before', undefined],
      ['callout', '', undefined],
      ['paragraph', 'in callout', 1],
      ['toggle', 'Sum', undefined],
      ['paragraph', 'hidden', 3],
      ['paragraph', 'after', undefined],
    ]);
    expect(fromHtml(editor.innerHTML).blocks[1]).toMatchObject({ tone: 'warning' });
  });
});

describe('editable callout chrome', () => {
  it('is a note named by its tone, with a non-editable hidden icon', () => {
    const { editor } = setup({
      blocks: [
        callout('c', { tone: 'warning' }),
        p('a', 'hi', 'c'),
        callout('d', { icon: '🔥' }),
        p('b', 'yo', 'd'),
      ],
    });
    const [warn, fire] = screen.getAllByRole('note');
    expect(warn).toHaveAccessibleName('Warning:');
    expect(fire).toHaveAccessibleName('Note:');
    const icon = warn.querySelector('[data-callout-icon]')!;
    expect(icon).toHaveAttribute('contenteditable', 'false');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon.querySelector('svg')).not.toBeNull();
    expect(fire.querySelector('[data-callout-icon]')).toHaveTextContent('🔥');
    // Selection mapping is unaffected: typing at the child's start lands in it.
    select(editor, 'a', 0);
    expect(readSelection(editor)).toEqual(caret('a', 0));
  });
});

describe('Backspace at a container edge (one "other" commit, undoable)', () => {
  it('at a toggle summary start unwraps it, nested in a callout', () => {
    const initial: RichDoc = {
      blocks: [callout('o'), toggle('t', 'Sum', 'o'), p('k', 'kid', 't'), p('x', 'x')],
    };
    const { editor, docs, edits } = setup(initial);
    select(editor, 't', 0);
    input(editor, 'deleteContentBackward');
    expect(ids(docs.at(-1)!)).toEqual([
      ['o', 'callout', undefined],
      ['t', 'paragraph', 'o'],
      ['k', 'paragraph', 'o'],
      ['x', 'paragraph', undefined],
    ]);
    expect(edits).toEqual(['other']);
    expect(readSelection(editor)).toEqual(caret('t', 0));
    undo(editor);
    expect(docs.at(-1)).toEqual(initial);
  });

  it("at a container's first child lifts it out above, one level at a time", () => {
    const initial: RichDoc = {
      blocks: [callout('o'), callout('c', {}, 'o'), p('a', 'one', 'c'), p('b', 'two', 'c')],
    };
    const { editor, docs, edits } = setup(initial);
    select(editor, 'a', 0);
    input(editor, 'deleteContentBackward');
    expect(ids(docs.at(-1)!)).toEqual([
      ['o', 'callout', undefined],
      ['a', 'paragraph', 'o'],
      ['c', 'callout', 'o'],
      ['b', 'paragraph', 'c'],
    ]);
    expect(readSelection(editor)).toEqual(caret('a', 0));
    input(editor, 'deleteContentBackward');
    expect(ids(docs.at(-1)!)[0]).toEqual(['a', 'paragraph', undefined]);
    expect(edits).toEqual(['other', 'other']);
    undo(editor);
    undo(editor);
    expect(docs.at(-1)).toEqual(initial);
  });

  it("at a toggle body's first child merges it into the summary; undo restores", () => {
    const initial: RichDoc = {
      blocks: [
        { ...toggle('t', 'Sum'), defaultOpen: true },
        p('k', 'kid', 't'),
        p('m', 'more', 't'),
      ],
    };
    const { editor, docs, edits } = setup(initial);
    select(editor, 'k', 0);
    input(editor, 'deleteContentBackward');
    expect(ids(docs.at(-1)!)).toEqual([
      ['t', 'toggle', undefined],
      ['m', 'paragraph', 't'],
    ]);
    expect(runsText(docs.at(-1)!.blocks[0].inlines)).toBe('Sumkid');
    expect(edits).toEqual(['other']);
    expect(readSelection(editor)).toEqual(caret('t', 3));
    undo(editor);
    expect(docs.at(-1)).toEqual(initial);
  });

  it("at a toggle body's first code block only moves the caret to the summary end", () => {
    const { editor, docs } = setup({
      blocks: [
        { ...toggle('t', 'Sum'), defaultOpen: true },
        { id: 'c', type: 'code_block', parent: 't', inlines: [{ text: 'x', marks: [] }] },
      ],
    });
    select(editor, 'c', 0);
    input(editor, 'deleteContentBackward');
    expect(docs).toEqual([]);
    expect(readSelection(editor)).toEqual(caret('t', 3));
  });

  it('right after a collapsed toggle moves the caret to the end of its summary, still collapsed', () => {
    const initial: RichDoc = { blocks: [toggle('t', 'Sum'), p('k', 'kid', 't'), p('x', 'x')] };
    const { editor, docs } = setup(initial);
    select(editor, 'x', 0);
    input(editor, 'deleteContentBackward');
    expect(docs).toEqual([]);
    expect(readSelection(editor)).toEqual(caret('t', 3));
    expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});

describe('toggle chevron naming and Mod+Enter', () => {
  it('each chevron is described by its own summary', () => {
    setup({
      blocks: [toggle('t', 'First'), p('k', 'a', 't'), toggle('u', 'Second'), p('m', 'b', 'u')],
    });
    const [one, two] = screen.getAllByRole('button', { name: 'Expand' });
    expect(one).toHaveAccessibleDescription('First');
    expect(two).toHaveAccessibleDescription('Second');
  });

  it('chevrons are not Tab stops (Mod+Enter is the keyboard route) but stay clickable', () => {
    setup({ blocks: [toggle('t', 'Sum'), p('k', 'a', 't')] });
    const chevron = screen.getByRole('button', { name: 'Expand' });
    expect(chevron).toHaveAttribute('tabindex', '-1');
    expect(chevron).toHaveAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
    act(() => {
      fireEvent.click(chevron);
    });
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('readOnly: no caret, so each chevron is a Tab stop that toggles with Enter / Space', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider locale="en">
        <RichTextEditor
          value={{ blocks: [toggle('t', 'Sum'), p('k', 'kid', 't')] }}
          onChange={() => {}}
          readOnly
          blocks={{ callout: true, toggle: true }}
        />
      </I18nProvider>,
    );
    const chevron = screen.getByRole('button', { name: 'Expand' });
    expect(chevron).not.toHaveAttribute('tabindex');
    expect(chevron).not.toHaveAttribute('aria-keyshortcuts');
    await user.tab();
    expect(chevron).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(chevron).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(chevron).toHaveAttribute('aria-expanded', 'false');
  });

  it('Mod+Enter in a summary toggles open / closed and stops there; elsewhere it passes through', () => {
    const host = vi.fn();
    const { editor, docs } = setup(
      { blocks: [toggle('t', 'Sum'), p('k', 'kid', 't'), p('x', 'x')] },
      { onKeyDown: host },
    );
    const chevron = () => screen.getByRole('button', { name: /Expand|Collapse/ });
    select(editor, 't', 1);
    act(() => {
      fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    });
    expect(chevron()).toHaveAttribute('aria-expanded', 'true');
    act(() => {
      fireEvent.keyDown(editor, { key: 'Enter', metaKey: true });
    });
    expect(chevron()).toHaveAttribute('aria-expanded', 'false');
    expect(host).not.toHaveBeenCalled();
    expect(docs).toEqual([]); // view state only
    select(editor, 'x', 0);
    act(() => {
      fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    });
    expect(host).toHaveBeenCalledTimes(1);
  });
});

describe('toggle start state', () => {
  it('a toggle this editor creates starts open even when the consumer re-derives value', () => {
    const { editor } = setup({ blocks: [p('a', '>>')] }, { clone: true });
    select(editor, 'a', 2);
    input(editor, 'insertText', ' ');
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});

describe('Enter at the start of a non-empty toggle summary', () => {
  it('opens an empty paragraph above the toggle; the summary keeps its text', () => {
    const { editor, docs } = setup({ blocks: [toggle('t', 'Sum'), p('k', 'kid', 't')] });
    select(editor, 't', 0);
    input(editor, 'insertParagraph');
    expect(shape(docs.at(-1)!)).toEqual([
      ['paragraph', '', undefined],
      ['toggle', 'Sum', undefined],
      ['paragraph', 'kid', 1],
    ]);
    expect(readSelection(editor)?.anchor).toEqual({ blockId: 't', offset: 0 });
  });
});
