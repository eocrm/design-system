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

function setup(initial: RichDoc, props: Partial<RichTextEditorProps> = {}, refuse = false) {
  const docs: RichDoc[] = [];
  const edits: string[] = [];
  function Harness() {
    const [doc, set] = useState(initial);
    return (
      <RichTextEditor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          if (!refuse) set(d);
        }}
        onEdit={({ kind }) => edits.push(kind)}
        pasteMarkdown="auto"
        {...props}
      />
    );
  }
  const { unmount } = render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  return { editor: screen.getByRole('textbox'), docs, edits, last: () => docs.at(-1)!, unmount };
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
// The converter chunk's import, then a macrotask: the editor's own `.then` has run.
const flush = () =>
  act(() => import('./pasteMarkdown').then(() => new Promise((r) => setTimeout(r))));
async function paste(editor: HTMLElement, plain: string, html = '') {
  let prevented = false;
  act(() => {
    prevented = !fireEvent.paste(editor, {
      clipboardData: {
        getData: (t: string) => (t === 'text/plain' ? plain : t === 'text/html' ? html : ''),
        files: [],
      },
    });
  });
  await flush();
  return prevented;
}
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });
const types = (d: RichDoc) => d.blocks.map((b) => b.type);
const text = (d: RichDoc) => d.blocks.map((b) => b.inlines.map((r) => r.text).join(''));

describe('RichTextEditor pasteMarkdown', async () => {
  it("'auto' converts Markdown: literal text, then the conversion as its own 'other' step", async () => {
    const { editor, docs, edits, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    expect(await paste(editor, MD)).toBe(true);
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

  it('the literal step autolinks URLs, as a plain paste does', async () => {
    const { editor, docs } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    await paste(editor, '- see https://example.com/a\n- two');
    expect(docs).toHaveLength(2);
    const link = (d: RichDoc) =>
      d.blocks.some((b) => b.inlines.some((r) => r.marks.some((m) => m.type === 'link')));
    expect(link(docs[0])).toBe(true);
    expect(text(docs[0]).join('\n')).toContain('- see https://example.com/a');
  });

  it("'auto' leaves non-Markdown text to the native path", async () => {
    const { editor, docs } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    expect(await paste(editor, 'This is **really** nice.\nThanks')).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('true converts any plain-text Markdown, even one line', async () => {
    const { editor, last } = setup({ blocks: [p('a')] }, { pasteMarkdown: true });
    caretIn(editor, 'a');
    expect(await paste(editor, '# Title')).toBe(true);
    expect(types(last())).toEqual(['heading']);
  });

  it('true: plain prose keeps its line breaks on the native path (one step)', async () => {
    const { editor, docs } = setup({ blocks: [p('a')] }, { pasteMarkdown: true });
    caretIn(editor, 'a');
    expect(await paste(editor, 'Hi Bob,\nThanks for the notes.\n\nRegards,\nAlice')).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('true: prose with a URL takes the one-step autolink paste', async () => {
    const { editor, edits, last } = setup({ blocks: [p('a')] }, { pasteMarkdown: true });
    caretIn(editor, 'a');
    expect(await paste(editor, 'See https://example.com/a\nthanks')).toBe(true);
    expect(edits).toEqual(['other']);
    expect(last().blocks[0].inlines.some((r) => r.marks.some((m) => m.type === 'link'))).toBe(true);
    undo(editor);
    expect(text(last())).toEqual(['']);
  });

  it('autolinks bare URLs in converted Markdown, unless autolink is off', async () => {
    const md = '- see https://example.com/a\n- two';
    const on = setup({ blocks: [p('a')] });
    caretIn(on.editor, 'a');
    await paste(on.editor, md);
    expect(on.last().blocks[0].inlines[1]).toMatchObject({
      text: 'https://example.com/a',
      marks: [{ type: 'link', href: 'https://example.com/a' }],
    });
    on.unmount();
    const off = setup({ blocks: [p('a')] }, { autolink: false });
    caretIn(off.editor, 'a');
    await paste(off.editor, md);
    expect(off.last().blocks[0].inlines).toEqual([
      { text: 'see https://example.com/a', marks: [] },
    ]);
  });

  it('HTML pasted into an empty paragraph keeps its first block type', async () => {
    const { editor, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    await paste(editor, 'Title', '<h1>Title</h1><p>body</p>');
    expect(types(last())).toEqual(['heading', 'paragraph']);
    expect(last().blocks[0].id).toBe('a');
  });

  it('off (the default) pastes literally', async () => {
    const { editor, docs } = setup({ blocks: [p('a')] }, { pasteMarkdown: undefined });
    caretIn(editor, 'a');
    expect(await paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('HTML on the clipboard takes the rich-paste path unchanged', async () => {
    const { editor, edits, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    await paste(editor, MD, '<p>from <b>html</b></p>');
    expect(edits).toEqual(['other']);
    expect(text(last())).toEqual(['from html']);
  });

  it('never converts inside a code block', async () => {
    const { editor, docs } = setup({ blocks: [createBlock('code_block', '', { id: 'c' })] });
    caretIn(editor, 'c');
    expect(await paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
  });

  it('Shift+⌘/Ctrl+V stays literal; a later plain ⌘V converts again', async () => {
    const { editor, docs } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    fireEvent.keyDown(editor, { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true });
    expect(await paste(editor, MD)).toBe(false);
    expect(docs).toHaveLength(0);
    fireEvent.keyDown(editor, { key: 'v', code: 'KeyV', ctrlKey: true });
    expect(await paste(editor, MD)).toBe(true);
  });

  it('a lone URL still opens the Link / Card / Embed chooser', async () => {
    const linkPreview = { resolve: () => new Promise<LinkPreviewData | null>(() => {}) };
    const { editor } = setup({ blocks: [p('a')] }, { pasteMarkdown: true, linkPreview });
    caretIn(editor, 'a');
    await paste(editor, 'https://example.com/post');
    expect(screen.getByRole('toolbar', { name: 'Paste as' })).toBeInTheDocument();
  });

  it('tables and callouts degrade to text when `blocks` is off', async () => {
    const { editor, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    await paste(editor, '| a | b |\n|---|---|\n| 1 | 2 |');
    expect(types(last())).not.toContain('table');
    expect(text(last()).join(' ')).toContain('1');
  });

  it('a paste inside a table cell lands no nested table', async () => {
    const t = createTable({ blocks: [p('a')] }, { blockId: 'a', offset: 0 }, 2, 2, false).doc;
    const cell = t.blocks.find((b) => b.cell && b.type === 'paragraph')!;
    const { editor, last } = setup(t, { blocks: { table: true } });
    caretIn(editor, cell.id);
    await paste(editor, '- x\n- y\n\n| a | b |\n|---|---|\n| 1 | 2 |');
    expect(types(last()).filter((x) => x === 'table')).toHaveLength(1);
    expect(types(last())).toContain('bullet_item');
  });

  it('a parent refusing the literal step in an empty container gets no conversion', async () => {
    const callout: Block = { id: 'c', type: 'callout', inlines: [] };
    const { editor, docs } = setup(
      { blocks: [callout, p('x', 'after')] },
      { blocks: { callout: true } },
      true,
    );
    editor.focus();
    const r = document.createRange();
    r.setStart(editor.querySelector('aside > div > p:not([data-block-id])')!, 0);
    act(() => {
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(await paste(editor, MD)).toBe(true);
    expect(docs).toHaveLength(1); // the refused literal step only
  });

  it('a caret before the void in an all-void doc lands both steps before it', async () => {
    const { editor, docs, last } = setup({ blocks: [createBlock('divider', '', { id: 'd' })] });
    editor.focus();
    const fig = editor.querySelector('[data-block-id="d"]')!;
    const r = document.createRange();
    r.setStart(fig.parentNode!, Array.prototype.indexOf.call(fig.parentNode!.childNodes, fig));
    act(() => {
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(r);
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(await paste(editor, MD)).toBe(true);
    expect(docs).toHaveLength(2);
    expect(types(docs[0]).at(-1)).toBe('divider');
    expect(types(last())).toEqual(['heading', 'bullet_item', 'bullet_item', 'divider']);
  });
});
