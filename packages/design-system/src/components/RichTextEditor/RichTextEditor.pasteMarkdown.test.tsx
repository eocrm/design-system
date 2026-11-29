// RichTextEditor.pasteMarkdown.test.tsx — `pasteMarkdown` (DS-110): the paste wiring
// (modes, two undo steps, exceptions, gating). The heuristic is owned by
// looksLikeMarkdown.test.ts.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { RichTextEditor, type RichTextEditorProps } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { createBlock, type Block, type RichDoc } from '../RichText/engine/model';
import { createTable } from '../RichText/engine/table';
import type { LinkPreviewData } from '../RichText/engine/linkCard';

const MD = '## Plan\n\n- **one**\n- two';
const p = (id: string, text = '', extra: Partial<Block> = {}): Block =>
  createBlock('paragraph', text, { id, ...extra });

function setup(initial: RichDoc, props: Partial<RichTextEditorProps> = {}) {
  const docs: RichDoc[] = [];
  const edits: string[] = [];
  function Harness() {
    const [doc, set] = useState(initial);
    return (
      <RichTextEditor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          set(d);
        }}
        onEdit={({ kind }) => edits.push(kind)}
        pasteMarkdown="auto"
        {...props}
      />
    );
  }
  render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  return { editor: screen.getByRole('textbox'), docs, edits, last: () => docs.at(-1)! };
}

function caretIn(editor: HTMLElement, id: string, offset = 0) {
  editor.focus();
  const el = editor.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`)!;
  const r = document.createRange();
  r.setStart(document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el, offset);
  act(() => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
}
function paste(editor: HTMLElement, plain: string, html = '') {
  let prevented = false;
  act(() => {
    prevented = !fireEvent.paste(editor, {
      clipboardData: {
        getData: (t: string) => (t === 'text/plain' ? plain : t === 'text/html' ? html : ''),
        files: [],
      },
    });
  });
  return prevented;
}
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });
const types = (d: RichDoc) => d.blocks.map((b) => b.type);
const text = (d: RichDoc) => d.blocks.map((b) => b.inlines.map((r) => r.text).join(''));

describe('RichTextEditor pasteMarkdown', () => {
  it("'auto' converts Markdown: literal text, then the conversion as its own 'other' step", () => {
    const { editor, docs, edits, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    expect(paste(editor, MD)).toBe(true);
    expect(edits).toEqual(['other', 'other']);
    expect(docs).toHaveLength(2);
    expect(text(docs[0]).join('\n')).toContain('## Plan');
    expect(types(last())).toEqual(['heading', 'bullet_item', 'bullet_item']);
    expect(last().blocks[1].inlines[0]).toMatchObject({ text: 'one', marks: [{ type: 'bold' }] });
    // One ⌘Z: the literal source; a second: gone.
    undo(editor);
    expect(last()).toEqual(docs[0]);
    expect(text(last()).join('\n')).toContain('- **one**');
    undo(editor);
    expect(text(last())).toEqual(['']);
  });

  it("'auto' leaves non-Markdown text to the native path", () => {
    const { editor, docs } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    expect(paste(editor, 'This is **really** nice.\nThanks')).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('true converts any plain-text Markdown, even one line', () => {
    const { editor, last } = setup({ blocks: [p('a')] }, { pasteMarkdown: true });
    caretIn(editor, 'a');
    expect(paste(editor, '# Title')).toBe(true);
    expect(types(last())).toEqual(['heading']);
  });

  it('true leaves plain prose (nothing to convert) to the native path', () => {
    const { editor, docs } = setup({ blocks: [p('a')] }, { pasteMarkdown: true });
    caretIn(editor, 'a');
    expect(paste(editor, 'just words')).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('off (the default) pastes literally', () => {
    const { editor, docs } = setup({ blocks: [p('a')] }, { pasteMarkdown: undefined });
    caretIn(editor, 'a');
    expect(paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('HTML on the clipboard takes the rich-paste path unchanged', () => {
    const { editor, edits, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    paste(editor, MD, '<p>from <b>html</b></p>');
    expect(edits).toEqual(['other']);
    expect(text(last())).toEqual(['from html']);
  });

  it('never converts inside a code block', () => {
    const { editor, docs } = setup({ blocks: [createBlock('code_block', '', { id: 'c' })] });
    caretIn(editor, 'c');
    expect(paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('Shift+⌘/Ctrl+V stays literal; a later plain ⌘V converts again', () => {
    const { editor, docs } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    fireEvent.keyDown(editor, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true });
    expect(paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
    fireEvent.keyDown(editor, { key: 'v', code: 'KeyV', ctrlKey: true });
    expect(paste(editor, MD)).toBe(true);
  });

  it('a lone URL still opens the Link / Card / Embed chooser', () => {
    const linkPreview = { resolve: () => new Promise<LinkPreviewData | null>(() => {}) };
    const { editor } = setup({ blocks: [p('a')] }, { pasteMarkdown: true, linkPreview });
    caretIn(editor, 'a');
    paste(editor, 'https://example.com/post');
    expect(screen.getByRole('toolbar', { name: 'Paste as' })).toBeInTheDocument();
  });

  it('tables and callouts degrade to text when `blocks` is off', () => {
    const { editor, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    paste(editor, '| a | b |\n|---|---|\n| 1 | 2 |');
    expect(types(last())).not.toContain('table');
    expect(text(last()).join(' ')).toContain('1');
  });

  it('a paste inside a table cell lands no nested table', () => {
    const t = createTable({ blocks: [p('a')] }, { blockId: 'a', offset: 0 }, 2, 2, false).doc;
    const cell = t.blocks.find((b) => b.cell && b.type === 'paragraph')!;
    const { editor, last } = setup(t, { blocks: { table: true } });
    caretIn(editor, cell.id);
    paste(editor, '- x\n- y\n\n| a | b |\n|---|---|\n| 1 | 2 |');
    expect(types(last()).filter((x) => x === 'table')).toHaveLength(1);
    expect(types(last())).toContain('bullet_item');
  });
});
