// RichTextEditor.pasteMarkdownAsync.test.tsx — `pasteMarkdown`'s lazily loaded converter
// (DS-110): a doc that moved on, or an unmount, before the chunk arrives keeps the
// literal text. Own file: the gated mock must be the module's first (and only) load.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { RichTextEditor } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { createBlock, type RichDoc } from '../RichText/engine/model';

const gate = vi.hoisted(() => {
  let open: () => void = () => {};
  const ready = new Promise<void>((r) => (open = r));
  return { ready, open: () => open() };
});
vi.mock('./pasteMarkdown', async (orig) => {
  await gate.ready;
  return orig();
});

const MD = '## Plan\n\n- one\n- two';

function Harness({ id, docs }: { id: string; docs: RichDoc[] }) {
  const [doc, set] = useState<RichDoc>({ blocks: [createBlock('paragraph', '', { id })] });
  return (
    <RichTextEditor
      value={doc}
      onChange={(d) => {
        docs.push(d);
        set(d);
      }}
      pasteMarkdown="auto"
      aria-label={id}
    />
  );
}

function caretIn(editor: HTMLElement, id: string) {
  editor.focus();
  const el = editor.querySelector<HTMLElement>(`[data-block-id="${id}"]`)!;
  const r = document.createRange();
  r.setStart(document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el, 0);
  act(() => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

function pasteInto(editor: HTMLElement, id: string) {
  caretIn(editor, id);
  act(() => {
    fireEvent.paste(editor, {
      clipboardData: { getData: (t: string) => (t === 'text/plain' ? MD : ''), files: [] },
    });
  });
}

it('skips the conversion when the doc or caret moved, or the editor unmounted, before the chunk loaded', async () => {
  const moved: RichDoc[] = [];
  const gone: RichDoc[] = [];
  const clicked: RichDoc[] = [];
  const { rerender } = render(
    <I18nProvider locale="en">
      <Harness id="m" docs={moved} />
      <Harness id="g" docs={gone} />
      <Harness id="c" docs={clicked} />
    </I18nProvider>,
  );
  const [m, g, c] = ['m', 'g', 'c'].map((id) => screen.getByLabelText(id));
  pasteInto(c, 'c');
  // `c`'s caret moves (offset 0 of the pasted text) with the doc unchanged.
  caretIn(c, 'c');
  pasteInto(m, 'm');
  pasteInto(g, 'g');
  // Both literal steps landed synchronously.
  expect(moved).toHaveLength(1);
  expect(gone).toHaveLength(1);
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
    <I18nProvider locale="en">
      <Harness id="m" docs={moved} />
      <Harness id="c" docs={clicked} />
    </I18nProvider>,
  );
  gate.open();
  await act(() => import('./pasteMarkdown').then(() => new Promise((r) => setTimeout(r))));
  expect(moved).toHaveLength(2);
  expect(moved[1].blocks.map((b) => b.type)).toEqual(['paragraph']);
  expect(gone).toHaveLength(1);
  expect(clicked).toHaveLength(1);
});
