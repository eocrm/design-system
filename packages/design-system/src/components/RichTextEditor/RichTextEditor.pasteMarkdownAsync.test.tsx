// RichTextEditor.pasteMarkdownAsync.test.tsx — `pasteMarkdown`'s lazily loaded converter
// (DS-110): a paste before the chunk arrives converts once it does, unless the doc or
// caret moved, the editor unmounted or the host rebuilt `value`; a rejected chunk keeps
// the literal text and the next paste retries. Each test re-imports the editor
// (vi.resetModules + vi.doMock) so its module-level loader starts empty, gated by `chunk`.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ComponentType, type ReactNode } from 'react';
import type { RichTextEditorProps } from './RichTextEditor';
import type { RichDoc } from '../RichText/engine/model';

const chunk = vi.hoisted(() => {
  const gate = () => {
    let open: () => void = () => {};
    let fail: () => void = () => {};
    const ready = new Promise<void>((res, rej) => {
      open = res;
      fail = () => rej(new Error('chunk failed'));
    });
    ready.catch(() => {}); // a gate nobody awaited fails quietly
    return { ready, open, fail };
  };
  return { gate, current: gate() };
});
const MD = '## Plan\n\n- one\n- two';

/** A fresh editor module (empty loader) plus the helpers bound to it. */
async function fresh() {
  vi.resetModules();
  chunk.current = chunk.gate();
  // doMock per test: a fresh factory run (a hoisted vi.mock's module outlives resetModules).
  vi.doMock('./pasteMarkdown', async (orig: () => Promise<unknown>) => {
    await chunk.current.ready;
    return orig();
  });
  const { RichTextEditor } = await import('./RichTextEditor');
  const { I18nProvider } = await import('../../i18n');
  const { createBlock } = await import('../RichText/engine/model');
  const Editor = RichTextEditor as ComponentType<RichTextEditorProps>;
  let rebuild: () => void = () => {};
  function Harness({
    id,
    docs,
    ...props
  }: { id: string; docs: RichDoc[] } & Partial<RichTextEditorProps>) {
    const [doc, set] = useState<RichDoc>({ blocks: [createBlock('paragraph', '', { id })] });
    rebuild = () => set((d) => ({ blocks: d.blocks.map((b) => ({ ...b })) }));
    return (
      <Editor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          set(d);
        }}
        pasteMarkdown="auto"
        aria-label={id}
        {...props}
      />
    );
  }
  const wrap = (ui: ReactNode) => <I18nProvider locale="en">{ui}</I18nProvider>;
  return { Harness, wrap, rebuild: () => act(() => rebuild()) };
}

function caretIn(editor: HTMLElement, id: string, atEnd = false) {
  editor.focus();
  const el = editor.querySelector<HTMLElement>(`[data-block-id="${id}"]`)!;
  const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
  const r = document.createRange();
  r.setStart(node ?? el, atEnd && node ? node.textContent!.length : 0);
  act(() => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
}
function paste(editor: HTMLElement) {
  act(() => {
    fireEvent.paste(editor, {
      clipboardData: { getData: (t: string) => (t === 'text/plain' ? MD : ''), files: [] },
    });
  });
}
// The chunk's import settled (the shared registry entry), then a macrotask for the
// editor's own `.then`.
const settle = () =>
  act(async () => {
    await import('./pasteMarkdown').catch(() => {});
    await new Promise((r) => setTimeout(r, 0));
  });
const types = (d: RichDoc) => d.blocks.map((b) => b.type);

it('a paste before the chunk loads lands the literal text, then converts once it loads', async () => {
  const { Harness, wrap } = await fresh();
  const docs: RichDoc[] = [];
  render(wrap(<Harness id="a" docs={docs} />));
  const ed = screen.getByLabelText('a');
  caretIn(ed, 'a');
  paste(ed);
  expect(docs).toHaveLength(1);
  expect(types(docs[0])).toEqual(['paragraph']);
  chunk.current.open();
  await settle();
  expect(docs).toHaveLength(2);
  expect(types(docs[1])).toEqual(['heading', 'bullet_item', 'bullet_item']);
});

it('a rejected chunk keeps the literal text without throwing, and the next paste retries', async () => {
  const { Harness, wrap } = await fresh();
  const docs: RichDoc[] = [];
  render(wrap(<Harness id="a" docs={docs} />));
  const ed = screen.getByLabelText('a');
  caretIn(ed, 'a');
  paste(ed);
  chunk.current.fail();
  await settle();
  expect(docs).toHaveLength(1);
  // Retry: the loader was reset, so this paste imports again (and succeeds).
  chunk.current = chunk.gate();
  chunk.current.open();
  caretIn(ed, docs[0].blocks[0].id, true);
  paste(ed);
  await settle();
  expect(docs).toHaveLength(3);
  expect(types(docs[2])).toContain('bullet_item');
});

it('with history="external", a host rebuilding `value` between the steps skips the conversion', async () => {
  const { Harness, wrap, rebuild } = await fresh();
  const docs: RichDoc[] = [];
  render(
    wrap(
      <Harness
        id="a"
        docs={docs}
        history="external"
        onUndo={() => {}}
        onRedo={() => {}}
        canUndo={false}
        canRedo={false}
      />,
    ),
  );
  const ed = screen.getByLabelText('a');
  caretIn(ed, 'a');
  paste(ed);
  expect(docs).toHaveLength(1);
  rebuild(); // same content, new identity (e.g. re-derived from a CRDT)
  chunk.current.open();
  await settle();
  expect(docs).toHaveLength(1);
});

it('skips the conversion when the doc or caret moved, or the editor unmounted, before the chunk loaded', async () => {
  const { Harness, wrap } = await fresh();
  const moved: RichDoc[] = [];
  const gone: RichDoc[] = [];
  const clicked: RichDoc[] = [];
  const { rerender } = render(
    wrap(
      <>
        <Harness id="m" docs={moved} />
        <Harness id="g" docs={gone} />
        <Harness id="c" docs={clicked} />
      </>,
    ),
  );
  const [m, g, c] = ['m', 'g', 'c'].map((id) => screen.getByLabelText(id));
  caretIn(c, 'c');
  paste(c);
  // `c`'s caret moves (offset 0 of the pasted text) with the doc unchanged.
  caretIn(c, 'c');
  caretIn(m, 'm');
  paste(m);
  caretIn(g, 'g');
  paste(g);
  expect([moved, gone, clicked].map((d) => d.length)).toEqual([1, 1, 1]);
  // Typing moves `m`'s doc on; `g` unmounts.
  const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'inputType', { value: 'insertText' });
  Object.defineProperty(evt, 'data', { value: '!' });
  caretIn(m, 'm');
  act(() => {
    m.dispatchEvent(evt);
  });
  expect(moved).toHaveLength(2);
  rerender(
    wrap(
      <>
        <Harness id="m" docs={moved} />
        <Harness id="c" docs={clicked} />
      </>,
    ),
  );
  chunk.current.open();
  await settle();
  expect(moved).toHaveLength(2);
  expect(types(moved[1])).toEqual(['paragraph']);
  expect(gone).toHaveLength(1);
  expect(clicked).toHaveLength(1);
});

it('Shift+⌘/Ctrl+V before a file paste leaves the next plain paste free to convert', async () => {
  const { Harness, wrap } = await fresh();
  chunk.current.open();
  const docs: RichDoc[] = [];
  render(
    wrap(
      <Harness
        id="a"
        docs={docs}
        upload={{ onUpload: async () => ({ url: 'https://cdn.test/f' }) }}
      />,
    ),
  );
  await settle();
  const ed = screen.getByLabelText('a');
  caretIn(ed, 'a');
  fireEvent.keyDown(ed, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true });
  // The Shift+⌘V paste carries a file (the upload path takes it).
  act(() => {
    fireEvent.paste(ed, {
      clipboardData: { getData: () => '', files: [new File(['x'], 'f.txt')] },
    });
  });
  const before = docs.length;
  caretIn(ed, docs.at(-1)?.blocks[0].id ?? 'a');
  paste(ed); // no keydown in between: a context-menu paste
  await settle();
  expect(docs.slice(before).some((d) => types(d).includes('heading'))).toBe(true);
});
