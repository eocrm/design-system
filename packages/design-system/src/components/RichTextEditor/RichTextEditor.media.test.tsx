// RichTextEditor.media.test.tsx — link cards (DS-98) and embeds (DS-105) in the editor:
// block-menu conversions, local card resolution + live region, void caret/delete, resize.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { vi } from 'vitest';
import { RichTextEditor, type RichTextEditorProps } from './RichTextEditor';
import { I18nProvider } from '../../i18n';
import type { RichDoc } from '../RichText/engine/model';
import { embedProviders } from '../RichText/engine/embedProviders';
import type { LinkPreviewData } from '../RichText/engine/linkCard';

vi.mock('./selection', async () => {
  const actual = await vi.importActual<typeof import('./selection')>('./selection');
  return { ...actual, readSelection: vi.fn(actual.readSelection) };
});
import { readSelection } from './selection';
const mockReadSelection = vi.mocked(readSelection);
let realReadSelection: typeof readSelection;

const YT = 'https://youtu.be/dQw4w9WgXcQ';
const SITE = 'https://example.com/post';
const embeds = { providers: [embedProviders.youtube] };

const linkPara = (id: string, href: string, text = href) => ({
  id,
  type: 'paragraph' as const,
  inlines: [{ text, marks: [{ type: 'link' as const, href }] }],
});
const para = (id: string, text: string) => ({
  id,
  type: 'paragraph' as const,
  inlines: [{ text, marks: [] }],
});

/** A controllable `resolve`: each call's promise is settled by the test. */
function fakeResolve() {
  const calls: {
    url: string;
    signal: AbortSignal;
    settle: (d: LinkPreviewData | null) => void;
    fail: () => void;
  }[] = [];
  const resolve = vi.fn(
    (url: string, signal: AbortSignal) =>
      new Promise<LinkPreviewData | null>((ok, no) =>
        calls.push({ url, signal, settle: ok, fail: () => no(new Error('x')) }),
      ),
  );
  return { resolve, calls };
}

function setup(initial: RichDoc, props: Partial<RichTextEditorProps> = {}) {
  const docs: RichDoc[] = [];
  let setDoc: (d: RichDoc) => void = () => {};
  let setExtra: (p: Partial<RichTextEditorProps>) => void = () => {};
  function Harness() {
    const [doc, set] = useState(initial);
    const [extra, setE] = useState<Partial<RichTextEditorProps>>({});
    setDoc = set;
    setExtra = setE;
    return (
      <RichTextEditor
        value={doc}
        onChange={(d) => {
          docs.push(d);
          set(d);
        }}
        blockControls
        {...props}
        {...extra}
      />
    );
  }
  const utils = render(
    <I18nProvider locale="en">
      <Harness />
    </I18nProvider>,
  );
  const editor = screen.getByRole('textbox');
  return {
    ...utils,
    editor,
    docs,
    replace: (d: RichDoc) => act(() => setDoc(d)),
    reprops: (p: Partial<RichTextEditorProps>) => act(() => setExtra(p)),
  };
}

const block = (id: string) =>
  document.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`)!;
const status = () => document.querySelector('[data-link-preview-status]');

async function openMenu(user: ReturnType<typeof userEvent.setup>, id: string) {
  await user.hover(block(id));
  await user.click(screen.getByRole('button', { name: 'Block actions' }));
}

describe('RichTextEditor link cards', () => {
  beforeAll(async () => {
    realReadSelection = (await vi.importActual<typeof import('./selection')>('./selection'))
      .readSelection;
  });
  beforeEach(() => {
    mockReadSelection.mockImplementation(realReadSelection);
  });

  it('"Show as card" marks the paragraph loading, announces it, then commits ONE card; undo restores the link', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { editor, docs } = setup(
      { blocks: [linkPara('p', SITE, 'post')] },
      { linkPreview: { resolve } },
    );
    expect(status()).toHaveTextContent(''); // always mounted
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    expect(resolve).toHaveBeenCalledWith(SITE, expect.any(AbortSignal));
    expect(block('p')).toHaveAttribute('data-link-preview-loading');
    await waitFor(() => expect(status()).toHaveTextContent('Loading preview…'));
    expect(docs).toHaveLength(0); // nothing written while resolving
    await act(async () => calls[0].settle({ title: 'Post', siteName: 'Example' }));
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[0]).toMatchObject({
      id: 'p',
      type: 'linkCard',
      href: SITE,
      title: 'Post',
    });
    expect(block('p').tagName).toBe('FIGURE');
    expect(status()).toHaveTextContent('');
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(docs.at(-1)!.blocks[0]).toEqual(linkPara('p', SITE, 'post'));
  });

  it('a null result (or a rejection) writes nothing, keeps the link and announces the failure', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { docs } = setup({ blocks: [linkPara('p', SITE)] }, { linkPreview: { resolve } });
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await act(async () => calls[0].settle(null));
    expect(docs).toHaveLength(0);
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't load a preview"));
    expect(block('p')).not.toHaveAttribute('data-link-preview-loading');
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await act(async () => calls[1].fail());
    expect(docs).toHaveLength(0);
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't load a preview"));
  });

  it('deleting or editing the paragraph while pending aborts the request and drops the result', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { docs, replace } = setup(
      { blocks: [linkPara('p', SITE), linkPara('q', SITE)] },
      { linkPreview: { resolve } },
    );
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await openMenu(user, 'q');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    // p deleted, q's text edited (a remote edit counts the same).
    replace({ blocks: [para('q', 'typed over')] });
    expect(calls[0].signal.aborted).toBe(true);
    expect(calls[1].signal.aborted).toBe(true);
    await act(async () => {
      calls[0].settle({ title: 'A' });
      calls[1].settle({ title: 'B' });
    });
    expect(docs).toHaveLength(0);
  });

  it('text added after the link (same href, no longer link-only) drops the result', async () => {
    const user = userEvent.setup();
    let release!: (d: LinkPreviewData) => void;
    const resolve = vi.fn(() => new Promise<LinkPreviewData>((ok) => (release = ok)));
    const { docs, replace } = setup(
      { blocks: [linkPara('p', SITE)] },
      { linkPreview: { resolve } },
    );
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    replace({
      blocks: [
        {
          ...linkPara('p', SITE),
          inlines: [...linkPara('p', SITE).inlines, { text: ' more', marks: [] }],
        },
      ],
    });
    await act(async () => release({ title: 'T' }));
    expect(docs).toHaveLength(0);
  });

  it('unmounting while pending aborts', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { unmount } = setup({ blocks: [linkPara('p', SITE)] }, { linkPreview: { resolve } });
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    unmount();
    expect(calls[0].signal.aborted).toBe(true);
  });

  it('"Refresh preview" replaces the snapshot in one commit; a failure keeps the old one', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const card = { id: 'k', type: 'linkCard' as const, href: SITE, title: 'Old', inlines: [] };
    const { docs } = setup({ blocks: [card, para('p', 'x')] }, { linkPreview: { resolve } });
    await openMenu(user, 'k');
    await user.click(screen.getByRole('menuitem', { name: 'Refresh preview' }));
    await act(async () => calls[0].settle(null));
    expect(docs).toHaveLength(0);
    await openMenu(user, 'k');
    await user.click(screen.getByRole('menuitem', { name: 'Refresh preview' }));
    await act(async () => calls[1].settle({ title: 'New' }));
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[0]).toMatchObject({ id: 'k', type: 'linkCard', title: 'New' });
  });

  it('"Show as link" turns a card and an embed back into link paragraphs', async () => {
    const user = userEvent.setup();
    const { docs } = setup(
      {
        blocks: [
          { id: 'k', type: 'linkCard', href: SITE, title: 'Post', inlines: [] },
          { id: 'e', type: 'embed', provider: 'youtube', href: YT, inlines: [] },
        ],
      },
      { embeds },
    );
    await openMenu(user, 'k');
    await user.click(screen.getByRole('menuitem', { name: 'Show as link' }));
    expect(docs.at(-1)!.blocks[0]).toEqual(linkPara('k', SITE, 'Post'));
    await openMenu(user, 'e');
    await user.click(screen.getByRole('menuitem', { name: 'Show as link' }));
    expect(docs.at(-1)!.blocks[1]).toEqual(linkPara('e', YT));
  });

  it('offers "Embed" only when a provider matches and "Show as card" only with linkPreview', async () => {
    const user = userEvent.setup();
    const { docs } = setup({ blocks: [linkPara('y', YT), linkPara('s', SITE)] }, { embeds });
    await openMenu(user, 's');
    expect(screen.queryByRole('menuitem', { name: 'Embed' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Show as card' })).toBeNull();
    await user.keyboard('{Escape}');
    await openMenu(user, 'y');
    expect(screen.queryByRole('menuitem', { name: 'Show as card' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Embed' }));
    expect(docs.at(-1)!.blocks[0]).toMatchObject({ id: 'y', type: 'embed', provider: 'youtube' });
    expect(block('y').querySelector('iframe')).not.toBeNull(); // live in the editor
  });

  it('an undo while a refresh is pending cancels it: the result never re-converts, redo still works', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { editor, docs } = setup({ blocks: [linkPara('p', SITE)] }, { linkPreview: { resolve } });
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await act(async () => calls[0].settle({ title: 'Old' }));
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Refresh preview' }));
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(docs.at(-1)!.blocks[0].type).toBe('paragraph');
    expect(calls[1].signal.aborted).toBe(true);
    const n = docs.length;
    await act(async () => calls[1].settle({ title: 'New' }));
    expect(docs).toHaveLength(n);
    fireEvent.keyDown(editor, { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(docs.at(-1)!.blocks[0]).toMatchObject({ type: 'linkCard', title: 'Old' });
  });

  it('editing the link text while pending cancels the request (same href)', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { docs, replace } = setup(
      { blocks: [linkPara('p', SITE, 'post')] },
      { linkPreview: { resolve } },
    );
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    replace({ blocks: [linkPara('p', SITE, 'posts')] });
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => calls[0].settle({ title: 'T' }));
    expect(docs).toHaveLength(0);
  });

  it('a cancelled request clears the live region, so the next one is announced again', async () => {
    const user = userEvent.setup();
    const { resolve } = fakeResolve();
    const { replace } = setup({ blocks: [linkPara('p', SITE)] }, { linkPreview: { resolve } });
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await waitFor(() => expect(status()).toHaveTextContent('Loading preview…'));
    replace({ blocks: [para('x', ''), linkPara('q', SITE)] }); // p deleted
    await waitFor(() => expect(status()).toHaveTextContent(/^$/));
    await openMenu(user, 'q');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await waitFor(() => expect(status()).toHaveTextContent('Loading preview…'));
  });

  it('two concurrent requests stay "loading" until both settle', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    setup({ blocks: [linkPara('p', SITE), linkPara('q', SITE)] }, { linkPreview: { resolve } });
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await openMenu(user, 'q');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    await act(async () => calls[0].settle({ title: 'A' }));
    await new Promise((r) => setTimeout(r, 80)); // past the region's announce delay
    expect(status()).toHaveTextContent('Loading preview…');
    await act(async () => calls[1].settle({ title: 'B' }));
    await waitFor(() => expect(status()).toHaveTextContent(/^$/));
  });

  it('dropping linkPreview while requests are pending aborts them', async () => {
    const user = userEvent.setup();
    const { resolve, calls } = fakeResolve();
    const { docs, reprops } = setup(
      { blocks: [linkPara('p', SITE)] },
      { linkPreview: { resolve } },
    );
    await openMenu(user, 'p');
    await user.click(screen.getByRole('menuitem', { name: 'Show as card' }));
    reprops({ linkPreview: undefined });
    expect(calls[0].signal.aborted).toBe(true);
    await act(async () => calls[0].settle({ title: 'T' }));
    expect(docs).toHaveLength(0);
  });

  it('the live region is mounted without the editor shell too', () => {
    setup({ blocks: [linkPara('p', SITE)] }, { blockControls: false, linkPreview: fakeResolve() });
    expect(status()).not.toBeNull();
  });

  it('with neither feature, a link paragraph offers no conversions and pasted cards/embeds degrade', async () => {
    const user = userEvent.setup();
    const { editor, docs } = setup({ blocks: [linkPara('p', YT)] });
    await openMenu(user, 'p');
    for (const name of ['Show as card', 'Embed', 'Show as link', 'Refresh preview'])
      expect(screen.queryByRole('menuitem', { name })).toBeNull();
    await user.keyboard('{Escape}');
    expect(status()).toBeNull(); // no live region without linkPreview
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'p', offset: 2 },
      focus: { blockId: 'p', offset: 2 },
    });
    const html = `<a data-link-card href="${SITE}" data-title="Post">Post</a><figure data-embed data-provider="youtube"><a href="${YT}">${YT}</a></figure>`;
    fireEvent.paste(editor, {
      clipboardData: { getData: (t: string) => (t === 'text/html' ? html : '') },
    });
    const types = docs.at(-1)!.blocks.map((b) => b.type);
    expect(types).not.toContain('linkCard');
    expect(types).not.toContain('embed');
  });
});

describe('RichTextEditor cards and embeds as void blocks', () => {
  beforeAll(async () => {
    realReadSelection = (await vi.importActual<typeof import('./selection')>('./selection'))
      .readSelection;
  });
  beforeEach(() => {
    mockReadSelection.mockImplementation(realReadSelection);
  });

  const voids: RichDoc = {
    blocks: [
      para('a', 'top'),
      { id: 'k', type: 'linkCard', href: SITE, title: 'Post', inlines: [] },
      { id: 'e', type: 'embed', provider: 'youtube', href: YT, inlines: [] },
      para('b', 'end'),
    ],
  };
  const caretAt = (node: Node, offset: number) => {
    const r = document.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
  };

  it('ArrowDown / ArrowUp across a card and an embed keep a caret on each', () => {
    const { editor, docs } = setup(voids, { embeds });
    for (const id of ['k', 'e']) {
      const fig = block(id);
      // The arrows are the browser's (not prevented); wherever it parks the caret
      // beside or inside the figure, the model reads a caret on that block.
      caretAt(fig, 0);
      expect(fireEvent.keyDown(editor, { key: 'ArrowDown' })).toBe(true);
      expect(realReadSelection(editor)?.focus).toEqual({ blockId: id, offset: 0 });
      caretAt(editor, Array.from(editor.childNodes).indexOf(fig) + 1);
      expect(fireEvent.keyDown(editor, { key: 'ArrowUp' })).toBe(true);
      // Root caret right after the figure: the figure is the nearest void, so 'e' for
      // both (after the card the next node IS the embed figure; after the embed, it is).
      expect(realReadSelection(editor)?.focus).toEqual({ blockId: 'e', offset: 0 });
    }
    expect(docs).toHaveLength(0);
  });

  it('Backspace with the caret after a card removes it like an image', () => {
    const { editor, docs } = setup(voids, { embeds });
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    const fig = block('k');
    caretAt(fig, fig.childNodes.length);
    expect(fireEvent.keyDown(editor, { key: 'Backspace' })).toBe(false);
    expect(docs.at(-1)!.blocks.map((b) => b.id)).toEqual(['a', 'e', 'b']);
  });

  it('an embed that renders as a plain link (provider not allowed) offers no Configure', async () => {
    const user = userEvent.setup();
    setup(voids, { embeds: { providers: [embedProviders.vimeo] } });
    expect(block('e').querySelector('[data-embed-box]')).toBeNull();
    await openMenu(user, 'e');
    expect(screen.getByRole('menuitem', { name: 'Show as link' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Configure' })).toBeNull();
  });

  it('an embed shows the resize handle on hover and the align controls via Configure', async () => {
    const user = userEvent.setup();
    const { docs } = setup(voids, { embeds });
    await user.hover(block('e').querySelector('iframe')!);
    await waitFor(() => expect(document.querySelector('[data-rte-resize-handle]')).toBeTruthy());
    await openMenu(user, 'e');
    await user.click(screen.getByRole('menuitem', { name: 'Configure' }));
    expect(screen.queryByRole('button', { name: 'Replace' })).toBeNull(); // no file actions
    expect(screen.getByRole('slider', { name: 'Width' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Align center' }));
    expect(docs.at(-1)!.blocks[2]).toMatchObject({ id: 'e', type: 'embed', align: 'center' });
    expect(block('e')).toHaveAttribute('data-align', 'center');
  });
});

describe('placeholder over void-only documents', () => {
  const empty = (b: RichDoc['blocks'][number]) => {
    const { editor } = setup({ blocks: [b] }, { placeholder: 'Write…' });
    return editor.hasAttribute('data-empty');
  };
  it('is hidden for a lone link card', () => {
    expect(
      empty({
        id: 'c',
        type: 'linkCard',
        href: 'https://a.example/x',
        title: 'T',
        inlines: [{ text: '', marks: [] }],
      }),
    ).toBe(false);
  });
  it('is hidden for a lone embed', () => {
    expect(
      empty({
        id: 'e',
        type: 'embed',
        provider: 'vimeo',
        href: 'https://vimeo.com/76979871',
        inlines: [{ text: '', marks: [] }],
      }),
    ).toBe(false);
  });
  it('is hidden for a lone image attachment', () => {
    expect(
      empty({
        id: 'i',
        type: 'attachment',
        src: 'https://a.example/i.png',
        mime: 'image/png',
        name: 'i.png',
        inlines: [{ text: '', marks: [] }],
      }),
    ).toBe(false);
  });
  it('is hidden for a lone divider', () => {
    expect(empty({ id: 'd', type: 'divider', inlines: [{ text: '', marks: [] }] })).toBe(false);
  });
  it('still shows for a lone empty paragraph', () => {
    expect(empty({ id: 'p', type: 'paragraph', inlines: [{ text: '', marks: [] }] })).toBe(true);
  });
});

describe('RichTextEditor: a document of only void blocks (DS-114)', () => {
  beforeAll(async () => {
    realReadSelection = (await vi.importActual<typeof import('./selection')>('./selection'))
      .readSelection;
  });
  beforeEach(() => {
    mockReadSelection.mockImplementation(realReadSelection);
    document.getSelection()!.removeAllRanges();
  });

  const lone: Record<string, RichDoc['blocks'][number]> = {
    image: {
      id: 'v',
      type: 'attachment',
      status: 'ready',
      src: 'https://a.example/i.png',
      mime: 'image/png',
      name: 'i.png',
      inlines: [],
    },
    file: {
      id: 'v',
      type: 'attachment',
      status: 'ready',
      src: 'https://a.example/f.pdf',
      mime: 'application/pdf',
      name: 'f.pdf',
      inlines: [],
    },
    divider: { id: 'v', type: 'divider', inlines: [] },
    linkCard: { id: 'v', type: 'linkCard', href: SITE, title: 'Post', inlines: [] },
    embed: { id: 'v', type: 'embed', provider: 'youtube', href: YT, inlines: [] },
  };
  // jsdom's focus() parks a (root, 0) caret; Chromium gives an editor with no text
  // position NO selection at all — so fire the focus event without jsdom's caret.
  const focusLikeChromium = (el: HTMLElement) => {
    document.getSelection()!.removeAllRanges();
    fireEvent.focus(el);
  };
  const shape = (d: RichDoc) => d.blocks.map((b) => `${b.type}:${b.inlines[0]?.text ?? ''}`);

  for (const [name, b] of Object.entries(lone)) {
    describe(name, () => {
      it('focus gives a caret in the editor and writes nothing', () => {
        const { editor, docs } = setup({ blocks: [b] }, { embeds });
        focusLikeChromium(editor);
        expect(realReadSelection(editor)?.anchor).toEqual({ blockId: 'v', offset: 0 });
        expect(docs).toHaveLength(0);
      });
      it('typing after focus opens ONE paragraph after the void', () => {
        const { editor, docs } = setup({ blocks: [b] }, { embeds });
        focusLikeChromium(editor);
        expect(fireEvent.keyDown(editor, { key: 'a' })).toBe(false);
        expect(docs).toHaveLength(1);
        expect(shape(docs[0])).toEqual([`${b.type}:`, 'paragraph:a']);
      });
      it('Enter after focus opens an empty paragraph after the void', () => {
        const { editor, docs } = setup({ blocks: [b] }, { embeds });
        focusLikeChromium(editor);
        expect(fireEvent.keyDown(editor, { key: 'Enter' })).toBe(false);
        expect(docs).toHaveLength(1);
        expect(shape(docs[0])).toEqual([`${b.type}:`, 'paragraph:']);
      });
      it('with no selection at all, typing still lands after the void', () => {
        const { editor, docs } = setup({ blocks: [b] }, { embeds });
        expect(fireEvent.keyDown(editor, { key: 'a' })).toBe(false);
        expect(shape(docs.at(-1)!)).toEqual([`${b.type}:`, 'paragraph:a']);
      });
      it('a caret BEFORE the void types into a paragraph before it', () => {
        const { editor, docs, replace } = setup({ blocks: [b] }, { embeds });
        focusLikeChromium(editor);
        const before = () => {
          const r = document.createRange();
          r.setStart(block('v'), 0);
          r.collapse(true);
          document.getSelection()!.removeAllRanges();
          document.getSelection()!.addRange(r);
        };
        before();
        expect(fireEvent.keyDown(editor, { key: 'a' })).toBe(false);
        expect(shape(docs.at(-1)!)).toEqual(['paragraph:a', `${b.type}:`]);
        replace({ blocks: [b] });
        before();
        expect(fireEvent.keyDown(editor, { key: 'Enter' })).toBe(false);
        expect(shape(docs.at(-1)!)).toEqual(['paragraph:', `${b.type}:`]);
        expect(docs).toHaveLength(2);
      });
    });
  }

  const pastePlain = (el: HTMLElement, plain: string) => {
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', {
      value: { getData: (k: string) => (k === 'text/plain' ? plain : ''), files: [] },
    });
    act(() => {
      el.dispatchEvent(evt);
    });
    return evt.defaultPrevented;
  };
  const undoKey = (el: HTMLElement) =>
    act(() => {
      fireEvent.keyDown(el, { key: 'z', code: 'KeyZ', ctrlKey: true });
    });

  it('plain-text paste into a lone image lands in a paragraph after it, one undo step', () => {
    const { editor, docs } = setup({ blocks: [lone.image] }, { embeds });
    focusLikeChromium(editor);
    expect(pastePlain(editor, 'hello')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(shape(docs[0])).toEqual(['attachment:', 'paragraph:hello']);
    undoKey(editor);
    expect(shape(docs.at(-1)!)).toEqual(['attachment:']);
  });

  it('multi-line plain-text paste beside a void gives one paragraph per line', () => {
    const { editor, docs } = setup({ blocks: [lone.divider] }, { embeds });
    focusLikeChromium(editor);
    expect(pastePlain(editor, 'one\r\ntwo\nthree')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(shape(docs[0])).toEqual([
      'divider:',
      'paragraph:one',
      'paragraph:two',
      'paragraph:three',
    ]);
  });

  it('plain-text paste with the caret BEFORE a lone void opens its paragraphs before it', () => {
    const { editor, docs } = setup({ blocks: [lone.divider] }, { embeds });
    focusLikeChromium(editor);
    const r = document.createRange();
    r.setStart(block('v'), 0);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    expect(pastePlain(editor, 'one\ntwo\n')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(shape(docs[0])).toEqual(['paragraph:one', 'paragraph:two', 'divider:']);
  });

  it('HTML paste with the caret BEFORE a lone void opens its blocks before it', () => {
    const { editor, docs } = setup({ blocks: [lone.divider] }, { embeds });
    focusLikeChromium(editor);
    const r = document.createRange();
    r.setStart(block('v'), 0);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', {
      value: {
        getData: (k: string) => (k === 'text/html' ? '<p>one</p><ul><li>two</li></ul>' : ''),
        files: [],
      },
    });
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(docs).toHaveLength(1);
    expect(shape(docs[0])).toEqual(['paragraph:one', 'bullet_item:two', 'divider:']);
  });

  it('HTML paste before the 2nd of several voids lands right before it, one undo step', () => {
    const div = (id: string) => ({ id, type: 'divider' as const, inlines: [] });
    const { editor, docs } = setup({ blocks: [div('d1'), div('v'), div('d3')] }, { embeds });
    focusLikeChromium(editor);
    const r = document.createRange();
    r.setStart(block('v'), 0);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    const evt = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'clipboardData', {
      value: {
        getData: (k: string) => (k === 'text/html' ? '<p>one</p><p>two</p>' : ''),
        files: [],
      },
    });
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(docs).toHaveLength(1);
    const ids = docs[0].blocks.map((b) => (b.type === 'divider' ? b.id : b.inlines[0]?.text));
    expect(ids).toEqual(['d1', 'one', 'two', 'v', 'd3']);
    undoKey(editor);
    expect(docs.at(-1)!.blocks.map((b) => b.id)).toEqual(['d1', 'v', 'd3']);
  });

  it('Ctrl+B then typing with the caret BEFORE a lone void keeps the bold', () => {
    const { editor, docs } = setup({ blocks: [lone.divider] }, { embeds });
    focusLikeChromium(editor);
    const r = document.createRange();
    r.setStart(block('v'), 0);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    fireEvent.keyDown(editor, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(fireEvent.keyDown(editor, { key: 'a' })).toBe(false);
    expect(docs.at(-1)!.blocks[0]).toMatchObject({
      type: 'paragraph',
      inlines: [{ text: 'a', marks: [{ type: 'bold' }] }],
    });
  });

  it('plain-text paste with the caret inside a doc-final figure lands after it', () => {
    const { editor, docs } = setup(
      {
        blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'top', marks: [] }] }, lone.image],
      },
      { embeds },
    );
    const fig = block('v');
    const r = document.createRange();
    r.setStart(fig, fig.childNodes.length);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    expect(pastePlain(editor, 'a\nb')).toBe(true);
    expect(docs).toHaveLength(1);
    expect(shape(docs[0])).toEqual(['paragraph:top', 'attachment:', 'paragraph:a', 'paragraph:b']);
  });

  it('a lone URL pasted into [image] with no DOM selection still opens the paste chooser', () => {
    const { editor, docs } = setup({ blocks: [lone.image] }, { embeds });
    document.getSelection()!.removeAllRanges();
    expect(pastePlain(editor, YT)).toBe(true);
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks.map((b) => b.type)).toEqual(['attachment', 'paragraph']);
    const bar = screen.getByRole('toolbar', { name: 'Paste as' });
    expect(Array.from(bar.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'Link',
      'Embed',
    ]);
  });

  it('one trailing line break in a plain-text paste adds no empty paragraph', () => {
    const { editor, docs } = setup({ blocks: [lone.divider] }, { embeds });
    focusLikeChromium(editor);
    expect(pastePlain(editor, 'one\ntwo\r\n')).toBe(true);
    expect(shape(docs[0])).toEqual(['divider:', 'paragraph:one', 'paragraph:two']);
  });

  it('a mousedown on a lone card does not focus its link; the editor gets the caret', () => {
    const { editor, docs } = setup({ blocks: [lone.linkCard] }, { embeds });
    const a = block('v').querySelector('a')!;
    const focus = vi.spyOn(editor, 'focus');
    expect(fireEvent.mouseDown(a)).toBe(false);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true }); // the click never scrolls
    expect(document.activeElement).toBe(editor);
    expect(realReadSelection(editor)?.anchor).toEqual({ blockId: 'v', offset: 0 });
    expect(fireEvent.keyDown(editor, { key: 'a' })).toBe(false);
    expect(shape(docs.at(-1)!)).toEqual(['linkCard:', 'paragraph:a']);
  });
});
