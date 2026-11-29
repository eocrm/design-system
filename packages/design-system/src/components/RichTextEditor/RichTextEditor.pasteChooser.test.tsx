// RichTextEditor.pasteChooser.test.tsx — the Link · Card · Embed chooser after pasting a
// lone URL into an empty paragraph (DS-98/105): when it shows, focus and keys, dismissal,
// conversion + undo steps, containers / cells, and `pasteDefault`.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { RichTextEditor, type RichTextEditorProps } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import { Modal } from '../Modal';
import { createBlock, type Block, type RichDoc } from '../RichText/engine/model';
import { embedProviders } from '../RichText/engine/embedProviders';
import type { LinkPreviewData } from '../RichText/engine/linkCard';

// `youtu.be/abc` in the brief: the youtube provider only matches an 11-char video id.
const YT = 'https://youtu.be/dQw4w9WgXcQ';
const SITE = 'https://example.com/post';
const embeds = { providers: [embedProviders.youtube] };
const linkPreview = { resolve: () => new Promise<LinkPreviewData | null>(() => {}) };
const both = { embeds, linkPreview };

const p = (id: string, text = '', extra: Partial<Block> = {}): Block =>
  createBlock('paragraph', text, { id, ...extra });

function setup(initial: RichDoc, props: Partial<RichTextEditorProps> = {}) {
  const docs: RichDoc[] = [];
  let setDoc: (d: RichDoc) => void = () => {};
  function Harness() {
    const [doc, set] = useState(initial);
    setDoc = set;
    return (
      <RichTextEditor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          set(d);
        }}
        blocks={{ table: true, callout: true }}
        {...props}
      />
    );
  }
  render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  const editor = screen.getByRole('textbox');
  return { editor, docs, last: () => docs.at(-1)!, replace: (d: RichDoc) => act(() => setDoc(d)) };
}

function caretAt(node: Node, offset = 0) {
  const r = document.createRange();
  r.setStart(node, offset);
  act(() => {
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    document.dispatchEvent(new Event('selectionchange'));
  });
}
const blockEl = (editor: HTMLElement, id: string) =>
  editor.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`)!;
function caretIn(editor: HTMLElement, id: string, offset = 0) {
  editor.focus();
  const el = blockEl(editor, id);
  caretAt(document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() ?? el, offset);
}
function paste(editor: HTMLElement, plain: string, html = '') {
  act(() => {
    fireEvent.paste(editor, {
      clipboardData: {
        getData: (t: string) => (t === 'text/plain' ? plain : t === 'text/html' ? html : ''),
        files: [],
      },
    });
  });
}
const undo = (editor: HTMLElement) =>
  act(() => {
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
  });
function typeChar(editor: HTMLElement, data: string) {
  const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
  Object.defineProperty(evt, 'inputType', { value: 'insertText' });
  Object.defineProperty(evt, 'data', { value: data });
  act(() => {
    editor.dispatchEvent(evt);
  });
}
const chooser = () => screen.queryByRole('toolbar', { name: 'Paste as' });
const choices = () =>
  Array.from(chooser()?.querySelectorAll('button') ?? []).map((b) => b.textContent);
const linkOnly = (b: Block | undefined, href: string) =>
  b?.type === 'paragraph' &&
  b.inlines.length === 1 &&
  b.inlines[0].marks.some((m) => m.type === 'link' && m.href === href);

describe('RichTextEditor paste chooser', () => {
  it('a lone URL into an empty paragraph: a link (one step), then a chooser that keeps focus in the editor', () => {
    const { editor, last } = setup({ blocks: [p('a')] }, both);
    caretIn(editor, 'a');
    paste(editor, `  ${YT}\n`);
    expect(linkOnly(last().blocks[0], YT)).toBe(true);
    expect(choices()).toEqual(['Link', 'Card', 'Embed']);
    expect(document.activeElement).toBe(editor);
  });

  it('offers only what applies, and no chooser when only "Link" would be left', () => {
    const { editor } = setup({ blocks: [p('a'), p('b')] }, both);
    caretIn(editor, 'a');
    paste(editor, SITE); // no provider matches
    expect(choices()).toEqual(['Link', 'Card']);
    cleanupAndRender(() => setup({ blocks: [p('a')] }, { embeds }), YT, ['Link', 'Embed']);
    cleanupAndRender(() => setup({ blocks: [p('a')] }, { embeds }), SITE, null);
    cleanupAndRender(() => setup({ blocks: [p('a')] }), YT, null);
    cleanupAndRender(
      () =>
        setup(
          { blocks: [p('a')] },
          { linkPreview: { ...linkPreview, pasteDefault: 'link' }, embeds },
        ),
      YT,
      ['Link', 'Embed'],
    );
  });

  it('is not shown for two URLs, a non-empty paragraph, or mailto:', () => {
    const { editor, last } = setup({ blocks: [p('a'), p('b', 'hi')] }, both);
    caretIn(editor, 'a');
    paste(editor, `${YT} ${SITE}`);
    expect(chooser()).toBeNull();
    expect(last().blocks[0].inlines.some((r) => r.marks.length)).toBe(true); // still autolinked
    caretIn(editor, 'b', 2);
    paste(editor, YT);
    expect(chooser()).toBeNull();
    cleanupAndRender(() => setup({ blocks: [p('a')] }, both), 'mailto:x@example.com', null);
  });

  it('Alt+F10 focuses its first item; Escape closes it and returns focus to the paragraph', async () => {
    const user = userEvent.setup();
    const { editor } = setup({ blocks: [p('a')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    act(() => {
      fireEvent.keyDown(editor, { key: 'F10', altKey: true });
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Link' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Card' }));
    await user.keyboard('{Escape}');
    expect(chooser()).toBeNull();
    expect(document.activeElement).toBe(editor);
    const sel = document.getSelection()!;
    expect(blockEl(editor, 'a').contains(sel.anchorNode)).toBe(true);
    expect(sel.anchorOffset).toBe(YT.length);
  });

  it("Escape with focus in the editor closes it without moving the caret; the next Escape is the editor's", () => {
    const { editor } = setup({ blocks: [p('a')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    const sel = document.getSelection()!;
    const at = [sel.anchorNode, sel.anchorOffset];
    let prevented = false;
    act(() => {
      prevented = !fireEvent.keyDown(editor, { key: 'Escape' });
    });
    expect(prevented).toBe(true);
    expect(chooser()).toBeNull();
    expect([sel.anchorNode, sel.anchorOffset]).toEqual(at);
    act(() => {
      prevented = !fireEvent.keyDown(editor, { key: 'Escape' });
    });
    expect(prevented).toBe(false); // as before: arms Tab-out, nothing else
  });

  it('inside a Modal, the first Escape closes the chooser and the second the Modal', async () => {
    const user = userEvent.setup();
    function Host() {
      const [open, setOpen] = useState(true);
      const [doc, setDoc] = useState<RichDoc>({ blocks: [p('a')] });
      return (
        <I18nProvider locale="en">
          <Modal open={open} onOpenChange={setOpen} aria-label="Host">
            <RichTextEditor value={doc} onChange={setDoc} {...both} />
          </Modal>
        </I18nProvider>
      );
    }
    render(<Host />);
    await act(async () => {}); // the Modal's initial focus lands first
    const editor = screen.getByRole('textbox');
    caretIn(editor, 'a');
    paste(editor, YT);
    expect(chooser()).not.toBeNull();
    expect(document.activeElement).toBe(editor);
    await user.keyboard('{Escape}');
    expect(chooser()).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('announces the Alt+F10 hint once it opens, with aria-keyshortcuts on the editable', async () => {
    const { editor } = setup({ blocks: [p('a')] }, { embeds }); // the region exists with embeds alone
    const region = () => document.querySelector('[data-link-preview-status]');
    expect(region()).not.toBeNull();
    expect(region()!.textContent).toBe('');
    expect(editor.getAttribute('aria-keyshortcuts')).toBeNull();
    caretIn(editor, 'a');
    paste(editor, YT);
    await waitFor(() =>
      expect(region()!.textContent).toBe('Paste options available. Press Alt+F10.'),
    );
    expect(editor.getAttribute('aria-keyshortcuts')).toBe('Alt+F10');
    typeChar(editor, 'z');
    await waitFor(() => expect(region()!.textContent).toBe(''));
    expect(editor.getAttribute('aria-keyshortcuts')).toBeNull();
  });

  it('a marks-only change to that paragraph closes it', () => {
    const { editor, last, replace } = setup({ blocks: [p('a')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    const b = last().blocks[0];
    const bold = {
      ...b,
      inlines: b.inlines.map((r) => ({ ...r, marks: [...r.marks, { type: 'bold' as const }] })),
    };
    replace({ blocks: [bold] });
    expect(chooser()).toBeNull();
  });

  it('Alt+F10 after a paste into a table cell goes to the chooser, not the table toolbar', () => {
    const table: Block = { ...createBlock('table', '', { id: 'T' }), rowIds: ['r'], colIds: ['c'] };
    const { editor } = setup({ blocks: [table] }, both);
    editor.focus();
    caretAt(editor.querySelector('[data-cell="r:c"] p:not([data-block-id])')!, 0);
    paste(editor, YT);
    expect(screen.queryByRole('toolbar', { name: 'Table' })).not.toBeNull();
    act(() => {
      fireEvent.keyDown(editor, { key: 'F10', altKey: true });
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Link' }));
  });

  it('Card inside a table cell and inside a callout keeps parent / cell', async () => {
    const user = userEvent.setup();
    const resolve = async () => ({ title: 'Post' });
    const table: Block = { ...createBlock('table', '', { id: 'T' }), rowIds: ['r'], colIds: ['c'] };
    const { editor, last } = setup({ blocks: [table] }, { linkPreview: { resolve } });
    editor.focus();
    caretAt(editor.querySelector('[data-cell="r:c"] p:not([data-block-id])')!, 0);
    paste(editor, SITE);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    await waitFor(() =>
      expect(last().blocks.find((b) => b.type === 'linkCard')).toMatchObject({
        parent: 'T',
        cell: 'r:c',
      }),
    );
    const callout = createBlock('callout', '', { id: 'C' });
    const lastDoc = cleanupAndRender(
      () => setup({ blocks: [callout, p('k', '', { parent: 'C' })] }, { linkPreview: { resolve } }),
      SITE,
      ['Link', 'Card'],
      'k',
    );
    await user.click(screen.getByRole('button', { name: 'Card' }));
    await waitFor(() =>
      expect(lastDoc().blocks.find((b) => b.type === 'linkCard')).toMatchObject({
        id: 'k',
        parent: 'C',
      }),
    );
  });

  it('embeds.pasteDefault "link": no chooser and no conversion', () => {
    const { editor, last } = setup(
      { blocks: [p('a')] },
      { embeds: { ...embeds, pasteDefault: 'link' } },
    );
    caretIn(editor, 'a');
    paste(editor, YT);
    expect(chooser()).toBeNull();
    expect(linkOnly(last().blocks[0], YT)).toBe(true);
  });

  it('readOnly: a URL paste does nothing', () => {
    const { editor, docs } = setup({ blocks: [p('a')] }, { ...both, readOnly: true });
    caretIn(editor, 'a');
    paste(editor, YT);
    expect(docs).toEqual([]);
    expect(chooser()).toBeNull();
  });

  describe('HTML that is just the URL takes the chooser path', () => {
    it.each([
      ['<span>u</span>', YT],
      ['<a href=u>u</a>', YT],
      ['<a href=u>Title</a>', 'Title'],
      ['<div><span>u</span></div>', YT],
    ])('%s', (shape, text) => {
      const { editor, last } = setup({ blocks: [p('a')] }, both);
      caretIn(editor, 'a');
      paste(
        editor,
        `${YT}\n`,
        shape.replace(/u(?=[<\s>])/g, YT).replace('href=' + YT, `href="${YT}"`),
      );
      const b = last().blocks[0];
      expect(linkOnly(b, YT)).toBe(true);
      expect(b.inlines[0].text).toBe(text);
      expect(choices()).toEqual(['Link', 'Card', 'Embed']);
    });

    it('HTML with two paragraphs stays an HTML paste', () => {
      const { editor, last } = setup({ blocks: [p('a')] }, both);
      caretIn(editor, 'a');
      paste(editor, YT, `<p><a href="${YT}">${YT}</a></p><p>more</p>`);
      expect(chooser()).toBeNull();
      expect(last().blocks.map((b) => b.inlines.map((r) => r.text).join(''))).toEqual([YT, 'more']);
    });
  });

  it('choosing Embed is its own undo step: undo → link, undo → empty', async () => {
    const user = userEvent.setup();
    const { editor, last } = setup({ blocks: [p('a')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    await user.click(screen.getByRole('button', { name: 'Embed' }));
    expect(last().blocks[0]).toMatchObject({ id: 'a', type: 'embed', href: YT });
    expect(chooser()).toBeNull();
    undo(editor);
    expect(linkOnly(last().blocks[0], YT)).toBe(true);
    undo(editor);
    expect(
      last()
        .blocks[0].inlines.map((r) => r.text)
        .join(''),
    ).toBe('');
  });

  it('choosing Card starts resolving that paragraph; "Link" just closes', async () => {
    const user = userEvent.setup();
    const resolve = vi.fn(() => new Promise<LinkPreviewData | null>(() => {}));
    const { editor, docs } = setup({ blocks: [p('a')] }, { linkPreview: { resolve } });
    caretIn(editor, 'a');
    paste(editor, SITE);
    const n = docs.length;
    await user.click(screen.getByRole('button', { name: 'Link' }));
    expect(chooser()).toBeNull();
    expect(docs.length).toBe(n);
    // Re-open by pasting into a fresh empty paragraph.
    cleanupAndRender(() => setup({ blocks: [p('a')] }, { linkPreview: { resolve } }), SITE, [
      'Link',
      'Card',
    ]);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    expect(resolve).toHaveBeenCalledWith(SITE, expect.any(AbortSignal));
    expect(chooser()).toBeNull();
  });

  it('typing, moving the caret to another block, or a remote edit to that paragraph closes it', () => {
    const { editor, last, replace } = setup({ blocks: [p('a'), p('b', 'x')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    typeChar(editor, 'z');
    expect(chooser()).toBeNull();

    replace({ blocks: [p('a'), p('b', 'x')] });
    caretIn(editor, 'a');
    paste(editor, YT);
    caretIn(editor, 'b', 1);
    expect(chooser()).toBeNull();

    replace({ blocks: [p('a'), p('b', 'x')] });
    caretIn(editor, 'a');
    paste(editor, YT);
    const doc = last();
    replace({ blocks: [doc.blocks[0], p('b', 'remote')] }); // elsewhere: stays
    expect(chooser()).not.toBeNull();
    replace({ blocks: [p('a', 'remote'), p('b', 'remote')] }); // that paragraph: closes
    expect(chooser()).toBeNull();
  });

  it('works inside a table cell and a callout; the result keeps parent / cell', async () => {
    const user = userEvent.setup();
    const table: Block = { ...createBlock('table', '', { id: 'T' }), rowIds: ['r'], colIds: ['c'] };
    const { editor, last } = setup({ blocks: [table] }, both);
    editor.focus();
    caretAt(editor.querySelector('[data-cell="r:c"] p:not([data-block-id])')!, 0);
    paste(editor, YT);
    await user.click(screen.getByRole('button', { name: 'Embed' }));
    expect(last().blocks.find((b) => b.type === 'embed')).toMatchObject({
      parent: 'T',
      cell: 'r:c',
    });

    const callout = createBlock('callout', '', { id: 'C' });
    const lastDoc = cleanupAndRender(
      () => setup({ blocks: [callout, p('k', '', { parent: 'C' })] }, both),
      YT,
      ['Link', 'Card', 'Embed'],
      'k',
    );
    await user.click(screen.getByRole('button', { name: 'Embed' }));
    expect(lastDoc().blocks.find((b) => b.type === 'embed')).toMatchObject({
      id: 'k',
      parent: 'C',
    });
  });

  it('pasteDefault "embed" converts at once with no chooser (two undo steps)', () => {
    const { editor, last } = setup(
      { blocks: [p('a')] },
      {
        embeds: { ...embeds, pasteDefault: 'embed' },
        linkPreview: { ...linkPreview, pasteDefault: 'card' }, // both convert: embed wins
      },
    );
    caretIn(editor, 'a');
    paste(editor, YT);
    expect(chooser()).toBeNull();
    expect(last().blocks[0]).toMatchObject({ type: 'embed', href: YT });
    undo(editor);
    expect(linkOnly(last().blocks[0], YT)).toBe(true);
    undo(editor);
    expect(
      last()
        .blocks[0].inlines.map((r) => r.text)
        .join(''),
    ).toBe('');
  });

  it('linkPreview.pasteDefault "card" starts resolution at once with no chooser', () => {
    const resolve = vi.fn(() => new Promise<LinkPreviewData | null>(() => {}));
    const { editor } = setup(
      { blocks: [p('a')] },
      {
        embeds: { ...embeds, pasteDefault: 'embed' }, // no provider for SITE: card applies
        linkPreview: { resolve, pasteDefault: 'card' },
      },
    );
    caretIn(editor, 'a');
    paste(editor, SITE);
    expect(chooser()).toBeNull();
    expect(resolve).toHaveBeenCalledWith(SITE, expect.any(AbortSignal));
  });

  it('HTML of a card / embed pasted with the features off lands as a link paragraph', () => {
    const { editor, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    paste(
      editor,
      YT,
      `<figure data-embed data-provider="youtube"><a href="${YT}">${YT}</a></figure>`,
    );
    expect(linkOnly(last().blocks[0], YT)).toBe(true);
    expect(chooser()).toBeNull();
  });
});

// Unmount, render a fresh editor, paste `url` into block `id`, and check the offered
// choices (`null` = no chooser). Returns the fresh editor's `last`.
function cleanupAndRender(
  mount: () => ReturnType<typeof setup>,
  url: string,
  expected: string[] | null,
  id = 'a',
) {
  cleanup();
  const { editor, last } = mount();
  caretIn(editor, id);
  paste(editor, url);
  if (expected) expect(choices()).toEqual(expected);
  else expect(chooser()).toBeNull();
  return last;
}

describe('RichTextEditor wave-4 final fixes', () => {
  const region = () => document.querySelector('[data-link-preview-status]')!.textContent;
  // The LiveRegion writes its text 50ms after a change.
  const settled = () => act(() => new Promise((r) => setTimeout(r, 80)));
  const card = (id: string): Block => ({
    ...createBlock('paragraph', '', { id }),
    type: 'linkCard',
    href: SITE,
    title: 'Post',
  });

  it('a failure announces once: a later paste + dismissal leaves the region empty', async () => {
    const user = userEvent.setup();
    const resolve = async () => null;
    const { editor } = setup({ blocks: [p('a'), p('b')] }, { linkPreview: { resolve } });
    caretIn(editor, 'a');
    paste(editor, SITE);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    await waitFor(() => expect(region()).toBe("Couldn't load a preview"));
    caretIn(editor, 'b');
    paste(editor, SITE);
    expect(chooser()).not.toBeNull();
    await settled();
    act(() => {
      fireEvent.keyDown(editor, { key: 'Escape' });
    });
    expect(chooser()).toBeNull();
    await settled();
    expect(region()).toBe('');
  });

  it('A fails while B is pending, then B succeeds: the region ends empty', async () => {
    const user = userEvent.setup();
    const settle: Record<string, (d: LinkPreviewData | null) => void> = {};
    const resolve = (url: string) =>
      new Promise<LinkPreviewData | null>((ok) => (settle[url] = ok));
    const A = 'https://example.com/a';
    const B = 'https://example.com/b';
    const { editor } = setup({ blocks: [p('a'), p('b')] }, { linkPreview: { resolve } });
    caretIn(editor, 'a');
    paste(editor, A);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    caretIn(editor, 'b');
    paste(editor, B);
    await user.click(screen.getByRole('button', { name: 'Card' }));
    await act(async () => settle[A](null));
    await settled();
    expect(region()).toBe('Loading preview…');
    await act(async () => settle[B]({ title: 'B' }));
    await settled();
    expect(region()).toBe('');
  });

  it.each(['Embed', 'Card'])(
    'after %s from the only paragraph, the caret is in a new paragraph after it (same undo step)',
    async (choice) => {
      const user = userEvent.setup();
      const resolve = async () => ({ title: 'Post' });
      const { editor, last } = setup({ blocks: [p('a')] }, { embeds, linkPreview: { resolve } });
      caretIn(editor, 'a');
      paste(editor, YT);
      await user.click(screen.getByRole('button', { name: choice }));
      await waitFor(() => expect(last().blocks[0].type).not.toBe('paragraph'));
      expect(last().blocks).toHaveLength(2);
      expect(last().blocks[1]).toMatchObject({ type: 'paragraph' });
      // The selection is in that paragraph (the card path commits after an async resolve).
      const sel = document.getSelection()!;
      expect(blockEl(editor, last().blocks[1].id).contains(sel.anchorNode)).toBe(true);
      typeChar(editor, 'x');
      expect(
        last()
          .blocks[1].inlines.map((r) => r.text)
          .join(''),
      ).toBe('x');
      undo(editor); // the typing
      undo(editor); // the conversion and its new paragraph, together
      expect(last().blocks).toHaveLength(1);
      expect(linkOnly(last().blocks[0], YT)).toBe(true);
    },
  );

  it('pasteDefault "embed" in a callout: the new paragraph after it keeps parent', async () => {
    const callout = createBlock('callout', '', { id: 'C' });
    const { editor, last } = setup(
      { blocks: [callout, p('k', '', { parent: 'C' })] },
      { embeds: { ...embeds, pasteDefault: 'embed' } },
    );
    caretIn(editor, 'k');
    paste(editor, YT);
    const blocks = last().blocks;
    expect(blocks.map((b) => b.type)).toEqual(['callout', 'embed', 'paragraph']);
    expect(blocks[2].parent).toBe('C');
    typeChar(editor, 'x');
    expect(
      last()
        .blocks[2].inlines.map((r) => r.text)
        .join(''),
    ).toBe('x');
  });

  it('a URL pasted with the caret on a lone card (where Chromium leaves it): a new link paragraph and the chooser', () => {
    const { editor, last } = setup({ blocks: [card('k')] }, both);
    editor.focus();
    caretAt(editor, 0); // the editable root before the figure, as after a conversion
    paste(editor, 'https://vimeo.com/76979871');
    const blocks = last().blocks;
    expect(blocks.map((b) => b.type)).toEqual(['linkCard', 'paragraph']);
    expect(linkOnly(blocks[1], 'https://vimeo.com/76979871')).toBe(true);
    expect(choices()).toEqual(['Link', 'Card']);
  });

  it('without linkPreview / embeds, an HTML bold-URL paste keeps its bold', () => {
    const { editor, last } = setup({ blocks: [p('a')] });
    caretIn(editor, 'a');
    paste(editor, SITE, `<b><a href="${SITE}">${SITE}</a></b>`);
    expect(last().blocks[0].inlines[0].marks.map((m) => m.type)).toContain('bold');
  });
});

describe('RichTextEditor pasted cards are never trusted', () => {
  // A web page's HTML can carry a whole forged card (site name, image) on any href.
  const forged = `<a data-link-card href="${SITE}" data-title="Pay" data-site-name="PayPal" data-image="https://evil.example/i.png">Pay</a>`;

  it('with linkPreview: lands as a link paragraph, then the resolver rebuilds the card', async () => {
    const resolve = vi.fn(async () => ({ title: 'Real', siteName: 'Example' }));
    const { editor, docs } = setup({ blocks: [p('a')] }, { linkPreview: { resolve } });
    caretIn(editor, 'a');
    paste(editor, SITE, forged);
    expect(linkOnly(docs[0].blocks[0], SITE)).toBe(true);
    expect(resolve).toHaveBeenCalledWith(SITE, expect.any(AbortSignal));
    await waitFor(() => expect(docs.at(-1)!.blocks[0].type).toBe('linkCard'));
    const card = docs.at(-1)!.blocks[0];
    expect(card).toMatchObject({ href: SITE, title: 'Real', siteName: 'Example' });
    expect(card.image).toBeUndefined();
    expect(chooser()).toBeNull();
  });

  it('a plain link pasted beside a forged card on the same href stays a link', async () => {
    const resolve = vi.fn(async () => ({ title: 'Real' }));
    const { editor, docs } = setup({ blocks: [p('a')] }, { linkPreview: { resolve } });
    caretIn(editor, 'a');
    paste(editor, 'plain Pay', `<p><a href="${SITE}">plain</a></p>${forged}`);
    await waitFor(() => expect(docs.at(-1)!.blocks.some((b) => b.type === 'linkCard')).toBe(true));
    expect(resolve).toHaveBeenCalledTimes(1);
    const [first, second] = docs.at(-1)!.blocks;
    expect(first.type).toBe('paragraph');
    expect(first.inlines.map((r) => r.text).join('')).toBe('plain');
    expect(second).toMatchObject({ type: 'linkCard', title: 'Real' });
  });

  it('follows the card through createBlockId renames', async () => {
    const resolve = vi.fn(async () => ({ title: 'Real' }));
    let n = 0;
    const { editor, docs } = setup(
      { blocks: [p('a', 'x')] },
      { linkPreview: { resolve }, createBlockId: () => `peer-${++n}` },
    );
    caretIn(editor, 'a', 1);
    paste(editor, 'x Pay', `<p>x</p>${forged}<p>y</p>`);
    await waitFor(() => expect(docs.at(-1)!.blocks.some((b) => b.type === 'linkCard')).toBe(true));
    expect(docs.at(-1)!.blocks.find((b) => b.type === 'linkCard')!.id).toMatch(/^peer-/);
  });

  it('without linkPreview: stays a link paragraph', () => {
    const { editor, last } = setup({ blocks: [p('a')] }, { embeds });
    caretIn(editor, 'a');
    paste(editor, 'Pay', forged);
    expect(linkOnly(last().blocks[0], SITE)).toBe(true);
  });
});

describe('RichTextEditor paste chooser unmounting with focus inside', () => {
  const focusChooser = (editor: HTMLElement) =>
    act(() => {
      fireEvent.keyDown(editor, { key: 'F10', altKey: true });
    });

  it('a replace() hands focus back to the paragraph, or the doc end when it is gone', () => {
    const { editor, replace } = setup({ blocks: [p('a'), p('b', 'xy')] }, both);
    caretIn(editor, 'a');
    paste(editor, YT);
    focusChooser(editor);
    expect(chooser()!.contains(document.activeElement)).toBe(true);
    replace({ blocks: [p('a', 'remote'), p('b', 'xy')] });
    expect(chooser()).toBeNull();
    expect(document.activeElement).toBe(editor);
    expect(blockEl(editor, 'a').contains(document.getSelection()!.anchorNode)).toBe(true);

    caretIn(editor, 'a', 0);
    replace({ blocks: [p('a'), p('b', 'xy')] });
    caretIn(editor, 'a');
    paste(editor, YT);
    focusChooser(editor);
    replace({ blocks: [p('b', 'xy')] });
    expect(document.activeElement).toBe(editor);
    const sel = document.getSelection()!;
    expect(blockEl(editor, 'b').contains(sel.anchorNode)).toBe(true);
    expect(sel.anchorOffset).toBe(2);
  });
});

describe('RichTextEditor paste chooser and readOnly', () => {
  it('readOnly turning on: the root takes focus (tabIndex -1), and the chooser stays closed after', () => {
    let setRo: (v: boolean) => void = () => {};
    function Harness() {
      const [doc, set] = useState<RichDoc>({ blocks: [p('a')] });
      const [ro, setR] = useState(false);
      setRo = setR;
      return <RichTextEditor value={doc} onChange={set} readOnly={ro} {...both} />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox');
    expect(editor).not.toHaveAttribute('tabindex');
    caretIn(editor, 'a');
    paste(editor, YT);
    act(() => {
      fireEvent.keyDown(editor, { key: 'F10', altKey: true });
    });
    expect(chooser()!.contains(document.activeElement)).toBe(true);
    act(() => setRo(true));
    expect(chooser()).toBeNull();
    expect(editor).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(editor);
    act(() => setRo(false));
    expect(chooser()).toBeNull();
  });
});
