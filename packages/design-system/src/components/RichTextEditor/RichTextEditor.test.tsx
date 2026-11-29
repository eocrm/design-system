import { Field } from '../Field';
import { Modal } from '../Modal';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { startTransition, useState } from 'react';
import { vi } from 'vitest';
import { RichTextEditor } from './RichTextEditor';
import { docFromText, emptyDoc } from '../RichText/engine/model';
import { I18nProvider } from '../../i18n';
import { ru } from '../../i18n/ru';
import type { RichDoc, Range } from '../RichText/engine/model';
import { UploadError, type UploadConfig } from './useUpload';

// ESM exports are read-only live bindings, so `vi.spyOn(selection, …)` can't
// replace `readSelection` under Vite. Mock the module with a factory that keeps
// the real DOM↔model helpers and lets each test stub `readSelection` (jsdom has
// no real caret, so the component's beforeinput/shortcut paths need a fixed range).
vi.mock('./selection', async () => {
  const actual = await vi.importActual<typeof import('./selection')>('./selection');
  return { ...actual, readSelection: vi.fn(actual.readSelection) };
});
import { readSelection } from './selection';

const mockReadSelection = vi.mocked(readSelection);

/** Put the native caret inside the editor's (single) attachment figure. */
function caretInFigure(editor: HTMLElement, side: 'before' | 'after') {
  const fig = editor.querySelector('figure')!;
  const r = document.createRange();
  r.setStart(fig, side === 'before' ? 0 : fig.childNodes.length);
  r.collapse(true);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
}

function renderEditor(ui: React.ReactElement) {
  return render(<I18nProvider locale="en">{ui}</I18nProvider>);
}

describe('RichTextEditor', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  it('renders the document in a contentEditable textbox', () => {
    renderEditor(<RichTextEditor value={docFromText('hello')} onChange={() => {}} />);
    const box = screen.getByRole('textbox');
    expect(box).toHaveAttribute('contenteditable', 'true');
    expect(box).toHaveTextContent('hello');
  });

  it('uses the default aria-label when none supplied', () => {
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} />);
    expect(screen.getByRole('textbox')).toHaveAccessibleName('Rich text editor');
  });

  it('readOnly drops contentEditable', () => {
    renderEditor(<RichTextEditor value={docFromText('x')} onChange={() => {}} readOnly />);
    expect(screen.getByRole('textbox')).toHaveAttribute('contenteditable', 'false');
  });

  it('forwards consumer onFocus / onBlur on the editable', () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    renderEditor(
      <RichTextEditor value={emptyDoc()} onChange={() => {}} onFocus={onFocus} onBlur={onBlur} />,
    );
    const box = screen.getByRole('textbox');
    fireEvent.focus(box);
    fireEvent.blur(box);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('forwards consumer onKeyDown / onClick / onCompositionStart after the editor handles them', () => {
    const onKeyDown = vi.fn();
    const onClick = vi.fn();
    const onCompositionStart = vi.fn();
    renderEditor(
      <RichTextEditor
        value={emptyDoc()}
        onChange={() => {}}
        onKeyDown={onKeyDown}
        onClick={onClick}
        onCompositionStart={onCompositionStart}
      />,
    );
    const box = screen.getByRole('textbox');
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    fireEvent.click(box);
    fireEvent.compositionStart(box);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0][0].key).toBe('Enter');
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onCompositionStart).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+Enter with the caret in a text paragraph reaches the consumer onKeyDown (DS-106)', () => {
    const onKeyDown = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'send me', marks: [] }] }],
    };
    renderEditor(<RichTextEditor value={doc} onChange={() => {}} onKeyDown={onKeyDown} />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'p', offset: 7 },
      focus: { blockId: 'p', offset: 7 },
    });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0][0]).toMatchObject({ key: 'Enter', ctrlKey: true });
  });

  it('Mod+Enter in a checklist item is the editor’s and is NOT forwarded (DS-106)', () => {
    const onKeyDown = vi.fn();
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'k', type: 'checklist_item', depth: 0, inlines: [{ text: 'do', marks: [] }] }],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} onKeyDown={onKeyDown} />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 1 },
      focus: { blockId: 'k', offset: 1 },
    });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    expect(onChange.mock.calls.at(-1)![0].blocks[0].checked).toBe(true);
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it('forwards ref and merges className', () => {
    const ref = { current: null as HTMLDivElement | null };
    const { container } = renderEditor(
      <RichTextEditor ref={ref} value={emptyDoc()} onChange={() => {}} className="custom" />,
    );
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
    expect(container.querySelector('.custom')).not.toBeNull();
  });

  it('shows the placeholder when empty', () => {
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} placeholder="Write…" />);
    const box = screen.getByRole('textbox');
    expect(box).toHaveAttribute('data-empty', '');
    expect(box).toHaveAttribute('data-placeholder', 'Write…');
  });

  it('⌘B toggles bold over the selection (onChange fires with marked doc)', async () => {
    const user = userEvent.setup();
    // Stub readSelection to a fixed full-block range (jsdom has no real caret).
    const fullBlock: Range = {
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    };
    mockReadSelection.mockReturnValue(fullBlock);

    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    box.focus();
    await user.keyboard('{Meta>}b{/Meta}');
    expect(box.querySelector('strong')?.textContent).toBe('hello');
  });
});

describe('RichTextEditor toolbar="auto"', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  it('hides the toolbar when the editor is empty and unfocused', () => {
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} toolbar="auto" />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('shows the toolbar on focus, hides it again on blur (while empty)', () => {
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} toolbar="auto" />);
    const box = screen.getByRole('textbox');
    fireEvent.focus(box);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    fireEvent.blur(box);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('keeps the toolbar hidden when a read-only empty editor takes focus', () => {
    // The read-only root is programmatically focusable (tabIndex -1, DS-98/105), so a
    // click can focus it; that must not surface a disabled toolbar.
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} toolbar="auto" readOnly />);
    fireEvent.focus(screen.getByRole('textbox'));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('shows the toolbar when non-empty even while unfocused', () => {
    renderEditor(<RichTextEditor value={docFromText('hi')} onChange={() => {}} toolbar="auto" />);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
  });

  it('keeps the toolbar shown while the link editor is open, even after the editable blurs', async () => {
    const user = userEvent.setup();
    // openLinkEditor needs a valid range (jsdom has no real caret).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      // Empty composer (single empty block) so only focus / overlay keep the bar up.
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar="auto" autoFocus />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    fireEvent.focus(box); // ensure focused → bar visible
    await user.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('group', { name: 'Edit link' })).toBeInTheDocument();
    // The link editor (portaled to body) stole focus → the editable blurs. The bar
    // must stay up (overlay-open), not collapse mid-action.
    fireEvent.blur(box);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Edit link' })).toBeInTheDocument();
  });

  it('toolbar={true} always shows; toolbar={false} never (no regression)', () => {
    const { unmount } = renderEditor(
      <RichTextEditor value={emptyDoc()} onChange={() => {}} toolbar />,
    );
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    unmount();
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} toolbar={false} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
});

describe('RichTextEditor toolbar', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  it('renders the toolbar when `toolbar` is set', () => {
    renderEditor(<RichTextEditor value={docFromText('hi')} onChange={() => {}} toolbar />);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument();
  });

  it('a block-type choice updates the doc', async () => {
    const user = userEvent.setup();
    // Stub the live selection to a fixed in-block range (jsdom has no caret).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 2 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Text style' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Heading 2' }));
    expect(screen.getByRole('heading', { level: 2, name: 'hi' })).toBeInTheDocument();
  });

  it('a bullet-list click converts the block to a list', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 2 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Bullet list' }));
    expect(screen.getByRole('listitem')).toHaveTextContent('hi');
  });

  it('renders the toolbar Link button when the toolbar is on', () => {
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hello'));
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'Link' })).toBeInTheDocument();
  });

  it('opening the link editor from the toolbar shows the link bubble', async () => {
    const user = userEvent.setup();
    // Stub readSelection so openLinkEditor gets a valid range (jsdom has no real caret).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar autoFocus />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Link' }));
    expect(await screen.findByRole('group', { name: 'Edit link' })).toBeInTheDocument();
  });

  it('⌘K opens the link editor without leaking the shortcut to a host key handler', async () => {
    const user = userEvent.setup();
    // Stub readSelection so the ⌘K handler resolves a range (jsdom has no caret).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    });
    const hostKeyDown = vi.fn();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      // A host wrapper standing in for a CRM's global ⌘K (command palette / search).
      return (
        <div onKeyDown={hostKeyDown}>
          <RichTextEditor value={doc} onChange={setDoc} toolbar autoFocus />
        </div>
      );
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    screen.getByRole('textbox', { name: 'Rich text editor' }).focus();
    await user.keyboard('{Meta>}k{/Meta}');
    // The editor opened its own link bubble…
    expect(await screen.findByRole('group', { name: 'Edit link' })).toBeInTheDocument();
    // …and stopped the ⌘K from bubbling to the host handler.
    const kReachedHost = hostKeyDown.mock.calls.some(
      ([ev]) => (ev as React.KeyboardEvent).key.toLowerCase() === 'k',
    );
    expect(kReachedHost).toBe(false);
  });

  it('Ctrl+K opens the link editor on a non-Latin layout (#654)', async () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar autoFocus />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    // Russian layout: the physical K key produces 'л'.
    const notCancelled = fireEvent.keyDown(editor, { key: 'л', code: 'KeyK', ctrlKey: true });
    expect(notCancelled).toBe(false);
    expect(await screen.findByRole('group', { name: 'Edit link' })).toBeInTheDocument();
  });

  it('Emoji toolbar button inserts the chosen emoji at the caret', async () => {
    const user = userEvent.setup();
    // Stub the live selection to a collapsed caret at offset 3 (end of 'hi ').
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 3 },
      focus: { blockId: 'k', offset: 3 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi ', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    // Click the Emoji toolbar button to open the picker.
    await user.click(screen.getByRole('button', { name: 'Emoji' }));
    // The first emoji in the curated set is 'grinning face' (😀).
    const listbox = await screen.findByRole('listbox');
    const firstEmoji = within(listbox).getAllByRole('option')[0];
    const glyph = firstEmoji.textContent!.trim();
    await user.click(firstEmoji);
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Rich text editor' }).textContent).toContain(
        glyph,
      );
    });
  });

  it('Emoji toolbar button replaces a non-collapsed selection', async () => {
    const user = userEvent.setup();
    // Stub the live selection to a non-collapsed range covering 'world' (offsets 6-11).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 6 },
      focus: { blockId: 'k', offset: 11 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello world', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Emoji' }));
    const listbox = await screen.findByRole('listbox');
    const firstEmoji = within(listbox).getAllByRole('option')[0];
    const glyph = firstEmoji.textContent!.trim();
    await user.click(firstEmoji);
    await waitFor(() => {
      const text = screen.getByRole('textbox', { name: 'Rich text editor' }).textContent;
      expect(text).toContain(glyph);
      expect(text).not.toContain('world'); // selected text was replaced, not appended
    });
  });

  it('Color toolbar button wraps the selection in the chosen text color', async () => {
    const user = userEvent.setup();
    // Stub a non-collapsed range covering 'hello' (jsdom has no real caret).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    // Open the Text-color menu, then pick the red badge.
    await user.click(screen.getByRole('button', { name: 'Text color' }));
    await user.click(await screen.findByRole('button', { name: 'Red' }));
    await waitFor(() => {
      const span = screen.getByRole('textbox', { name: 'Rich text editor' }).querySelector('span');
      expect(span?.textContent).toBe('hello');
      expect(span?.style.color).toBe('var(--color-danger)');
    });
  });

  // Chrome fires NO beforeinput while the caret sits inside a contentEditable=false
  // figure (e.g. after an image that ends the doc) — only keydown. The editor must
  // handle those keys itself or they are silently dropped.
  it('typing, Enter and Backspace with the caret on an attachment are handled from keydown', () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [
        { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
        { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
      ],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    caretInFigure(editor, 'after');
    expect(fireEvent.keyDown(editor, { key: 'x' })).toBe(false);
    let next: RichDoc = onChange.mock.calls.at(-1)![0];
    expect(next.blocks.map((b) => b.type)).toEqual(['paragraph', 'attachment', 'paragraph']);
    expect(next.blocks[2].inlines).toEqual([{ text: 'x', marks: [] }]);

    expect(fireEvent.keyDown(editor, { key: 'Enter' })).toBe(false);
    next = onChange.mock.calls.at(-1)![0];
    expect(next.blocks.map((b) => b.type)).toEqual(['paragraph', 'attachment', 'paragraph']);
    expect(next.blocks[2].inlines).toEqual([{ text: '', marks: [] }]);

    expect(fireEvent.keyDown(editor, { key: 'Backspace' })).toBe(false);
    next = onChange.mock.calls.at(-1)![0];
    expect(next.blocks.map((b) => b.id)).toEqual(['p']);

    // Shortcuts still pass through (⌘C must not type a "c").
    onChange.mockClear();
    fireEvent.keyDown(editor, { key: 'c', ctrlKey: true });
    expect(onChange).not.toHaveBeenCalled();
    // AltGr (Ctrl+Alt) characters are typing, not shortcuts.
    fireEvent.keyDown(editor, { key: '@', ctrlKey: true, altKey: true });
    expect(onChange.mock.calls.at(-1)![0].blocks[2].inlines[0].text).toBe('@');
    // Delete from AFTER the image would reach across into a neighbor: no-op.
    onChange.mockClear();
    expect(fireEvent.keyDown(editor, { key: 'Delete' })).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    // From BEFORE it, Backspace moves the caret into the previous block — no edit.
    caretInFigure(editor, 'before');
    expect(fireEvent.keyDown(editor, { key: 'Backspace' })).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(editor.querySelector('p')!.contains(document.getSelection()!.anchorNode)).toBe(true);
  });

  it('a root-level caret after a mid-doc image: Delete edits the next block, never the image', () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [
        { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
        { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
      ],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const del = (inputType: string, rootOffset: number) => {
      const r = document.createRange();
      r.setStart(editor, rootOffset);
      r.collapse(true);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(r);
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: inputType });
      act(() => {
        editor.dispatchEvent(evt);
      });
      expect(evt.defaultPrevented).toBe(true);
      return onChange.mock.calls.at(-1)?.[0] as RichDoc | undefined;
    };
    // Caret after the figure (root offset 1): Delete moves into "hi" — no edit,
    // and above all the image is NOT removed.
    expect(del('deleteContentForward', 1)).toBeUndefined();
    expect(editor.querySelector('p')!.contains(document.getSelection()!.anchorNode)).toBe(true);
    // Caret after the figure: Backspace removes the image.
    const next = del('deleteContentBackward', 1)!;
    expect(next.blocks.map((b) => b.id)).toEqual(['p']);
    // Caret before the figure, which is the first block: Backspace is a no-op.
    onChange.mockClear();
    expect(del('deleteContentBackward', 0)).toBeUndefined();
  });

  it('two Deletes after an image remove the empty line, then never the image', () => {
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const pressDelete = () => {
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: 'deleteContentForward' });
      act(() => {
        editor.dispatchEvent(evt);
      });
    };
    const r = document.createRange();
    r.setStartAfter(editor.querySelector('figure')!); // root-level caret after the image
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    pressDelete(); // removes the empty paragraph
    expect(editor.querySelectorAll('p')).toHaveLength(0);
    // The DOM caret is still AFTER the image — at the end of the figure's content,
    // where Chrome itself keeps a caret past a trailing figure — not before it...
    const sel = document.getSelection()!;
    const fig = editor.querySelector('figure')!;
    expect(sel.anchorNode).toBe(fig);
    expect(sel.anchorOffset).toBe(fig.childNodes.length);
    pressDelete(); // ...so a second Delete has nothing ahead: the image stays.
    expect(editor.querySelector('figure')).not.toBeNull();
    // Undo restores the empty line; redo removes it again AND restores the caret
    // after the image (history keeps the same doc object the map is keyed on).
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(editor.querySelectorAll('p')).toHaveLength(1);
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(editor.querySelectorAll('p')).toHaveLength(0);
    const figAfterRedo = editor.querySelector('figure')!;
    expect(document.getSelection()!.anchorNode).toBe(figAfterRedo);
    expect(document.getSelection()!.anchorOffset).toBe(figAfterRedo.childNodes.length);
  });

  it('a re-render that places no caret (readOnly toggle) leaves the caret alone', () => {
    function Harness({ ro }: { ro: boolean }) {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 't', type: 'paragraph', inlines: [{ text: 'ok', marks: [] }] },
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      return (
        <RichTextEditor
          value={doc}
          onChange={setDoc}
          readOnly={ro}
          mentions={{ onQuery: async () => [] }}
        />
      );
    }
    const { rerender } = renderEditor(<Harness ro={false} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const r = document.createRange();
    r.setStartAfter(editor.querySelector('figure')!);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'deleteContentForward' });
    act(() => {
      editor.dispatchEvent(evt);
    }); // removes the empty line; caret after the image
    // The user moves the caret into "ok", then the form disables + re-enables.
    const textNode = editor.querySelector('p')!.firstChild!;
    document.getSelection()!.collapse(textNode, 1);
    rerender(
      <I18nProvider locale="en">
        <Harness ro />
      </I18nProvider>,
    );
    rerender(
      <I18nProvider locale="en">
        <Harness ro={false} />
      </I18nProvider>,
    );
    expect(document.getSelection()!.anchorNode).toBe(textNode);
  });

  it('a parent that copies the doc in onChange still keeps the image on a second Delete', () => {
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={(d) => setDoc(structuredClone(d))} />;
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const pressDelete = () => {
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: 'deleteContentForward' });
      act(() => {
        editor.dispatchEvent(evt);
      });
    };
    const r = document.createRange();
    r.setStartAfter(editor.querySelector('figure')!);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    pressDelete();
    expect(document.getSelection()!.anchorNode).toBe(editor.querySelector('figure'));
    pressDelete();
    expect(editor.querySelector('figure')).not.toBeNull();
  });

  it('a parent storing the doc in startTransition (accepted late) keeps working undo', async () => {
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(docFromText('ab'));
      return <RichTextEditor value={doc} onChange={(d) => startTransition(() => setDoc(d))} />;
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox');
    const id = editor.querySelector('[data-block-id]')!.getAttribute('data-block-id')!;
    mockReadSelection.mockReturnValue({
      anchor: { blockId: id, offset: 2 },
      focus: { blockId: id, offset: 2 },
    });
    const type = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(type, 'inputType', { value: 'insertText' });
    Object.defineProperty(type, 'data', { value: 'c' });
    await act(async () => {
      editor.dispatchEvent(type);
    });
    expect(editor.textContent).toBe('abc');
    await act(async () => {
      fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    });
    expect(editor.textContent).toBe('ab'); // the edit is in history, not rolled back
  });

  it('a readOnly toggle (an unrelated re-render) neither wipes undo nor revives a rejected edit', () => {
    let accept = true;
    function Harness({ ro }: { ro: boolean }) {
      const [doc, setDoc] = useState<RichDoc>(docFromText('ab'));
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => accept && setDoc(d)}
          readOnly={ro}
          mentions={{ onQuery: async () => [] }}
        />
      );
    }
    const { rerender } = renderEditor(<Harness ro={false} />);
    const editor = screen.getByRole('textbox');
    const id = editor.querySelector('[data-block-id]')!.getAttribute('data-block-id')!;
    const typeAt = (offset: number, ch: string) => {
      mockReadSelection.mockReturnValue({
        anchor: { blockId: id, offset },
        focus: { blockId: id, offset },
      });
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: 'insertText' });
      Object.defineProperty(evt, 'data', { value: ch });
      act(() => {
        editor.dispatchEvent(evt);
      });
    };
    typeAt(2, 'c'); // accepted → "abc"
    accept = false;
    typeAt(3, 'd'); // refused
    accept = true;
    // A save-in-progress flag toggles readOnly — the layout effect re-runs with
    // the same value. That must not read as an outside replacement (wiping undo).
    rerender(
      <I18nProvider locale="en">
        <Harness ro />
      </I18nProvider>,
    );
    rerender(
      <I18nProvider locale="en">
        <Harness ro={false} />
      </I18nProvider>,
    );
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    // Undo skips the refused "d" and reverts the accepted "c".
    expect(editor.textContent).toBe('ab');
  });

  it('an unrelated re-render never writes the caret of an edit still awaiting acceptance', () => {
    const doc0 = docFromText('abcdef');
    const id = doc0.blocks[0].id;
    const ui = (ro: boolean) => (
      <I18nProvider locale="en">
        <RichTextEditor
          value={doc0}
          onChange={() => {}}
          readOnly={ro}
          mentions={{ onQuery: async () => [] }}
        />
      </I18nProvider>
    );
    const { rerender } = render(ui(false));
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: id, offset: 1 },
      focus: { blockId: id, offset: 1 },
    });
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: 'X' });
    act(() => {
      editor.dispatchEvent(evt);
    }); // refused — its caret (offset 2) stays pending
    const text = editor.querySelector('p')!.firstChild!;
    document.getSelection()!.collapse(text, 4); // the user's caret
    rerender(ui(true));
    expect(document.getSelection()!.anchorOffset).toBe(4);
  });

  it("a refused edit's caret is never written later, even after an empty undo", () => {
    const doc0 = docFromText('abcdef');
    const id = doc0.blocks[0].id;
    const ui = (ro: boolean) => (
      <I18nProvider locale="en">
        <RichTextEditor
          value={doc0}
          onChange={() => {}}
          readOnly={ro}
          mentions={{ onQuery: async () => [] }}
        />
      </I18nProvider>
    );
    const { rerender } = render(ui(false));
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: id, offset: 1 },
      focus: { blockId: id, offset: 1 },
    });
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: 'X' });
    act(() => {
      editor.dispatchEvent(evt);
    }); // refused
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true }); // nothing to undo
    const text = editor.querySelector('p')!.firstChild!;
    document.getSelection()!.collapse(text, 4); // the user's caret
    rerender(ui(true));
    expect(document.getSelection()!.anchorOffset).toBe(4);
  });

  it('an edit the parent rejects leaves no phantom undo step', () => {
    const onChange = vi.fn();
    renderEditor(<RichTextEditor value={docFromText('ab')} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    const id = editor.querySelector('[data-block-id]')!.getAttribute('data-block-id')!;
    mockReadSelection.mockReturnValue({
      anchor: { blockId: id, offset: 2 },
      focus: { blockId: id, offset: 2 },
    });
    const type = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(type, 'inputType', { value: 'insertText' });
    Object.defineProperty(type, 'data', { value: 'c' });
    act(() => {
      editor.dispatchEvent(type);
    });
    expect(onChange).toHaveBeenCalledTimes(1); // offered "abc", refused
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    // Undo finds nothing to undo — it must not emit the pre-edit doc again.
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('a rejected void delete never moves the caret when the parent later pushes a new value', () => {
    let push!: (d: RichDoc) => void;
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 't', type: 'paragraph', inlines: [{ text: 'ok', marks: [] }] },
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      push = setDoc;
      return <RichTextEditor value={doc} onChange={() => {}} />; // rejects every edit
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const r = document.createRange();
    r.setStartAfter(editor.querySelector('figure')!);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    const del = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(del, 'inputType', { value: 'deleteContentForward' });
    act(() => {
      editor.dispatchEvent(del);
    });
    // The user moves out of the editor; then a refetch replaces the value.
    document.getSelection()!.collapse(document.body, 0);
    act(() =>
      push({
        blocks: [
          { id: 't', type: 'paragraph', inlines: [{ text: 'refetched', marks: [] }] },
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      }),
    );
    expect(editor.contains(document.getSelection()!.anchorNode)).toBe(false);
  });

  it('a void delete the parent rejects never moves the caret on a later render', () => {
    let accept = false;
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 't', type: 'paragraph', inlines: [{ text: 'ok', marks: [] }] },
          { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
          { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={(d) => accept && setDoc(d)} />;
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const r = document.createRange();
    r.setStartAfter(editor.querySelector('figure')!);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'deleteContentForward' });
    act(() => {
      editor.dispatchEvent(evt);
    }); // rejected by the parent
    // Now an accepted edit elsewhere: typing at the end of "ok".
    accept = true;
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 't', offset: 2 },
      focus: { blockId: 't', offset: 2 },
    });
    const type = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(type, 'inputType', { value: 'insertText' });
    Object.defineProperty(type, 'data', { value: '!' });
    act(() => {
      editor.dispatchEvent(type);
    });
    expect(editor.textContent).toContain('ok!');
    // The caret follows the typing — it did not jump into the figure.
    expect(editor.querySelector('figure')!.contains(document.getSelection()!.anchorNode)).toBe(
      false,
    );
  });

  it('a non-directional delete beside a figure (deleteContent / deleteByCut) skips the void path', () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [
        { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
        { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
      ],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const r = document.createRange();
    // Root-level caret BEFORE the figure: as a "forward" delete, voidDelete would
    // remove the image here — these inputTypes must not reach it.
    r.setStart(editor, 0);
    r.collapse(true);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(r);
    for (const inputType of ['deleteContent', 'deleteByCut']) {
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: inputType });
      act(() => {
        editor.dispatchEvent(evt);
      });
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a mark staged on an attachment caret applies to the text typed there', () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] }],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    caretInFigure(editor, 'after');
    fireEvent.keyDown(editor, { key: 'b', code: 'KeyB', ctrlKey: true });
    fireEvent.keyDown(editor, { key: 'x' });
    const next: RichDoc = onChange.mock.calls.at(-1)![0];
    expect(next.blocks[1].inlines).toEqual([{ text: 'x', marks: [{ type: 'bold' }] }]);
  });

  it('Delete from before a mid-doc image removes it, keeping the next paragraph', () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [
        { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
        { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
      ],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    caretInFigure(editor, 'before');
    fireEvent.keyDown(editor, { key: 'Delete' });
    expect(onChange.mock.calls.at(-1)![0].blocks.map((b: { id: string }) => b.id)).toEqual(['p']);
  });

  it("keys on an attachment's own Retry button are not hijacked by the void keydown path", () => {
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'v', type: 'attachment', name: 'f.png', status: 'error', inlines: [] }],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'v', offset: 0 },
      focus: { blockId: 'v', offset: 0 },
    });
    const retry = screen.getByRole('button', { name: /retry/i });
    expect(fireEvent.keyDown(retry, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(retry, { key: ' ' })).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('IME composition', () => {
    // The browser writes the composition into the DOM ahead of the model; mirror
    // that, then fire compositionend with the DOM caret at the composition's end.
    function compose(model: string, dom: string, caret: number, data: string, blocks?: RichDoc) {
      const onChange = vi.fn();
      renderEditor(
        <RichTextEditor
          value={
            blocks ?? {
              blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: model, marks: [] }] }],
            }
          }
          onChange={onChange}
        />,
      );
      const editor = screen.getByRole('textbox');
      const caretAt = { blockId: 'k', offset: caret };
      mockReadSelection.mockReturnValue({ anchor: caretAt, focus: caretAt });
      fireEvent.compositionStart(editor, { data: '' });
      // The browser writes the composition into the block's own text node.
      const el = editor.querySelector('[data-block-id="k"]')!;
      const textNode = Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE)!;
      textNode.textContent = dom;
      fireEvent.compositionEnd(editor, { data });
      const next: RichDoc | undefined = onChange.mock.calls.at(-1)?.[0];
      const k = (next ?? blocks)?.blocks.find((b) => b.id === 'k');
      return next ? k!.inlines.map((r) => r.text).join('') : '(no change)';
    }

    it('mid-text insert keeps the following text', () => {
      expect(compose('Assign', 'Ass日本ign', 5, '日本')).toBe('Ass日本ign');
    });
    it('repeated characters: the change is placed at the composition start, not after the run', () => {
      function Harness() {
        const [doc, setDoc] = useState<RichDoc>({
          blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'ab', marks: [] }] }],
        });
        return <RichTextEditor value={doc} onChange={setDoc} />;
      }
      renderEditor(<Harness />);
      const editor = screen.getByRole('textbox');
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'k', offset: 1 },
        focus: { blockId: 'k', offset: 1 },
      });
      fireEvent.compositionStart(editor, { data: '' });
      editor.querySelector('p')!.firstChild!.textContent = 'abb';
      fireEvent.compositionEnd(editor, { data: 'b' });
      expect(editor.textContent).toBe('abb');
      // Caret lands right after the composed "b" (offset 2), not at the run's end.
      expect(document.getSelection()!.anchorOffset).toBe(2);
    });
    it('composing over a selection replaces exactly the selection', () => {
      expect(compose('abcdef', 'abXef', 3, 'X')).toBe('abXef');
    });
    it('composing over a selection with text equal to what follows keeps the caret after it', () => {
      // Select "cd" in "abcdef" and compose "d": the replaced span is exactly the
      // selection, so the caret lands after the new "d" (offset 3), not at 2.
      function Harness() {
        const [doc, setDoc] = useState<RichDoc>({
          blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'abcdef', marks: [] }] }],
        });
        return <RichTextEditor value={doc} onChange={setDoc} />;
      }
      renderEditor(<Harness />);
      const editor = screen.getByRole('textbox');
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'k', offset: 2 },
        focus: { blockId: 'k', offset: 4 },
      });
      fireEvent.compositionStart(editor, { data: '' });
      editor.querySelector('p')!.firstChild!.textContent = 'abdef';
      fireEvent.compositionEnd(editor, { data: 'd' });
      expect(editor.textContent).toBe('abdef');
      expect(document.getSelection()!.anchorOffset).toBe(3);
    });
    it('recomposing an existing word (Android Gboard) replaces the word, not duplicates it', () => {
      expect(compose('Hel', 'Hello', 5, 'Hello')).toBe('Hello');
    });
    it('a composition committed unchanged with the caret mid-word is a no-op', () => {
      // Gboard composes the tapped word "Hello" with the caret after "Hel".
      expect(compose('Say Hello', 'Say Hello', 7, 'Hello')).toBe('(no change)');
    });
    it('an IME erasing a recomposed word (Gboard backspace) deletes it from the model', () => {
      expect(compose('Hi Bob', 'Hi ', 3, '')).toBe('Hi ');
    });
    it('a parent list item ignores its nested child items when diffing', () => {
      const doc: RichDoc = {
        blocks: [
          { id: 'k', type: 'bullet_item', depth: 0, inlines: [{ text: 'Hel', marks: [] }] },
          { id: 'c', type: 'bullet_item', depth: 1, inlines: [{ text: 'child', marks: [] }] },
        ],
      };
      expect(compose('Hel', 'Hello', 5, 'Hello', doc)).toBe('Hello');
    });
    it('an atomic widget in the block keeps model offsets aligned', () => {
      const doc: RichDoc = {
        blocks: [
          {
            id: 'k',
            type: 'paragraph',
            inlines: [
              { text: 'https://t/1', marks: [{ type: 'link', href: 'https://t/1' }] },
              { text: ' ab', marks: [] },
            ],
          },
        ],
      };
      const onChange = vi.fn();
      renderEditor(<RichTextEditor value={doc} onChange={onChange} renderLink={() => <b>#1</b>} />);
      const editor = screen.getByRole('textbox');
      const caretAt = { blockId: 'k', offset: 12 };
      mockReadSelection.mockReturnValue({ anchor: caretAt, focus: caretAt });
      fireEvent.compositionStart(editor, { data: '' });
      const tail = editor.querySelector('p')!.lastChild!;
      tail.textContent = ' a日b';
      fireEvent.compositionEnd(editor, { data: '日' });
      const next: RichDoc = onChange.mock.calls.at(-1)![0];
      expect(next.blocks[0].inlines.map((r) => r.text).join('')).toBe('https://t/1 a日b');
    });
    it('composing over a selection spanning two blocks deletes the selection', () => {
      const onChange = vi.fn();
      renderEditor(
        <RichTextEditor
          value={{
            blocks: [
              { id: 'a', type: 'paragraph', inlines: [{ text: 'abcd', marks: [] }] },
              { id: 'b', type: 'paragraph', inlines: [{ text: 'efgh', marks: [] }] },
            ],
          }}
          onChange={onChange}
        />,
      );
      const editor = screen.getByRole('textbox');
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'a', offset: 2 },
        focus: { blockId: 'b', offset: 2 },
      });
      fireEvent.compositionStart(editor, { data: '' });
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'a', offset: 3 },
        focus: { blockId: 'a', offset: 3 },
      });
      fireEvent.compositionEnd(editor, { data: 'X' });
      const next: RichDoc = onChange.mock.calls.at(-1)![0];
      expect(next.blocks.map((b) => b.inlines.map((r) => r.text).join(''))).toEqual(['abXgh']);
    });
  });

  it('a mark staged with ⌘B does not leak to a different caret (no toolbar)', () => {
    // Keyboard-only editor: no toolbar, so the selectionchange cleanup never runs —
    // the typing path itself must drop marks staged at a different point.
    const onChange = vi.fn();
    const doc: RichDoc = {
      blocks: [
        { id: 'a', type: 'paragraph', inlines: [{ text: 'one', marks: [] }] },
        { id: 'b', type: 'paragraph', inlines: [{ text: 'two', marks: [] }] },
      ],
    };
    renderEditor(<RichTextEditor value={doc} onChange={onChange} />);
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'a', offset: 3 },
      focus: { blockId: 'a', offset: 3 },
    });
    fireEvent.keyDown(editor, { key: 'b', code: 'KeyB', ctrlKey: true });
    // Caret moves to the end of the second block, then a character is typed.
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'b', offset: 3 },
      focus: { blockId: 'b', offset: 3 },
    });
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: 'x' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    const next: RichDoc = onChange.mock.calls.at(-1)![0];
    expect(next.blocks[1].inlines).toEqual([{ text: 'twox', marks: [] }]);
  });

  it('staging a color at a collapsed caret colors the next typed character', async () => {
    const user = userEvent.setup();
    // Collapsed caret at the end of 'hi ' (offset 3) — no selection, so the pick stages
    // a PENDING color that the next keystroke must realize.
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 3 },
      focus: { blockId: 'k', offset: 3 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi ', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    // Open the Text-color menu and pick the red badge.
    await user.click(screen.getByRole('button', { name: 'Text color' }));
    await user.click(await screen.findByRole('button', { name: 'Red' }));
    // Type a character via the same beforeinput path the editor uses.
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: 'x' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    await waitFor(() => {
      const span = screen.getByRole('textbox', { name: 'Rich text editor' }).querySelector('span');
      expect(span?.textContent).toBe('x');
      expect(span?.style.color).toBe('var(--color-danger)');
    });
  });

  it('Emoji insert uses lastSelectionRef when live selection is null (search-box focus path)', async () => {
    const user = userEvent.setup();
    // Start with a valid selection so the selectionchange handler captures it
    // into lastSelectionRef, then simulate the caret being stolen by the search box.
    const validRange: Range = {
      anchor: { blockId: 'k', offset: 3 },
      focus: { blockId: 'k', offset: 3 },
    };
    mockReadSelection.mockReturnValue(validRange);
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi ', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    // Fire a selectionchange so the component's handler runs and captures the
    // non-null selection into lastSelectionRef.
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    // Now simulate focus moving to the emoji search box: live selection becomes null.
    mockReadSelection.mockReturnValue(null);
    await user.click(screen.getByRole('button', { name: 'Emoji' }));
    const listbox = await screen.findByRole('listbox');
    const firstEmoji = within(listbox).getAllByRole('option')[0];
    const glyph = firstEmoji.textContent!.trim();
    await user.click(firstEmoji);
    // The emoji must still land in the editor even though live readSelection returns null.
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: 'Rich text editor' }).textContent).toContain(
        glyph,
      );
    });
  });

  it('Emoji insert refocuses the editor after the pick', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 3 },
      focus: { blockId: 'k', offset: 3 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi ', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Emoji' }));
    const listbox = await screen.findByRole('listbox');
    const firstEmoji = within(listbox).getAllByRole('option')[0];
    await user.click(firstEmoji);
    // After picking, the editor textbox should have focus so the user can keep typing.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('textbox', { name: 'Rich text editor' }),
      );
    });
  });
});

describe('RichTextEditor paste', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  it('rich-HTML paste inserts formatted content', async () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt: Event & { clipboardData?: unknown } = new Event('paste', {
      bubbles: true,
      cancelable: true,
    });
    (evt as { clipboardData: unknown }).clipboardData = {
      getData: (t: string) => (t === 'text/html' ? '<p>a <strong>bold</strong></p>' : ''),
    };
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(await screen.findByText('bold')).toBeInTheDocument();
    expect(screen.getByText('bold').closest('strong')).not.toBeNull();
  });

  it('readOnly editor ignores HTML paste (onChange does not fire)', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    const onChange = vi.fn();
    render(
      <I18nProvider locale="en">
        <RichTextEditor value={docFromText('x')} onChange={onChange} readOnly />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt: Event & { clipboardData?: unknown } = new Event('paste', {
      bubbles: true,
      cancelable: true,
    });
    (evt as { clipboardData: unknown }).clipboardData = {
      getData: (t: string) => (t === 'text/html' ? '<p>injected</p>' : ''),
    };
    editor.dispatchEvent(evt);
    expect(onChange).not.toHaveBeenCalled();
    expect(evt.defaultPrevented).toBe(false);
  });

  it('plain-text-only paste does not preventDefault (falls through to beforeinput)', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt: Event & { clipboardData?: unknown } = new Event('paste', {
      bubbles: true,
      cancelable: true,
    });
    (evt as { clipboardData: unknown }).clipboardData = {
      getData: (t: string) => (t === 'text/plain' ? 'hello' : ''),
    };
    editor.dispatchEvent(evt);
    // No HTML → handler returns without preventing default.
    expect(evt.defaultPrevented).toBe(false);
  });
});

describe('RichTextEditor input rules', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  function typeSpace(editor: HTMLElement) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: ' ' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }

  function renderWith(text: string) {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: text.length },
      focus: { blockId: 'k', offset: text.length },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    return screen.getByRole('textbox', { name: 'Rich text editor' });
  }

  it('"# " converts the paragraph to a heading (space consumed)', () => {
    const editor = renderWith('#');
    const evt = typeSpace(editor);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(evt.defaultPrevented).toBe(true);
  });

  it('"- " converts to a bullet list', () => {
    const editor = renderWith('-');
    typeSpace(editor);
    expect(screen.getByRole('listitem')).toBeInTheDocument();
  });

  it('"> " converts to a blockquote', () => {
    const editor = renderWith('>');
    typeSpace(editor);
    expect(editor.querySelector('blockquote')).not.toBeNull();
  });

  it('keeps trailing content when converting a marker with text after it', () => {
    // "#foo" with the caret right after the "#" → heading "foo".
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 1 },
      focus: { blockId: 'k', offset: 1 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '#foo', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    typeSpace(editor);
    expect(screen.getByRole('heading', { level: 1, name: 'foo' })).toBeInTheDocument();
  });

  it('a space after non-marker text does not convert (inserts the space)', () => {
    const editor = renderWith('x');
    const evt = typeSpace(editor);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(editor.querySelector('blockquote')).toBeNull();
    expect(evt.defaultPrevented).toBe(true);
    // textContent (NOT toHaveTextContent, which trims) — the space must survive.
    expect(editor.textContent).toBe('x ');
  });

  it('a converted block is a single undo step (⌘Z reverts the conversion)', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 1 },
      focus: { blockId: 'k', offset: 1 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '#', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    typeSpace(editor);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(editor).toHaveTextContent('#');
  });
});

describe('RichTextEditor undo/redo', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });

  it('records an edit and undoes it via the toolbar', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 2 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('strong')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('strong')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled();
  });

  it('clears history when value is replaced externally', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 2 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
      });
      return (
        <div>
          <button
            onClick={() =>
              setDoc({
                blocks: [{ id: 'z', type: 'paragraph', inlines: [{ text: 'new', marks: [] }] }],
              })
            }
          >
            replace
          </button>
          <RichTextEditor value={doc} onChange={setDoc} toolbar />
        </div>
      );
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'replace' }));
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('⌘Z undoes even with no live selection (caret lost)', async () => {
    const user = userEvent.setup();
    // Build one undo step (the edit needs a range).
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 2 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} toolbar />;
    }
    render(
      <I18nProvider locale="en">
        <Harness />
      </I18nProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('strong')).toBeInTheDocument();
    // Now the caret is gone — undo must still work (it needs no selection).
    mockReadSelection.mockReturnValue(null);
    screen.getByRole('textbox', { name: 'Rich text editor' }).focus();
    await user.keyboard('{Meta>}z{/Meta}');
    expect(screen.queryByRole('strong')).not.toBeInTheDocument();
  });
});

describe('RichTextEditor mentions', () => {
  beforeEach(() => mockReadSelection.mockReset());

  const usersQuery = (q: string) =>
    Promise.resolve(
      [
        { id: 'u1', label: 'Alice' },
        { id: 'u2', label: 'Aaron' },
      ].filter((u) => u.label.toLowerCase().includes(q.toLowerCase())),
    );

  it('does not open a menu when the mentions prop is absent', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 3 },
      focus: { blockId: 'k', offset: 3 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi @', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens the menu for a trigger context and inserts a chip on Enter', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 5 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi @a', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} mentions={{ onQuery: usersQuery }} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(await screen.findByText('Alice')).toBeInTheDocument();
    box.focus();
    await user.keyboard('{Enter}');
    // chip inserted: a data-mention span with the active item
    await waitFor(() =>
      expect(box.querySelector('[data-mention-id="u1"]')?.textContent).toBe('@Alice'),
    );
  });

  it('exposes combobox ARIA on the textbox when the menu is open', async () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 5 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi @a', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} mentions={{ onQuery: usersQuery }} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    const listbox = await screen.findByRole('listbox');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-controls', listbox.getAttribute('id')!);
    expect(box).toHaveAttribute('aria-autocomplete', 'list');
    await waitFor(() => expect(box.getAttribute('aria-activedescendant')).toBeTruthy());
  });

  it('Escape closes the menu without inserting', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 5 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hi @a', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} mentions={{ onQuery: usersQuery }} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    await screen.findByRole('listbox');
    box.focus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(box.querySelector('[data-mention-id]')).toBeNull();
  });
});

describe('RichTextEditor autolink', () => {
  beforeEach(() => mockReadSelection.mockReset());

  function typeSpaceAt(editor: HTMLElement) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: ' ' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }

  function pasteEvent(data: Record<string, string>) {
    const evt: Event & { clipboardData?: unknown } = new Event('paste', {
      bubbles: true,
      cancelable: true,
    });
    (evt as { clipboardData: unknown }).clipboardData = {
      getData: (t: string) => data[t] ?? '',
    };
    return evt;
  }

  it('typing a space after a URL links it (and inserts the space)', () => {
    const text = 'see https://a.com';
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: text.length },
      focus: { blockId: 'k', offset: text.length },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = typeSpaceAt(box);
    expect(evt.defaultPrevented).toBe(true);
    const a = box.querySelector('a');
    expect(a).not.toBeNull();
    expect(a?.getAttribute('href')).toBe('https://a.com');
    // The space was inserted after the link.
    expect(box.textContent).toBe('see https://a.com ');
  });

  it('autolink={false} disables the type rule (no link, space still inserted)', () => {
    const text = 'see https://a.com';
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: text.length },
      focus: { blockId: 'k', offset: text.length },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} autolink={false} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    typeSpaceAt(box);
    expect(box.querySelector('a')).toBeNull();
    expect(box.textContent).toBe('see https://a.com ');
  });

  it('pasting a plain-text URL over a selection links the selection', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 5 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'hello', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = pasteEvent({ 'text/plain': 'https://a.com' });
    act(() => {
      box.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
    const a = box.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://a.com');
    // The selected text "hello" is preserved as the link's display text.
    expect(a?.textContent).toBe('hello');
  });

  it('pasting text containing a URL at a collapsed caret linkifies it', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = pasteEvent({ 'text/plain': 'go https://a.com now' });
    act(() => {
      box.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
    const a = box.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://a.com');
    expect(box.textContent).toBe('go https://a.com now');
  });

  it('plain-text paste with NO url does not preventDefault (falls through)', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = pasteEvent({ 'text/plain': 'just words' });
    act(() => {
      box.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(false);
  });

  it('autolink={false} disables plain-text paste linkifying (falls through)', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 0 },
      focus: { blockId: 'k', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} autolink={false} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const evt = pasteEvent({ 'text/plain': 'https://a.com' });
    act(() => {
      box.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(false);
  });
});

describe('RichTextEditor renderLink', () => {
  beforeEach(() => mockReadSelection.mockReset());

  const chip: React.ComponentProps<typeof RichTextEditor>['renderLink'] = ({ href }, fallback) =>
    href.startsWith('https://chip') ? <span data-chip>{href}</span> : fallback;

  it('renders a resolved link as a non-editable atomic [data-rich-link] chip', () => {
    mockReadSelection.mockReturnValue(null);
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'k',
            type: 'paragraph',
            inlines: [{ text: 'task', marks: [{ type: 'link', href: 'https://chip/1' }] }],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} renderLink={chip} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const widget = box.querySelector('[data-rich-link]');
    expect(widget).not.toBeNull();
    expect(widget?.getAttribute('contenteditable')).toBe('false');
    expect(widget?.querySelector('[data-chip]')).not.toBeNull();
  });

  it('a declined link (renderLink returns fallback) stays a plain editable anchor', () => {
    mockReadSelection.mockReturnValue(null);
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'k',
            type: 'paragraph',
            inlines: [{ text: 'ext', marks: [{ type: 'link', href: 'https://other.com' }] }],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} renderLink={chip} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    expect(box.querySelector('[data-rich-link]')).toBeNull();
    expect(box.querySelector('a')).not.toBeNull();
  });

  it('Backspace just after a resolved chip deletes the whole link atomically', () => {
    // "go " (3) + linked chip "https://chip/1" (14) → caret at offset 17 (end).
    const href = 'https://chip/1';
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'k', offset: 3 + href.length },
      focus: { blockId: 'k', offset: 3 + href.length },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'k',
            type: 'paragraph',
            inlines: [
              { text: 'go ', marks: [] },
              { text: href, marks: [{ type: 'link', href }] },
            ],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} renderLink={chip} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    expect(box.querySelector('[data-rich-link]')).not.toBeNull();
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'deleteContentBackward' });
    Object.defineProperty(evt, 'data', { value: null });
    act(() => {
      box.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
    // The whole chip is gone; only "go " remains.
    expect(box.querySelector('[data-rich-link]')).toBeNull();
    expect(box.textContent).toBe('go ');
  });
});

describe('RichTextEditor renderMention', () => {
  beforeEach(() => mockReadSelection.mockReset());

  it('renders a substituted mention as a non-editable atomic [data-rich-mention] chip', () => {
    mockReadSelection.mockReturnValue(null);
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'k',
            type: 'paragraph',
            inlines: [{ text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice' }] }],
          },
        ],
      });
      return (
        <RichTextEditor
          value={doc}
          onChange={setDoc}
          renderMention={({ label }) => <button data-chip>{label}</button>}
        />
      );
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Rich text editor' });
    const widget = box.querySelector('[data-rich-mention]');
    expect(widget).not.toBeNull();
    expect(widget?.getAttribute('contenteditable')).toBe('false');
    expect(widget?.querySelector('[data-chip]')?.textContent).toBe('Alice');
  });
});

describe('blockControls', () => {
  function Controlled(props: { blockControls?: boolean; readOnly?: boolean }) {
    const [doc, setDoc] = useState(docFromText('one\ntwo\nthree'));
    return <RichTextEditor value={doc} onChange={setDoc} {...props} />;
  }

  it('is absent by default', () => {
    render(
      <I18nProvider locale="en">
        <Controlled />
      </I18nProvider>,
    );
    expect(screen.queryByRole('button', { name: 'Block actions' })).toBeNull();
  });

  it('hovering a block reveals its gutter', async () => {
    render(
      <I18nProvider locale="en">
        <Controlled blockControls />
      </I18nProvider>,
    );
    const block = document.querySelector('[data-block-id]') as HTMLElement;
    await userEvent.hover(block);
    expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
  });

  it('＋ inserts an empty paragraph below', async () => {
    render(
      <I18nProvider locale="en">
        <Controlled blockControls />
      </I18nProvider>,
    );
    const block = document.querySelector('[data-block-id]') as HTMLElement;
    await userEvent.hover(block);
    const before = document.querySelectorAll('[data-block-id]').length;
    await userEvent.click(screen.getByRole('button', { name: 'Insert block below' }));
    expect(document.querySelectorAll('[data-block-id]').length).toBe(before + 1);
  });

  it('readOnly suppresses the gutter', async () => {
    render(
      <I18nProvider locale="en">
        <Controlled blockControls readOnly />
      </I18nProvider>,
    );
    const block = document.querySelector('[data-block-id]') as HTMLElement;
    await userEvent.hover(block);
    expect(screen.queryByRole('button', { name: 'Block actions' })).toBeNull();
  });

  it('⌘⇧↓ moves the caret block down (subtree-aware, via commit)', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'a', offset: 0 },
      focus: { blockId: 'a', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 'a', type: 'paragraph', inlines: [{ text: 'AAA', marks: [] }] },
          { id: 'b', type: 'paragraph', inlines: [{ text: 'BBB', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls />;
    }
    renderEditor(<Harness />);
    screen.getByRole('textbox').focus();
    await user.keyboard('{Meta>}{Shift>}{ArrowDown}{/Shift}{/Meta}');
    const order = Array.from(document.querySelectorAll('[data-block-id]')).map((el) =>
      el.getAttribute('data-block-id'),
    );
    expect(order).toEqual(['b', 'a']);
  });

  it('block menu Turn into a list is idempotent (SET, not toggle)', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider locale="en">
        <Controlled blockControls />
      </I18nProvider>,
    );
    const turnIntoBullet = async (el: HTMLElement) => {
      await user.hover(el);
      await user.click(screen.getByRole('button', { name: 'Block actions' }));
      await user.click(screen.getByRole('menuitem', { name: /turn into/i }));
      await user.click(await screen.findByRole('menuitem', { name: 'Bullet list' }));
    };
    await turnIntoBullet(document.querySelector('[data-block-id]') as HTMLElement);
    expect(document.querySelector('li[data-block-id]')).toBeTruthy();
    // Choosing the SAME type again must keep it a list — the old toggle bug
    // reverted it to a paragraph.
    await turnIntoBullet(document.querySelector('li[data-block-id]') as HTMLElement);
    expect(document.querySelector('li[data-block-id]')).toBeTruthy();
  });

  it('block menu Text color submenu colors the whole block text', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider locale="en">
        <Controlled blockControls />
      </I18nProvider>,
    );
    const block = document.querySelector('[data-block-id]') as HTMLElement;
    await user.hover(block);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Text color' }));
    // Pick the red badge → whole block wrapped red.
    await user.click(await screen.findByRole('button', { name: 'Red' }));
    await waitFor(() => {
      const span = (document.querySelector('[data-block-id]') as HTMLElement).querySelector('span');
      expect(span?.textContent).toBe('one');
      expect(span?.style.color).toBe('var(--color-danger)');
    });
  });

  it('⌘D duplicates the caret block (via commit)', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'a', offset: 0 },
      focus: { blockId: 'a', offset: 0 },
    });
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'a', type: 'paragraph', inlines: [{ text: 'AAA', marks: [] }] }],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls />;
    }
    renderEditor(<Harness />);
    screen.getByRole('textbox').focus();
    await user.keyboard('{Meta>}d{/Meta}');
    expect(document.querySelectorAll('[data-block-id]').length).toBe(2);
  });

  it('open menu acts on its block even after hovering another (no hover steal)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          { id: 'a', type: 'paragraph', inlines: [{ text: 'AAA', marks: [] }] },
          { id: 'b', type: 'paragraph', inlines: [{ text: 'BBB', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls />;
    }
    renderEditor(<Harness />);
    const [blockA, blockB] = Array.from(
      document.querySelectorAll('[data-block-id]'),
    ) as HTMLElement[];
    // Open the menu on block A…
    await user.hover(blockA);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    // …then hover block B before choosing Delete.
    await user.hover(blockB);
    // While the menu is open, leaving the editor must NOT clear the active block —
    // the menu's actions stay bound to block A (onLeave is guarded by blockMenuOpenRef).
    fireEvent.mouseLeave(screen.getByRole('textbox').parentElement as HTMLElement);
    await user.click(await screen.findByRole('menuitem', { name: /delete/i }));
    // Block A must be the one removed, leaving B.
    const remaining = Array.from(document.querySelectorAll('[data-block-id]'));
    expect(remaining).toHaveLength(1);
    expect(remaining[0].textContent).toBe('BBB');
  });

  it('block menu Duplicate routes through commit (block count grows)', async () => {
    const user = userEvent.setup();
    render(
      <I18nProvider locale="en">
        <Controlled blockControls />
      </I18nProvider>,
    );
    const block = document.querySelector('[data-block-id]') as HTMLElement;
    await user.hover(block);
    const before = document.querySelectorAll('[data-block-id]').length;
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: /duplicate/i }));
    expect(document.querySelectorAll('[data-block-id]').length).toBe(before + 1);
  });

  describe('hover zone', () => {
    // The shell is the editable's parent when blockControls is on (editable is a
    // direct child of .shell). mouseleave doesn't bubble, so we dispatch it on the shell.
    function shellOf(): HTMLElement {
      return screen.getByRole('textbox').parentElement as HTMLElement;
    }

    it('keeps the gutter when the pointer moves from the block onto the gutter', async () => {
      render(
        <I18nProvider locale="en">
          <Controlled blockControls />
        </I18nProvider>,
      );
      const block = document.querySelector('[data-block-id]') as HTMLElement;
      await userEvent.hover(block);
      const actions = screen.getByRole('button', { name: 'Block actions' });
      // Moving onto a gutter button (resolves to no block id) must NOT clear the gutter.
      fireEvent.mouseOver(actions);
      expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
    });

    it('reveals the row controls when hovering the gutter column (resolved by pointer height)', async () => {
      render(
        <I18nProvider locale="en">
          <Controlled blockControls />
        </I18nProvider>,
      );
      const textbox = screen.getByRole('textbox');
      const blocks = Array.from(textbox.querySelectorAll('[data-block-id]')) as HTMLElement[];
      const stub = (el: HTMLElement, top: number) =>
        (el.getBoundingClientRect = () =>
          ({
            top,
            bottom: top + 20,
            left: 0,
            right: 200,
            width: 200,
            height: 20,
            x: 0,
            y: top,
          }) as DOMRect);
      stub(blocks[0], 0);
      stub(blocks[1], 100);
      stub(blocks[2], 200);
      // Pointer over the gutter/padding column (target is the editable itself — no
      // block element under it) at the SECOND block's height. The controls should
      // appear for THAT block, resolved by the pointer's vertical position.
      fireEvent.mouseMove(textbox, { clientY: 110 });
      // The gutter-column hover resolution is rAF-throttled, so the update lands a
      // frame later — await it rather than asserting synchronously.
      await waitFor(() => {
        const gutter = screen
          .getByRole('button', { name: 'Insert block below' })
          .closest('[contenteditable="false"]') as HTMLElement;
        expect(gutter.style.top).toBe('100px');
      });
    });

    it('hides the gutter when the pointer leaves the editor (no caret)', async () => {
      render(
        <I18nProvider locale="en">
          <Controlled blockControls />
        </I18nProvider>,
      );
      const block = document.querySelector('[data-block-id]') as HTMLElement;
      await userEvent.hover(block);
      expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
      fireEvent.mouseLeave(shellOf());
      expect(screen.queryByRole('button', { name: 'Block actions' })).toBeNull();
    });

    it('keeps a caret-driven gutter after the pointer leaves (caret fallback)', async () => {
      render(
        <I18nProvider locale="en">
          <Controlled blockControls />
        </I18nProvider>,
      );
      const block = document.querySelector('[data-block-id]') as HTMLElement;
      // Put a real caret inside the block, then notify the editor.
      const sel = document.getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(block);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      fireEvent(document, new Event('selectionchange'));
      // Hover then leave: the gutter must remain, resolved from the caret block.
      await userEvent.hover(block);
      fireEvent.mouseLeave(shellOf());
      expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
    });
  });
});

describe('upload', () => {
  function up(over: Partial<UploadConfig> = {}): UploadConfig {
    return {
      onUpload: vi.fn().mockResolvedValue({ url: 'http://u/p.png', mime: 'image/png' }),
      ...over,
    };
  }
  function firstBlockId() {
    return document.querySelector('[data-block-id]')!.getAttribute('data-block-id')!;
  }
  // jsdom's DataTransfer/file support is limited — assign a minimal clipboardData
  // shim directly on the event (files + a no-op getData so the HTML/URL paste
  // branches see no text and fall through to the file branch).
  function pasteFile(box: HTMLElement, file: File) {
    const ev = new Event('paste', { bubbles: true, cancelable: true }) as unknown as ClipboardEvent;
    Object.defineProperty(ev, 'clipboardData', {
      value: { files: [file], getData: () => '' },
    });
    box.dispatchEvent(ev);
  }

  it('pasting a file inserts an attachment and calls onUpload', async () => {
    const cfg = up();
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} upload={cfg} />;
    }
    renderEditor(<Harness />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: firstBlockId(), offset: 0 },
      focus: { blockId: firstBlockId(), offset: 0 },
    });
    const box = screen.getByRole('textbox');
    pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
    await waitFor(() => expect(cfg.onUpload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('figure[data-block-id]')).toBeTruthy());
  });

  it.each(['in another paragraph', 'outside the editor'])(
    'a rejected void delete never moves the caret when an upload later settles (%s)',
    async (where) => {
      let settle!: (v: { url: string; mime: string }) => void;
      const cfg = up({
        onUpload: vi.fn(() => new Promise<{ url: string; mime: string }>((r) => (settle = r))),
      });
      let accept = true;
      function Harness() {
        const [doc, setDoc] = useState<RichDoc>({
          blocks: [
            { id: 't', type: 'paragraph', inlines: [{ text: 'ok', marks: [] }] },
            { id: 'v', type: 'attachment', name: 'f.png', status: 'ready', inlines: [] },
            { id: 'e', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
          ],
        });
        return <RichTextEditor value={doc} onChange={(d) => accept && setDoc(d)} upload={cfg} />;
      }
      renderEditor(<Harness />);
      const box = screen.getByRole('textbox');
      // 1. Paste a file into "ok" — its upload stays in flight.
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 't', offset: 2 },
        focus: { blockId: 't', offset: 2 },
      });
      pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
      await waitFor(() => expect(cfg.onUpload).toHaveBeenCalledTimes(1));
      // 2. Delete after image v (removing the empty line) — the parent REJECTS it.
      accept = false;
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'v', offset: 0 },
        focus: { blockId: 'v', offset: 0 },
      });
      const r = document.createRange();
      r.setStartAfter(box.querySelector('[data-block-id="v"]')!);
      r.collapse(true);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(r);
      const del = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(del, 'inputType', { value: 'deleteContentForward' });
      act(() => {
        box.dispatchEvent(del);
      });
      // 3. The user clicks into "ok" (or out of the editor); then the upload
      //    settles (a silent commit).
      accept = true;
      if (where === 'outside the editor') {
        document.getSelection()!.collapse(document.body, 0);
        mockReadSelection.mockReturnValue(null);
      } else {
        // DOM caret at 2 while readSelection reports 1: the settle re-pinning the
        // caret it read (and not having it wiped by reconcile) shows as offset 1.
        act(() => box.focus()); // clicked in: the settle re-pins only into a focused editable
        document.getSelection()!.collapse(box.querySelector('[data-block-id="t"]')!.firstChild!, 2);
        mockReadSelection.mockReturnValue({
          anchor: { blockId: 't', offset: 1 },
          focus: { blockId: 't', offset: 1 },
        });
      }
      await act(async () => {
        settle({ url: 'http://u/p.png', mime: 'image/png' });
      });
      // The stale marker from the rejected delete must not pull the caret into v...
      const v = box.querySelector('[data-block-id="v"]')!;
      expect(v.contains(document.getSelection()!.anchorNode)).toBe(false);
      // ...and the settle must not build on the rejected doc (empty line "e" stays).
      expect(box.querySelector('[data-block-id="e"]')).not.toBeNull();
      if (where !== 'outside the editor') expect(document.getSelection()!.anchorOffset).toBe(1);
    },
  );

  it('announces a failed upload in a live region outside the textbox (#643)', async () => {
    const cfg: UploadConfig = {
      onUpload: vi.fn().mockRejectedValue(new UploadError('Max 5 MB.')),
    };
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} upload={cfg} />;
    }
    renderEditor(<Harness />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: firstBlockId(), offset: 0 },
      focus: { blockId: firstBlockId(), offset: 0 },
    });
    const box = screen.getByRole('textbox');
    const region = screen.getByRole('status');
    expect(region).toHaveTextContent('');
    expect(box).not.toContainElement(region);
    pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
    await waitFor(() => expect(region).toHaveTextContent('Upload failed: p.png. Max 5 MB.'));
  });

  it('no upload config → file paste is ignored (no attachment)', () => {
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
    expect(document.querySelector('figure[data-block-id]')).toBeNull();
  });

  it('the picker input survives the auto toolbar unmounting on blur', async () => {
    // A native file dialog blurs the editable, and on an empty doc `toolbar="auto"`
    // then unmounts the bar. When the input lived INSIDE the bar it was detached
    // mid-pick, so the `change` never reached React and the file vanished silently.
    const cfg = up();
    function Harness() {
      const [doc, setDoc] = useState(emptyDoc());
      return <RichTextEditor value={doc} onChange={setDoc} toolbar="auto" upload={cfg} />;
    }
    renderEditor(<Harness />);
    // This describe has no readSelection reset of its own; a range left by an
    // earlier test names a block that no longer exists, and the insert would
    // no-op on the stale caret rather than exercising the picker.
    mockReadSelection.mockReset();
    const box = screen.getByRole('textbox');
    fireEvent.focus(box);
    expect(screen.getByRole('button', { name: 'Add file' })).toBeInTheDocument();

    fireEvent.blur(box);
    expect(screen.queryByRole('button', { name: 'Add file' })).toBeNull(); // bar is gone…
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    expect(input?.isConnected).toBe(true); // …the input is not

    // The dialog's own delivery: files land on the input, then `change` fires.
    // (`user.upload` clicks first, which a `display:none` input never receives.)
    const file = new File(['x'], 'p.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
    await waitFor(() => expect(cfg.onUpload).toHaveBeenCalledTimes(1));
  });

  it('toolbar shows an upload button only when upload is set', () => {
    function Harness({ withUpload }: { withUpload: boolean }) {
      const [doc, setDoc] = useState(docFromText('hi'));
      return (
        <RichTextEditor
          value={doc}
          onChange={setDoc}
          toolbar
          upload={withUpload ? up() : undefined}
        />
      );
    }
    const { rerender } = renderEditor(<Harness withUpload={false} />);
    expect(screen.queryByRole('button', { name: 'Add file' })).toBeNull();
    rerender(
      <I18nProvider locale="en">
        <Harness withUpload />
      </I18nProvider>,
    );
    expect(screen.getByRole('button', { name: 'Add file' })).toBeInTheDocument();
  });

  it('readOnly suppresses file-paste upload', () => {
    const cfg = up();
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} upload={cfg} readOnly />;
    }
    renderEditor(<Harness />);
    const box = screen.getByRole('textbox');
    pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
    expect(cfg.onUpload).not.toHaveBeenCalled();
  });

  it('an upload settle does NOT wipe the undo stack (history preserved)', async () => {
    const cfg = up();
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} toolbar upload={cfg} />;
    }
    renderEditor(<Harness />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: firstBlockId(), offset: 0 },
      focus: { blockId: firstBlockId(), offset: 0 },
    });
    const box = screen.getByRole('textbox');
    box.focus();
    pasteFile(box, new File(['x'], 'p.png', { type: 'image/png' }));
    // wait for the upload to settle (spinner → ready image)
    await waitFor(() => expect(cfg.onUpload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('figure[data-block-id]')).toBeTruthy());
    // The paste was one undo step; the settle must NOT have reset history.
    const undoBtn = screen.getByRole('button', { name: 'Undo' });
    expect(undoBtn).toBeEnabled();
    await userEvent.click(undoBtn);
    // Undo removes the attachment, returning to the pre-paste doc.
    expect(document.querySelector('figure[data-block-id]')).toBeNull();
  });

  it('concurrent multi-file settles both reach ready (no clobber)', async () => {
    const cfg = up({
      onUpload: vi.fn((f: File) =>
        Promise.resolve({ url: `http://u/${f.name}`, mime: 'image/png' }),
      ),
    });
    function Harness() {
      const [doc, setDoc] = useState(docFromText('hi'));
      return <RichTextEditor value={doc} onChange={setDoc} upload={cfg} />;
    }
    renderEditor(<Harness />);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: firstBlockId(), offset: 0 },
      focus: { blockId: firstBlockId(), offset: 0 },
    });
    const box = screen.getByRole('textbox');
    // Paste two files in one batch (Promise.resolve → both settle in one tick).
    const ev = new Event('paste', { bubbles: true, cancelable: true }) as unknown as ClipboardEvent;
    Object.defineProperty(ev, 'clipboardData', {
      value: {
        files: [
          new File(['a'], 'a.png', { type: 'image/png' }),
          new File(['b'], 'b.png', { type: 'image/png' }),
        ],
        getData: () => '',
      },
    });
    box.dispatchEvent(ev);
    await waitFor(() => expect(cfg.onUpload).toHaveBeenCalledTimes(2));
    // Both images must end up rendered (neither settle clobbered the other).
    await waitFor(() =>
      expect(document.querySelectorAll('figure[data-block-id] img')).toHaveLength(2),
    );
  });
});

describe('attachment config', () => {
  function up(): UploadConfig {
    return { onUpload: vi.fn().mockResolvedValue({ url: 'http://u/p.png', mime: 'image/png' }) };
  }
  function seeded(): RichDoc {
    return {
      blocks: [
        {
          id: 'img',
          type: 'attachment',
          status: 'ready',
          src: 'http://u/p.png',
          mime: 'image/png',
          name: 'p.png',
          alt: 'Chart',
          inlines: [],
        },
        { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
      ],
    };
  }
  it('the gutter Configure opens the popover; an alt edit lands in value', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(seeded());
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configure' }));
    const alt = await screen.findByLabelText('Alt text');
    await user.clear(alt);
    await user.type(alt, 'Updated');
    (alt as HTMLElement).blur();
    await waitFor(() =>
      expect(document.querySelector('figure[data-block-id="img"] img')).toHaveAttribute(
        'alt',
        'Updated',
      ),
    );
  });
  it('an alignment change lands in value (data-align on the figure)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(seeded());
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configure' }));
    await user.click(await screen.findByRole('button', { name: 'Align center' }));
    await waitFor(() =>
      expect(document.querySelector('figure[data-block-id="img"]')).toHaveAttribute(
        'data-align',
        'center',
      ),
    );
  });
  it('a width change sets the img width and clears height (aspect kept by the browser)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'img',
            type: 'attachment',
            status: 'ready',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            alt: 'Chart',
            width: 500,
            height: 300,
            inlines: [],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configure' }));
    const slider = await screen.findByRole('slider', { name: 'Width' });
    slider.focus();
    await user.keyboard('{ArrowLeft}'); // nudge the width down one step
    slider.blur(); // Slider fires onChangeEnd on blur after a keyboard change
    await waitFor(() => {
      const img = document.querySelector('figure[data-block-id="img"] img');
      expect(img).toHaveAttribute('width');
      expect(img).not.toHaveAttribute('height'); // cleared so the browser keeps aspect
    });
  });
  it('resizes live on a slider MOVE, before the drag ends (no blur)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'img',
            type: 'attachment',
            status: 'ready',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            alt: 'Chart',
            width: 500,
            height: 300,
            inlines: [],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configure' }));
    const slider = await screen.findByRole('slider', { name: 'Width' });
    slider.focus();
    await user.keyboard('{ArrowLeft}'); // a single move — deliberately NO blur / drag end
    // The model (and img) already reflect the move: before this change the width was
    // committed only on drag end, so the img would still read 500 here.
    await waitFor(() => {
      const img = document.querySelector('figure[data-block-id="img"] img');
      expect(img?.getAttribute('width')).not.toBe('500');
    });
  });
  it('Replace closes the config popover (does not reappear after the swap settles)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(seeded());
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configure' }));
    expect(await screen.findByLabelText('Alt text')).toBeInTheDocument();
    const fileInput = document.querySelector(
      'input[type="file"]:not([multiple])',
    ) as HTMLInputElement;
    await user.upload(fileInput, new File(['x'], 'new.png', { type: 'image/png' }));
    // popover is gone immediately (block flipped to uploading) and stays gone after settle
    await waitFor(() => expect(screen.queryByLabelText('Alt text')).toBeNull());
    await waitFor(() =>
      expect(document.querySelector('figure[data-block-id="img"] img')).toBeTruthy(),
    );
    expect(screen.queryByLabelText('Alt text')).toBeNull();
  });
  it('shows an image resize handle for a previewable image, not for a chip', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          // previewable image (safe http src → renders as <img>)
          {
            id: 'img',
            type: 'attachment',
            status: 'ready',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            inlines: [],
          },
          // an object-URL "upload" → blocked by safeHref → renders as a chip
          {
            id: 'chip',
            type: 'attachment',
            status: 'ready',
            src: 'blob:http://localhost/abc',
            mime: 'image/png',
            name: 'c.png',
            inlines: [],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    await user.hover(document.querySelector('figure[data-block-id="img"]') as HTMLElement);
    expect(await screen.findByTitle('Drag to resize')).toBeInTheDocument();
    // Hover the chip instead — no resize handle for a non-preview attachment.
    await user.hover(document.querySelector('figure[data-block-id="chip"]') as HTMLElement);
    await waitFor(() => expect(screen.queryByTitle('Drag to resize')).toBeNull());
  });

  it('shows the resize handle for a persisted image (attachment with no status)', async () => {
    // Regression #263: a persisted/imported attachment drops its transient `status`
    // on serialization. The hover resize handle (and the Configure popover) must still
    // appear for it — the gate mirrors the renderer's "ready-or-absent" (settled) rule,
    // not a stricter `status === 'ready'`, which silently disagreed on persisted docs.
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          // persisted image: NO `status` field, safe http src → renders as <figure><img>
          {
            id: 'img',
            type: 'attachment',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            width: 200,
            inlines: [],
          },
          { id: 'p', type: 'paragraph', inlines: [{ text: '', marks: [] }] },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} />;
    }
    renderEditor(<Harness />);
    await user.hover(document.querySelector('figure[data-block-id="img"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('[data-rte-resize-handle]')).toBeTruthy());
  });

  it('shows the resize handle on hover even when upload is off (decoupled from the slider)', async () => {
    // Behavior change: the handle used to require upload (so the keyboard Width slider
    // was its accessible fallback). It now shows for ANY previewable image on hover —
    // the slider remains the a11y path only where blockControls+upload are configured.
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'img',
            type: 'attachment',
            status: 'ready',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            inlines: [],
          },
        ],
      });
      return <RichTextEditor value={doc} onChange={setDoc} blockControls />; // no upload
    }
    renderEditor(<Harness />);
    await user.hover(document.querySelector('figure[data-block-id="img"]') as HTMLElement);
    expect(await screen.findByTitle('Drag to resize')).toBeInTheDocument();
  });

  it('shows the resize handle on hover in a toolbar-only editor (no blockControls/upload)', async () => {
    // A pasted image in a toolbar-only composer gets a handle too: it only needs an
    // editable editor with a shell to anchor in (toolbar provides the shell).
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [
          {
            id: 'img',
            type: 'attachment',
            status: 'ready',
            src: 'http://u/p.png',
            mime: 'image/png',
            name: 'p.png',
            inlines: [],
          },
          { id: 'p', type: 'paragraph', inlines: [{ text: 'hi', marks: [] }] },
        ],
      });
      return <RichTextEditor toolbar value={doc} onChange={setDoc} />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    expect(await screen.findByTitle('Drag to resize')).toBeInTheDocument();
    // Leaving the shell clears the hover → the handle goes away (when not dragging).
    fireEvent.mouseLeave(screen.getByRole('textbox').parentElement as HTMLElement);
    await waitFor(() => expect(screen.queryByTitle('Drag to resize')).toBeNull());
  });

  it('readOnly shows no Configure (the whole gutter is suppressed)', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(seeded());
      return <RichTextEditor value={doc} onChange={setDoc} blockControls upload={up()} readOnly />;
    }
    renderEditor(<Harness />);
    const fig = document.querySelector('figure[data-block-id="img"]') as HTMLElement;
    await user.hover(fig);
    // readOnly suppresses the gutter entirely → no ⠿ handle, hence no Configure.
    expect(screen.queryByRole('button', { name: 'Block actions' })).toBeNull();
  });
});

describe('toolbar="auto" — a popover must not take the bar down with it', () => {
  // Every popover in the bar steals focus from the editable when it opens. On an
  // empty doc that flipped `focused` false and unmounted the bar — destroying the
  // popover before it could paint, so the control read as "the bar just closes".
  // The bar reports any open popover up; this table is what keeps that list
  // honest, so a popover added later without registering fails here.
  it.each(['Text style', 'Emoji', 'Text color', 'Highlight'])(
    'the %s popover keeps the bar mounted while it is open',
    async (label) => {
      const user = userEvent.setup();
      function Harness() {
        const [doc, setDoc] = useState(emptyDoc());
        return <RichTextEditor value={doc} onChange={setDoc} toolbar="auto" />;
      }
      render(
        <I18nProvider locale="en">
          <Harness />
        </I18nProvider>,
      );
      const box = screen.getByRole('textbox');
      fireEvent.focus(box);
      await user.click(screen.getByRole('button', { name: label }));
      fireEvent.blur(box); // what opening the popover does in a real browser
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    },
  );
});

describe('RichTextEditor — empty aria-label', () => {
  it('falls back to the default name when aria-label is an empty string', () => {
    renderEditor(<RichTextEditor value={emptyDoc()} onChange={() => {}} aria-label="" />);
    expect(screen.getByRole('textbox')).toHaveAccessibleName('Rich text editor');
  });
});

describe('RichTextEditor in Field (#568)', () => {
  it('invalid/required become aria-invalid/aria-required on the textbox', () => {
    const { container } = renderEditor(
      <Field label="Notes" error="Required" required>
        <RichTextEditor value={emptyDoc()} onChange={() => {}} />
      </Field>,
    );
    const box = screen.getByRole('textbox');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box).toHaveAttribute('aria-required', 'true');
    expect(container.querySelectorAll('[invalid], div[required]')).toHaveLength(0);
  });
});

describe('RichTextEditor divider', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  const caret = (blockId: string, offset: number) => ({
    anchor: { blockId, offset },
    focus: { blockId, offset },
  });
  function beforeInput(editor: HTMLElement, inputType: string, data: string | null = null) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: inputType });
    Object.defineProperty(evt, 'data', { value: data });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }
  function renderDoc(initial: RichDoc, props: Record<string, unknown> = {}) {
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial);
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
          {...props}
        />
      );
    }
    renderEditor(<Harness />);
    return { editor: screen.getByRole('textbox', { name: 'Rich text editor' }), docs };
  }
  const types = (d: RichDoc) => d.blocks.map((b) => b.type);
  const para = (id: string, text: string) => ({
    id,
    type: 'paragraph' as const,
    inlines: [{ text, marks: [] }],
  });

  it('"---" + Enter inserts a divider, caret in the following paragraph; Backspace removes it; undo restores', () => {
    mockReadSelection.mockReturnValue(caret('k', 3));
    const { editor, docs } = renderDoc({ blocks: [para('k', '---')] });
    const evt = beforeInput(editor, 'insertParagraph');
    expect(evt.defaultPrevented).toBe(true);
    expect(types(docs.at(-1)!)).toEqual(['divider', 'paragraph']);
    expect(editor.querySelector('figure hr')).not.toBeNull();
    // One undo right after the rule restores the typed "---" paragraph.
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(docs.at(-1)!.blocks).toMatchObject([{ type: 'paragraph', inlines: [{ text: '---' }] }]);
    fireEvent.keyDown(editor, { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(types(docs.at(-1)!)).toEqual(['divider', 'paragraph']);
    const after = docs.at(-1)!.blocks[1];
    // Backspace at the start of the following paragraph deletes the divider.
    mockReadSelection.mockReturnValue(caret(after.id, 0));
    beforeInput(editor, 'deleteContentBackward');
    expect(types(docs.at(-1)!)).toEqual(['paragraph']);
    expect(editor.querySelector('hr')).toBeNull();
    // Undo restores it.
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(types(docs.at(-1)!)).toEqual(['divider', 'paragraph']);
  });

  it('"---" + space also inserts a divider', () => {
    mockReadSelection.mockReturnValue(caret('k', 3));
    const { editor, docs } = renderDoc({ blocks: [para('k', '---')] });
    beforeInput(editor, 'insertText', ' ');
    expect(types(docs.at(-1)!)).toEqual(['divider', 'paragraph']);
  });

  it('Enter after "---" with text following the caret splits normally (no divider)', () => {
    mockReadSelection.mockReturnValue(caret('k', 3));
    const { editor, docs } = renderDoc({ blocks: [para('k', '---x')] });
    beforeInput(editor, 'insertParagraph');
    expect(types(docs.at(-1)!)).toEqual(['paragraph', 'paragraph']);
  });

  it('the toolbar block dropdown inserts a divider at the caret', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(caret('k', 2));
    const { docs } = renderDoc({ blocks: [para('k', 'abcd')] }, { toolbar: true });
    await user.click(screen.getByRole('button', { name: 'Text style' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Divider' }));
    expect(types(docs.at(-1)!)).toEqual(['paragraph', 'divider', 'paragraph']);
  });

  it('the block menu inserts a divider below the block', async () => {
    const user = userEvent.setup();
    const { editor, docs } = renderDoc(
      { blocks: [para('a', 'one'), para('b', 'two')] },
      { blockControls: true },
    );
    await user.hover(editor.querySelector('[data-block-id="a"]') as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Insert divider below' }));
    // [one, divider, empty p (the caret's home), two]
    expect(types(docs.at(-1)!)).toEqual(['paragraph', 'divider', 'paragraph', 'paragraph']);
    expect(docs.at(-1)!.blocks[3].id).toBe('b');
  });

  it('a divider never shows attachment UI (resize handle, Configure) or Turn into', async () => {
    const user = userEvent.setup();
    const { editor } = renderDoc(
      {
        blocks: [{ id: 'd', type: 'divider', inlines: [{ text: '', marks: [] }] }, para('p', 'x')],
      },
      {
        blockControls: true,
        upload: { onUpload: vi.fn().mockResolvedValue({ url: 'http://u/p.png' }) },
      },
    );
    const fig = editor.querySelector('figure[data-block-id="d"]') as HTMLElement;
    expect(fig).not.toBeNull();
    await user.hover(fig);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await screen.findByRole('menuitem', { name: 'Insert divider below' });
    expect(screen.queryByRole('menuitem', { name: 'Configure' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /turn into/i })).toBeNull();
    expect(document.querySelector('[data-rte-resize-handle]')).toBeNull();
  });
});

describe('RichTextEditor Escape-then-Tab exit (DS-112)', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  const doc: RichDoc = {
    blocks: [
      { id: 'a', type: 'checklist_item', depth: 0, inlines: [{ text: 'one', marks: [] }] },
      { id: 'b', type: 'checklist_item', depth: 0, inlines: [{ text: 'two', marks: [] }] },
      { id: 'c', type: 'code_block', inlines: [{ text: 'x', marks: [] }] },
      { id: 'p', type: 'paragraph', inlines: [{ text: 'end', marks: [] }] },
    ],
  };
  function setup(between?: React.ReactNode) {
    renderEditor(
      <>
        <button type="button">before</button>
        <RichTextEditor value={doc} onChange={() => {}} />
        {between}
        <button type="button">after</button>
      </>,
    );
    const editor = screen.getAllByRole('textbox')[0];
    // A browser makes an overflowing code block's <pre> a Tab stop; jsdom has no layout.
    editor.querySelector('pre')!.tabIndex = 0;
    expect(editor.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'p', offset: 1 },
      focus: { blockId: 'p', offset: 1 },
    });
    act(() => editor.focus());
    return editor;
  }

  it('Escape, Tab skips the checkboxes and code scroll region to the next control', async () => {
    const user = userEvent.setup();
    setup();
    await user.keyboard('{Escape}{Tab}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }));
  });

  it('Escape, Shift+Tab moves to the control before the editor', async () => {
    const user = userEvent.setup();
    setup();
    await user.keyboard('{Escape}{Shift>}{Tab}{/Shift}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'before' }));
  });

  it('a stop that refuses focus (hidden by style) is skipped, not a dead end', async () => {
    const user = userEvent.setup();
    setup(
      <button type="button" style={{ display: 'none' }}>
        hidden
      </button>,
    );
    await user.keyboard('{Escape}{Tab}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }));
  });

  it('lands on a second editor after this one', async () => {
    const user = userEvent.setup();
    setup(<RichTextEditor value={doc} onChange={() => {}} aria-label="Second" />);
    await user.keyboard('{Escape}{Tab}');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Second' }));
  });

  it('lands on a <summary> after the editor, and the Tab is not prevented', async () => {
    const user = userEvent.setup();
    setup(
      <details>
        {/* user-event's Tab order omits a bare <summary>; browsers include it. */}
        <summary tabIndex={0}>More</summary>
      </details>,
    );
    let prevented: boolean | null = null;
    const spy = (e: KeyboardEvent) => {
      if (e.key === 'Tab') prevented = e.defaultPrevented;
    };
    document.addEventListener('keydown', spy); // after React's handlers
    await user.keyboard('{Escape}{Tab}');
    document.removeEventListener('keydown', spy);
    expect(prevented).toBe(false);
    expect(document.activeElement).toBe(screen.getByText('More'));
  });

  it('a non-modal dialog around the editor does not trap: it exits to the control after', async () => {
    const user = userEvent.setup();
    renderEditor(
      <>
        <div role="dialog" aria-modal="false" aria-label="Popover">
          <button type="button">first</button>
          <RichTextEditor value={doc} onChange={() => {}} />
        </div>
        <button type="button">after</button>
      </>,
    );
    const editor = screen.getByRole('textbox');
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'p', offset: 1 },
      focus: { blockId: 'p', offset: 1 },
    });
    act(() => editor.focus());
    await user.keyboard('{Escape}{Tab}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }));
  });

  it('restores every skipped stop’s tabindex exactly afterwards', async () => {
    const user = userEvent.setup();
    const editor = setup();
    const boxes = Array.from(editor.querySelectorAll('input[type="checkbox"]'));
    const before = boxes.map((b) => b.getAttribute('tabindex'));
    let during: (string | null)[] = [];
    const spy = (e: KeyboardEvent) => {
      if (e.key === 'Tab')
        during = [...boxes, editor.querySelector('pre')!].map((b) => b.getAttribute('tabindex'));
    };
    document.addEventListener('keydown', spy); // after React's handlers
    await user.keyboard('{Escape}{Tab}');
    document.removeEventListener('keydown', spy);
    expect(during.every((v) => v === '-1')).toBe(true);
    expect(boxes.map((b) => b.getAttribute('tabindex'))).toEqual(before);
    expect(editor.querySelector('pre')!.getAttribute('tabindex')).toBe('0');
  });

  it('inside a Modal the dialog’s own trap keeps focus in it (wraps at its end)', async () => {
    const user = userEvent.setup();
    renderEditor(
      <Modal open onOpenChange={() => {}} aria-label="Dialog">
        <Modal.Body>
          <button type="button">inside</button>
          <RichTextEditor value={doc} onChange={() => {}} />
        </Modal.Body>
      </Modal>,
    );
    const background = document.body.appendChild(document.createElement('button'));
    try {
      const editor = screen.getByRole('textbox');
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'p', offset: 1 },
        focus: { blockId: 'p', offset: 1 },
      });
      await act(async () => {}); // the Modal's initial-focus microtask
      act(() => editor.focus());
      await user.keyboard('{Escape}{Tab}');
      // The skipped checkboxes are no longer the trap's "last" stop, so it wraps from
      // the editor to the dialog's first control, never the background button.
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'inside' }));
    } finally {
      background.remove();
    }
  });

  describe('inside a Modal, a Tab the editor handles never also wraps the trap', () => {
    const bullets: RichDoc = {
      blocks: [
        { id: 'x', type: 'bullet_item', depth: 0, inlines: [{ text: 'one', marks: [] }] },
        { id: 'y', type: 'bullet_item', depth: 0, inlines: [{ text: 'two', marks: [] }] },
      ],
    };
    async function inModal(editorFirst: boolean, initial: RichDoc) {
      const docs: RichDoc[] = [];
      function Harness() {
        const [d, setD] = useState(initial);
        return (
          <RichTextEditor
            value={d}
            onChange={(n) => {
              docs.push(n);
              setD(n);
            }}
          />
        );
      }
      const button = <button type="button">inside</button>;
      renderEditor(
        <Modal open onOpenChange={() => {}} aria-label="Dialog">
          <Modal.Body>
            {editorFirst ? null : button}
            <Harness />
            {editorFirst ? button : null}
          </Modal.Body>
        </Modal>,
      );
      const editor = screen.getByRole('textbox');
      mockReadSelection.mockReturnValue({
        anchor: { blockId: 'y', offset: 1 },
        focus: { blockId: 'y', offset: 1 },
      });
      await act(async () => {}); // the Modal's initial-focus microtask
      act(() => editor.focus());
      return { editor, docs };
    }

    it('plain Tab in a list, editor last: indents and focus stays in the editor', async () => {
      const user = userEvent.setup();
      const { editor, docs } = await inModal(false, bullets);
      await user.keyboard('{Tab}');
      expect(docs.at(-1)!.blocks[1]).toMatchObject({ id: 'y', depth: 1 });
      expect(document.activeElement).toBe(editor);
    });

    it('Shift+Tab in a list, editor first: outdents and focus stays in the editor', async () => {
      const user = userEvent.setup();
      const nested: RichDoc = {
        blocks: [bullets.blocks[0]!, { ...bullets.blocks[1]!, depth: 1 }],
      };
      const { editor, docs } = await inModal(true, nested);
      await user.keyboard('{Shift>}{Tab}{/Shift}');
      expect(docs.at(-1)!.blocks[1]).toMatchObject({ id: 'y', depth: 0 });
      expect(document.activeElement).toBe(editor);
    });
  });
});

describe('RichTextEditor checklist', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  const caret = (blockId: string, offset: number) => ({
    anchor: { blockId, offset },
    focus: { blockId, offset },
  });
  function beforeInput(editor: HTMLElement, inputType: string, data: string | null = null) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: inputType });
    Object.defineProperty(evt, 'data', { value: data });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }
  function renderDoc(initial: RichDoc, props: Record<string, unknown> = {}) {
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial);
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
          {...props}
        />
      );
    }
    renderEditor(<Harness />);
    return { editor: screen.getByRole('textbox', { name: 'Rich text editor' }), docs };
  }
  const item = (id: string, text: string, extra: Partial<RichDoc['blocks'][number]> = {}) => ({
    id,
    type: 'checklist_item' as const,
    depth: 0,
    inlines: [{ text, marks: [] }],
    ...extra,
  });

  it('"[x]" + space turns a paragraph into a checked checklist item', () => {
    mockReadSelection.mockReturnValue(caret('k', 3));
    const { editor, docs } = renderDoc({
      blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '[x]', marks: [] }] }],
    });
    beforeInput(editor, 'insertText', ' ');
    expect(docs.at(-1)!.blocks[0]).toMatchObject({ type: 'checklist_item', checked: true });
  });

  it('the toolbar Checklist button toggles a paragraph to a checklist item and back', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(caret('k', 1));
    const { docs } = renderDoc(
      { blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: 'ab', marks: [] }] }] },
      { toolbar: true },
    );
    await user.click(screen.getByRole('button', { name: 'Checklist' }));
    expect(docs.at(-1)!.blocks[0]).toMatchObject({ type: 'checklist_item', depth: 0 });
    expect(screen.getByRole('button', { name: 'Checklist' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Checklist' }));
    expect(docs.at(-1)!.blocks[0].type).toBe('paragraph');
  });

  it('Turn into → Checklist sets a checklist item at depth 0', async () => {
    const user = userEvent.setup();
    const { editor, docs } = renderDoc(
      { blocks: [{ id: 'a', type: 'paragraph', inlines: [{ text: 'one', marks: [] }] }] },
      { blockControls: true },
    );
    await user.hover(editor.querySelector('[data-block-id="a"]') as HTMLElement);
    await user.click(screen.getByRole('button', { name: 'Block actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Turn into' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Checklist' }));
    expect(docs.at(-1)!.blocks[0]).toMatchObject({ type: 'checklist_item', depth: 0 });
  });

  it('Enter at the end of a checked item creates an unchecked one', () => {
    mockReadSelection.mockReturnValue(caret('a', 3));
    const { editor, docs } = renderDoc({ blocks: [item('a', 'one', { checked: true })] });
    beforeInput(editor, 'insertParagraph');
    const [first, second] = docs.at(-1)!.blocks;
    expect(first).toMatchObject({ type: 'checklist_item', checked: true });
    expect(second).toMatchObject({ type: 'checklist_item', checked: false });
  });

  it('Enter on an empty checklist item exits to a paragraph', () => {
    mockReadSelection.mockReturnValue(caret('a', 0));
    const { editor, docs } = renderDoc({ blocks: [item('a', '')] });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(docs.at(-1)!.blocks[0].type).toBe('paragraph');
  });

  it('Tab / Shift+Tab change a checklist item depth', () => {
    mockReadSelection.mockReturnValue(caret('b', 0));
    const { editor, docs } = renderDoc({ blocks: [item('a', 'one'), item('b', 'two')] });
    fireEvent.keyDown(editor, { key: 'Tab' });
    expect(docs.at(-1)!.blocks[1].depth).toBe(1);
    fireEvent.keyDown(editor, { key: 'Tab', shiftKey: true });
    expect(docs.at(-1)!.blocks[1].depth).toBe(0);
  });

  it('clicking the checkbox flips checked once, keeps focus; Ctrl+Z restores, caret stays in the block', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(caret('b', 1));
    const onChange = vi.fn();
    const initial: RichDoc = { blocks: [item('a', 'one'), item('b', 'two')] };
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial);
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            onChange(d);
            setDoc(d);
          }}
        />
      );
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    act(() => editor.focus());
    await user.click(screen.getByRole('checkbox', { name: 'one' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].blocks[0].checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'one' })).toBeChecked();
    expect(document.activeElement).toBe(editor);
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.calls[1][0]).toEqual(initial);
    expect(screen.getByRole('checkbox', { name: 'one' })).not.toBeChecked();
    const anchor = document.getSelection()!.anchorNode;
    const li = editor.querySelector('[data-block-id="b"]')!;
    expect(anchor && li.contains(anchor)).toBe(true);
  });

  it('a readOnly editor renders the checkbox disabled', () => {
    renderDoc({ blocks: [item('a', 'one')] }, { readOnly: true });
    expect(screen.getByRole('checkbox', { name: 'one' })).toBeDisabled();
  });

  it('Ctrl+Enter in a checklist item toggles it as one undoable edit', () => {
    mockReadSelection.mockReturnValue(caret('a', 1));
    const { editor, docs } = renderDoc({ blocks: [item('a', 'one')] });
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[0]).toMatchObject({ checked: true, inlines: [{ text: 'one' }] });
    fireEvent.keyDown(editor, { key: 'Enter', metaKey: true });
    expect(docs.at(-1)!.blocks[0].checked).toBe(false);
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(docs.at(-1)!.blocks[0].checked).toBe(true);
  });

  it('Ctrl+Enter over several items sets each to the inverse of the first', () => {
    mockReadSelection.mockReturnValue({
      anchor: { blockId: 'a', offset: 1 },
      focus: { blockId: 'c', offset: 1 },
    });
    const { editor, docs } = renderDoc({
      blocks: [
        item('a', 'one'),
        { id: 'p', type: 'paragraph', inlines: [{ text: 'mid', marks: [] }] },
        item('b', 'two', { checked: true }),
        item('c', 'three'),
      ],
    });
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks.map((b) => b.checked)).toEqual([true, undefined, true, true]);
  });

  it('Ctrl+Enter in a checklist item is not propagated to ancestor handlers', () => {
    mockReadSelection.mockReturnValue(caret('a', 1));
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    try {
      const { editor, docs } = renderDoc({ blocks: [item('a', 'one')] });
      fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
      expect(docs).toHaveLength(1);
      expect(outer).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', outer);
    }
  });

  it('Ctrl+Enter outside a checklist item passes through untouched and commits nothing', () => {
    mockReadSelection.mockReturnValue(caret('p', 1));
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    try {
      const { editor, docs } = renderDoc({
        blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'one', marks: [] }] }],
      });
      const notCancelled = fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
      expect(notCancelled).toBe(true);
      expect(outer).toHaveBeenCalledTimes(1);
      expect(docs).toEqual([]);
    } finally {
      document.removeEventListener('keydown', outer);
    }
  });

  it('Ctrl+Enter in a readOnly editor changes nothing', () => {
    mockReadSelection.mockReturnValue(caret('a', 1));
    const ro = renderDoc({ blocks: [item('a', 'one')] }, { readOnly: true });
    fireEvent.keyDown(ro.editor, { key: 'Enter', ctrlKey: true });
    expect(ro.docs).toEqual([]);
  });

  it('Shift+Tab with the mention menu open does not pick an item', async () => {
    mockReadSelection.mockReturnValue(caret('p', 2));
    const onQuery = () => Promise.resolve([{ id: 'u1', label: 'Alice' }]);
    const { editor, docs } = renderDoc(
      { blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: '@a', marks: [] }] }] },
      { mentions: { onQuery } },
    );
    await screen.findByRole('option', { name: /Alice/ });
    fireEvent.keyDown(editor, { key: 'Tab', shiftKey: true });
    expect(docs).toEqual([]);
    expect(editor.querySelector('[data-mention-id]')).toBeNull();
  });

  it('Ctrl+Enter / Shift+Enter with the mention menu open neither toggle nor pick', async () => {
    mockReadSelection.mockReturnValue(caret('a', 2));
    const onQuery = () => Promise.resolve([{ id: 'u1', label: 'Alice' }]);
    const { editor, docs } = renderDoc({ blocks: [item('a', '@a')] }, { mentions: { onQuery } });
    await screen.findByRole('option', { name: /Alice/ });
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(editor, { key: 'Enter', shiftKey: true });
    expect(docs).toEqual([]);
    expect(editor.querySelector('[data-mention-id]')).toBeNull();
  });

  it('Ctrl+Enter / Shift+Enter with the slash menu open do not pick an item', async () => {
    mockReadSelection.mockReturnValue(caret('p', 1));
    const { editor, docs } = renderDoc(
      { blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: '/', marks: [] }] }] },
      { slashMenu: true },
    );
    await screen.findByRole('listbox', { name: 'Insert block' });
    fireEvent.keyDown(editor, { key: 'Enter', ctrlKey: true });
    fireEvent.keyDown(editor, { key: 'Enter', shiftKey: true });
    expect(docs).toEqual([]);
  });

  it('two editors over the same doc get unique checklist label ids', () => {
    const doc: RichDoc = { blocks: [item('a', 'one')] };
    const { container } = renderEditor(
      <>
        <RichTextEditor value={doc} onChange={() => {}} />
        <RichTextEditor value={doc} onChange={() => {}} />
      </>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const box of screen.getAllByRole('checkbox')) expect(box).toHaveAccessibleName('one');
  });

  it('Space on the focused checkbox toggles it without inserting text', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(caret('a', 1));
    const { docs } = renderDoc({ blocks: [item('a', 'one')] });
    const box = screen.getByRole('checkbox', { name: 'one' });
    act(() => box.focus());
    await user.keyboard(' ');
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[0]).toMatchObject({ checked: true, inlines: [{ text: 'one' }] });
  });
});

describe('RichTextEditor code (DS-104)', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  const sel = (blockId: string, a: number, f = a) => ({
    anchor: { blockId, offset: a },
    focus: { blockId, offset: f },
  });
  const code = (text: string, language?: string): RichDoc => ({
    blocks: [
      { id: 'c', type: 'code_block', inlines: [{ text, marks: [] }], language },
      { id: 'p', type: 'paragraph', inlines: [{ text: 'after', marks: [] }] },
    ],
  });
  function renderDoc(initial: RichDoc, props: Record<string, unknown> = {}) {
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial);
      return (
        <>
          <RichTextEditor
            value={doc}
            onChange={(d) => {
              docs.push(d);
              setDoc(d);
            }}
            {...props}
          />
          <button type="button">outside</button>
        </>
      );
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    return { editor, docs };
  }
  const selectionChange = () => act(() => document.dispatchEvent(new Event('selectionchange')));
  const text = (d: RichDoc, i = 0) => d.blocks[i].inlines.map((r) => r.text).join('');

  it('mouse: the language menu sets the language in one undo step; focus returns to the editor', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 1));
    const { editor, docs } = renderDoc(code('x = 1'));
    act(() => editor.focus());
    selectionChange();
    const picker = screen.getByRole('button', { name: 'Code language: Plain text' });
    expect(picker).toHaveTextContent('Plain text');
    expect(picker).toHaveAttribute('aria-haspopup', 'menu');
    await user.click(picker);
    expect(await screen.findByRole('menuitemradio', { name: 'Plain text' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(screen.getByRole('menuitemradio', { name: 'Python' }));
    expect(docs.at(-1)!.blocks[0].language).toBe('python');
    expect(docs).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(docs).toHaveLength(2);
    expect(docs.at(-1)!.blocks[0].language).toBeUndefined();
  });

  it('keyboard: Escape, Tab, Enter, ArrowDown, Enter picks a language and refocuses the editor', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 1));
    const { editor, docs } = renderDoc(code('x = 1', 'python'));
    act(() => editor.focus());
    selectionChange();
    const picker = screen.getByRole('button', { name: 'Code language: Python' });
    expect(picker).toHaveTextContent('Python');
    await user.keyboard('{Escape}{Tab}');
    expect(document.activeElement).toBe(picker);
    await user.keyboard('{Enter}');
    // The open menu keeps the picker mounted although focus is in the portaled menu.
    const first = await screen.findByRole('menuitemradio', { name: 'Plain text' });
    await waitFor(() => expect(document.activeElement).toBe(first));
    expect(screen.getByRole('menuitemradio', { name: 'Python' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'JavaScript' }));
    await user.keyboard('{Enter}');
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[0].language).toBe('javascript');
    await waitFor(() => expect(document.activeElement).toBe(editor));
  });

  it('shows no picker outside a code block or in a readOnly editor', () => {
    mockReadSelection.mockReturnValue(sel('p', 1));
    const { editor } = renderDoc(code('x'));
    act(() => editor.focus());
    selectionChange();
    expect(screen.queryByRole('button', { name: /^Code language/ })).toBeNull();
  });

  it('readOnly: no picker even with the caret in a code block', () => {
    mockReadSelection.mockReturnValue(sel('c', 0));
    renderDoc(code('x'), { readOnly: true });
    selectionChange();
    expect(screen.queryByRole('button', { name: /^Code language/ })).toBeNull();
  });

  it('Tab inserts two spaces, Shift+Tab outdents; Escape then Tab leaves the editor', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 1));
    const { editor, docs } = renderDoc(code('ab'));
    act(() => editor.focus());
    await user.keyboard('{Tab}');
    expect(text(docs.at(-1)!)).toBe('a  b');
    expect(document.activeElement).toBe(editor);
    mockReadSelection.mockReturnValue(sel('c', 0));
    await user.keyboard('{Tab}');
    expect(text(docs.at(-1)!)).toBe('  a  b');
    mockReadSelection.mockReturnValue(sel('c', 4));
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(text(docs.at(-1)!)).toBe('a  b');
    await user.keyboard('{Escape}{Tab}');
    expect(docs).toHaveLength(3);
    expect(document.activeElement).not.toBe(editor);
  });

  it('a Tab indent is its own undo step, not merged with the typing after it', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 1));
    const { editor, docs } = renderDoc(code('ab'));
    act(() => editor.focus());
    await user.keyboard('{Tab}');
    mockReadSelection.mockReturnValue(sel('c', 3));
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: 'x' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(text(docs.at(-1)!)).toBe('a  xb');
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(text(docs.at(-1)!)).toBe('a  b');
  });

  it('a closing backtick converts `text` to inline code in one undo step', () => {
    mockReadSelection.mockReturnValue(sel('p', 4));
    const { editor, docs } = renderDoc({
      blocks: [{ id: 'p', type: 'paragraph', inlines: [{ text: 'a `b', marks: [] }] }],
    });
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: '`' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
    expect(docs.at(-1)!.blocks[0].inlines).toEqual([
      { text: 'a ', marks: [] },
      { text: 'b', marks: [{ type: 'code' }] },
    ]);
    expect(editor.querySelector('code')?.textContent).toBe('b');
    // Typing right after the conversion continues OUTSIDE the code.
    mockReadSelection.mockReturnValue(sel('p', 3));
    const typed = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(typed, 'inputType', { value: 'insertText' });
    Object.defineProperty(typed, 'data', { value: 'x' });
    act(() => {
      editor.dispatchEvent(typed);
    });
    expect(docs.at(-1)!.blocks[0].inlines.at(-1)).toEqual({ text: 'x', marks: [] });
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(text(docs.at(-1)!)).toBe('a `b');
  });

  it('toolbar Inline code toggles code; Bold is disabled and ⌘B ignored over code', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('p', 0, 2));
    const { editor, docs } = renderDoc(
      {
        blocks: [
          { id: 'p', type: 'paragraph', inlines: [{ text: 'ab', marks: [{ type: 'bold' }] }] },
        ],
      },
      { toolbar: true },
    );
    act(() => editor.focus());
    selectionChange();
    await user.click(screen.getByRole('button', { name: 'Inline code' }));
    expect(docs.at(-1)!.blocks[0].inlines).toEqual([{ text: 'ab', marks: [{ type: 'code' }] }]);
    selectionChange();
    expect(screen.getByRole('button', { name: 'Inline code' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Text color' })).toBeDisabled();
    fireEvent.keyDown(editor, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(docs).toHaveLength(1);
    fireEvent.keyDown(editor, { key: 'e', code: 'KeyE', ctrlKey: true });
    expect(docs.at(-1)!.blocks[0].inlines).toEqual([{ text: 'ab', marks: [] }]);
  });
});

describe('RichTextEditor code block inside a Modal (DS-104)', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  const sel = (blockId: string, o: number) => ({
    anchor: { blockId, offset: o },
    focus: { blockId, offset: o },
  });

  it('first Escape in a code block arms Tab-out; only the next Escape closes the Modal', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 0));
    const onOpenChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'c', type: 'code_block', inlines: [{ text: 'ab', marks: [] }] }],
    };
    renderEditor(
      <Modal open onOpenChange={onOpenChange} aria-label="Dialog">
        <Modal.Body>
          <RichTextEditor value={doc} onChange={() => {}} />
        </Modal.Body>
      </Modal>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    await act(async () => {}); // let the Modal's initial-focus microtask run first
    act(() => editor.focus());
    act(() => document.dispatchEvent(new Event('selectionchange')));
    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Tab}');
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Code language: Plain text' }),
    );
    // Back in the editor: blur cleared the arm, so Escape is the editor's again.
    act(() => editor.focus());
    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('Escape inside the open language menu closes only the menu, not the Modal', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 0));
    const onOpenChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'c', type: 'code_block', inlines: [{ text: 'ab', marks: [] }] }],
    };
    renderEditor(
      <Modal open onOpenChange={onOpenChange} aria-label="Dialog">
        <Modal.Body>
          <RichTextEditor value={doc} onChange={() => {}} />
        </Modal.Body>
      </Modal>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    await act(async () => {});
    act(() => editor.focus());
    act(() => document.dispatchEvent(new Event('selectionchange')));
    await user.keyboard('{Escape}{Tab}{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Code language: Plain text' }),
    );
  });

  it('in a list item too, the first Escape stays with the editor; the next closes the Modal', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('l', 0));
    const onOpenChange = vi.fn();
    const doc: RichDoc = {
      blocks: [{ id: 'l', type: 'bullet_item', depth: 0, inlines: [{ text: 'ab', marks: [] }] }],
    };
    renderEditor(
      <Modal open onOpenChange={onOpenChange} aria-label="Dialog">
        <Modal.Body>
          <RichTextEditor value={doc} onChange={() => {}} />
        </Modal.Body>
      </Modal>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    await act(async () => {});
    act(() => editor.focus());
    act(() => document.dispatchEvent(new Event('selectionchange')));
    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a mousedown clears the Escape arm, so the next Tab stays in the code block', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(sel('c', 0));
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'c', type: 'code_block', inlines: [{ text: 'ab', marks: [] }] }],
      });
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
        />
      );
    }
    renderEditor(<Harness />);
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    act(() => editor.focus());
    await user.keyboard('{Escape}');
    fireEvent.mouseDown(editor);
    await user.keyboard('{Tab}');
    expect(docs.at(-1)!.blocks[0].inlines[0].text).toBe('  ab');
  });
});

describe('RichTextEditor slash menu (DS-103)', () => {
  beforeEach(() => mockReadSelection.mockReset());
  const caret = (blockId: string, o: number) => ({
    anchor: { blockId, offset: o },
    focus: { blockId, offset: o },
  });

  function renderSlash(
    text: string,
    props: Partial<React.ComponentProps<typeof RichTextEditor>> = { slashMenu: true },
    block: Partial<RichDoc['blocks'][number]> = {},
  ) {
    mockReadSelection.mockReturnValue(caret('k', text.length));
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>({
        blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text, marks: [] }], ...block }],
      });
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
          {...props}
        />
      );
    }
    renderEditor(<Harness />);
    return { editor: screen.getByRole('textbox', { name: 'Rich text editor' }), docs };
  }

  it('typing "/" opens the Insert block listbox, wired to the textbox', async () => {
    const { editor } = renderSlash('');
    expect(screen.queryByRole('listbox')).toBeNull();
    mockReadSelection.mockReturnValue(caret('k', 1));
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: 'insertText' });
    Object.defineProperty(evt, 'data', { value: '/' });
    act(() => {
      editor.dispatchEvent(evt);
    });
    act(() => document.dispatchEvent(new Event('selectionchange')));
    const listbox = await screen.findByRole('listbox', { name: 'Insert block' });
    expect(editor).toHaveAttribute('aria-expanded', 'true');
    expect(editor).toHaveAttribute('aria-controls', listbox.id);
    await waitFor(() =>
      expect(editor.getAttribute('aria-activedescendant')).toBe(
        within(listbox).getAllByRole('option')[0].id,
      ),
    );
  });

  it('"/hea" filters; ArrowDown + Enter makes Heading 2 and strips the query; one undo restores it', async () => {
    const user = userEvent.setup();
    const { editor } = renderSlash('/hea');
    const listbox = await screen.findByRole('listbox', { name: 'Insert block' });
    await waitFor(() =>
      expect(
        within(listbox)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual([
        expect.stringContaining('Heading 1'),
        expect.stringContaining('Heading 2'),
        expect.stringContaining('Heading 3'),
      ]),
    );
    act(() => editor.focus());
    await user.keyboard('{ArrowDown}{Enter}');
    const h2 = screen.getByRole('heading', { level: 2 });
    expect(h2).toHaveTextContent('');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{Control>}z{/Control}');
    expect(screen.queryByRole('heading')).toBeNull();
    expect(editor).toHaveTextContent('/hea');
  });

  it('Escape closes the menu and leaves the typed "/hea"', async () => {
    const user = userEvent.setup();
    const { editor, docs } = renderSlash('/hea');
    await screen.findByRole('listbox');
    act(() => editor.focus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(editor).toHaveTextContent('/hea');
    expect(docs).toEqual([]);
  });

  it('shows a "No matches" option for "/zzz"', async () => {
    const { editor } = renderSlash('/zzz');
    const listbox = await screen.findByRole('listbox');
    const empty = within(listbox).getByRole('option', { name: 'No matches' });
    expect(empty).toHaveAttribute('aria-disabled', 'true');
    expect(editor).toHaveAttribute('aria-activedescendant', empty.id);
  });

  it('"No matches" leaves ArrowUp/ArrowDown to the caret (not prevented)', async () => {
    const { editor } = renderSlash('/zzz');
    await screen.findByRole('listbox');
    expect(fireEvent.keyDown(editor, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(editor, { key: 'ArrowUp' })).toBe(true);
  });

  it.each([
    ['mid-word "a/b"', 'a/b', undefined, {}],
    ['a URL', 'http://x', undefined, {}],
    ['no slashMenu prop', '/', {}, {}],
    ['readOnly', '/', { slashMenu: true, readOnly: true }, {}],
    ['a code block', '/', undefined, { type: 'code_block' as const }],
  ])('opens nothing for %s', async (_name, text, props, block) => {
    renderSlash(text, props, block);
    await act(async () => {});
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('does not open while composing', async () => {
    const { editor } = renderSlash('/');
    await screen.findByRole('listbox');
    fireEvent.compositionStart(editor, { data: '' });
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('a custom item inserts blocks through the api, with ids from createBlockId', async () => {
    const user = userEvent.setup();
    let n = 0;
    const { editor, docs } = renderSlash('ab /tem', {
      createBlockId: () => `new-${(n += 1)}`,
      slashMenu: {
        items: (defaults) => [
          ...defaults,
          {
            id: 'template',
            group: 'advanced',
            label: 'Template',
            run: (api) =>
              api.insertBlocks([
                { id: 'k', type: 'heading', level: 3, inlines: [{ text: 'Notes', marks: [] }] },
              ]),
          },
        ],
      },
    });
    await screen.findByRole('option', { name: /Template/ });
    act(() => editor.focus());
    await user.keyboard('{Enter}');
    const blocks = docs.at(-1)!.blocks;
    expect(blocks.map((b) => b.inlines[0].text)).toEqual(['ab ', 'Notes']);
    expect(blocks[0].id).toBe('k');
    expect(blocks[1].id).toMatch(/^new-/);
  });

  it('the Image item opens the upload picker', async () => {
    const user = userEvent.setup();
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const { editor } = renderSlash('/ima', {
      slashMenu: true,
      upload: { onUpload: async () => ({ url: 'x' }) },
    });
    await screen.findByRole('option', { name: /Image/ });
    act(() => editor.focus());
    await user.keyboard('{Enter}');
    expect(click).toHaveBeenCalled();
    expect(click.mock.contexts.at(-1)).toHaveProperty('accept', 'image/*');
    click.mockRestore();
  });

  it('inside a Modal, Escape closes only the menu', async () => {
    const user = userEvent.setup();
    mockReadSelection.mockReturnValue(caret('k', 1));
    const onOpenChange = vi.fn();
    renderEditor(
      <Modal open onOpenChange={onOpenChange} aria-label="Dialog">
        <Modal.Body>
          <RichTextEditor
            value={{
              blocks: [{ id: 'k', type: 'paragraph', inlines: [{ text: '/', marks: [] }] }],
            }}
            onChange={() => {}}
            slashMenu
          />
        </Modal.Body>
      </Modal>,
    );
    const editor = screen.getByRole('textbox', { name: 'Rich text editor' });
    await act(async () => {});
    act(() => editor.focus());
    act(() => document.dispatchEvent(new Event('selectionchange')));
    await screen.findByRole('listbox', { name: 'Insert block' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox', { name: 'Insert block' })).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('RichTextEditor containers — rendering, selection, toggle state (DS-100/102)', () => {
  beforeEach(() => {
    mockReadSelection.mockReset(); // the real DOM↔model mapping
  });
  type B = RichDoc['blocks'][number];
  const caret = (blockId: string, offset: number) => ({
    anchor: { blockId, offset },
    focus: { blockId, offset },
  });
  const p = (id: string, text: string, parent?: string): B => ({
    id,
    type: 'paragraph',
    inlines: [{ text, marks: [] }],
    ...(parent ? { parent } : {}),
  });
  const callout = (id: string): B => ({
    id,
    type: 'callout',
    tone: 'info',
    inlines: [{ text: '', marks: [] }],
  });
  const toggle = (id: string, text: string, defaultOpen?: boolean): B => ({
    id,
    type: 'toggle',
    inlines: [{ text, marks: [] }],
    ...(defaultOpen === undefined ? {} : { defaultOpen }),
  });
  function beforeInput(editor: HTMLElement, inputType: string, data: string | null = null) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: inputType });
    Object.defineProperty(evt, 'data', { value: data });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }
  function setup(
    initial: RichDoc,
    props: Record<string, unknown> = {},
    locale: 'en' | 'ru' = 'en',
  ) {
    const docs: RichDoc[] = [];
    function Harness() {
      const [doc, setDoc] = useState<RichDoc>(initial);
      return (
        <RichTextEditor
          value={doc}
          onChange={(d) => {
            docs.push(d);
            setDoc(d);
          }}
          {...props}
        />
      );
    }
    render(
      <I18nProvider locale={locale} messages={locale === 'ru' ? ru : undefined}>
        <Harness />
      </I18nProvider>,
    );
    return { editor: screen.getByRole('textbox'), docs };
  }
  function caretAt(node: Node, offset: number) {
    const r = document.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  }
  const caretBlock = () =>
    (document.getSelection()!.anchorNode as Node)
      .parentElement!.closest('[data-block-id]')!
      .getAttribute('data-block-id');

  it('renders callouts and toggles from `value` with `blocks` unset; their children stay editable', () => {
    const { editor, docs } = setup({
      blocks: [callout('c'), p('a', 'Hi', 'c'), toggle('t', 'Sum'), p('k', 'kid', 't')],
    });
    expect(
      editor.querySelector('aside[data-container-id="c"] > div > [data-block-id="a"]'),
    ).not.toBeNull();
    expect(editor.querySelector('[data-container-id="t"] [data-block-id="k"]')).not.toBeNull();
    editor.focus();
    caretAt(editor.querySelector('[data-block-id="a"]')!.firstChild!, 2);
    beforeInput(editor, 'insertText', '!');
    expect(docs.at(-1)!.blocks[1]).toMatchObject({
      id: 'a',
      parent: 'c',
      inlines: [{ text: 'Hi!' }],
    });
    expect(readSelection(editor)).toEqual(caret('a', 3));
  });

  it('a click on a callout wrapper (its padding) reads as the nearest child edge, never the callout', () => {
    const { editor } = setup({ blocks: [callout('c'), p('a', 'Hi', 'c'), p('x', 'after')] });
    const aside = editor.querySelector('aside')!;
    caretAt(aside, 0);
    expect(readSelection(editor)).toEqual(caret('a', 0));
    caretAt(aside, aside.childNodes.length);
    expect(readSelection(editor)).toEqual(caret('a', 2));
  });

  it('Backspace at the start of the block after a callout moves the caret into its last child', () => {
    const { editor, docs } = setup({
      blocks: [callout('c'), p('a', 'Hi', 'c'), p('b', 'yo', 'c'), p('x', 'after')],
    });
    editor.focus();
    caretAt(editor.querySelector('[data-block-id="x"]')!.firstChild!, 0);
    const evt = beforeInput(editor, 'deleteContentBackward');
    expect(evt.defaultPrevented).toBe(true);
    expect(docs).toHaveLength(0); // a caret move, not an edit
    expect(caretBlock()).toBe('b');
    expect(readSelection(editor)).toEqual(caret('b', 2));
  });

  it('typing in an empty callout creates its first child as one commit (ids from createBlockId)', () => {
    let n = 0;
    const { editor, docs } = setup(
      { blocks: [callout('c'), p('x', 'after')] },
      { createBlockId: () => `new-${(n += 1)}` },
    );
    const virtual = editor.querySelector('aside > div > p:not([data-block-id])')!;
    editor.focus();
    caretAt(virtual, 0);
    expect(readSelection(editor)).toBeNull(); // no model point until the user types
    const evt = beforeInput(editor, 'insertText', 'Z');
    expect(evt.defaultPrevented).toBe(true);
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks.map((b) => [b.id, b.type, b.parent])).toEqual([
      ['c', 'callout', undefined],
      ['new-1', 'paragraph', 'c'],
      ['x', 'paragraph', undefined],
    ]);
    expect(docs[0].blocks[1].inlines[0].text).toBe('Z');
    expect(readSelection(editor)).toEqual(caret('new-1', 1));
  });

  it("typing in an empty toggle body creates the toggle's first child", () => {
    const { editor, docs } = setup({ blocks: [toggle('t', 'S', true), p('x', 'after')] });
    editor.focus();
    caretAt(editor.querySelector('[data-container-id="t"] > div > p:not([data-block-id])')!, 0);
    beforeInput(editor, 'insertText', 'Z');
    expect(docs).toHaveLength(1);
    const child = docs[0].blocks[1];
    expect(child).toMatchObject({ type: 'paragraph', parent: 't', inlines: [{ text: 'Z' }] });
    expect(readSelection(editor)).toEqual(caret(child.id, 1));
  });

  it('typing into a stale empty container (gone from the model) edits nothing', () => {
    const { editor, docs } = setup({ blocks: [callout('c'), p('x', 'after')] });
    // A stale DOM: the callout id no longer names a block in the model.
    editor.querySelector('aside')!.setAttribute('data-container-id', 'gone');
    editor.focus();
    caretAt(editor.querySelector('aside > div > p')!, 0);
    expect(beforeInput(editor, 'insertText', 'Z').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(0);
  });

  it('an IME composition in an empty container commits the composed text as its first child', () => {
    const { editor, docs } = setup({ blocks: [callout('c'), p('x', 'after')] });
    const virtual = editor.querySelector<HTMLElement>('aside > div > p:not([data-block-id])')!;
    editor.focus();
    caretAt(virtual, 0);
    fireEvent.compositionStart(editor);
    virtual.textContent = 'に'; // the browser composes into the DOM ahead of the model
    fireEvent.compositionEnd(editor, { data: 'に' });
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks[1]).toMatchObject({
      type: 'paragraph',
      parent: 'c',
      inlines: [{ text: 'に' }],
    });
    // The DOM is the model again: one real child, no stray virtual paragraph.
    expect(editor.querySelector('aside > div > p:not([data-block-id])')).toBeNull();
    expect(editor.querySelector('aside')!.textContent).toBe('に');
  });

  describe('paste into an empty container', () => {
    function paste(editor: HTMLElement, data: Record<string, string>) {
      const evt: Event & { clipboardData?: unknown } = new Event('paste', {
        bubbles: true,
        cancelable: true,
      });
      (evt as { clipboardData: unknown }).clipboardData = {
        getData: (t: string) => data[t] ?? '',
        files: [],
      };
      act(() => {
        editor.dispatchEvent(evt);
      });
      return evt;
    }
    const cases = [
      ['callout', () => ({ blocks: [callout('c'), p('x', 'after')] }), 'aside > div > p'],
      [
        'toggle body',
        () => ({ blocks: [toggle('c', 'S', true), p('x', 'after')] }),
        '[data-container-id="c"] > div > p',
      ],
    ] as const;
    for (const [name, doc, sel] of cases) {
      it(`HTML paste into an empty ${name} lands inside it as one edit`, () => {
        const { editor, docs } = setup(doc());
        editor.focus();
        caretAt(editor.querySelector(sel)!, 0);
        expect(
          paste(editor, { 'text/html': '<p>one <strong>two</strong></p>' }).defaultPrevented,
        ).toBe(true);
        expect(docs).toHaveLength(1);
        const inside = docs[0].blocks.filter((b) => b.parent === 'c');
        expect(inside.map((b) => b.inlines.map((r) => r.text).join(''))).toEqual(['one two']);
      });
      it(`plain-text paste into an empty ${name} lands inside it as one edit`, () => {
        const { editor, docs } = setup(doc());
        editor.focus();
        caretAt(editor.querySelector(sel)!, 0);
        expect(paste(editor, { 'text/plain': 'hello' }).defaultPrevented).toBe(true);
        expect(docs).toHaveLength(1);
        const inside = docs[0].blocks.filter((b) => b.parent === 'c');
        expect(inside.map((b) => b.inlines[0].text)).toEqual(['hello']);
      });
    }
    it('a native insertFromDrop into an empty callout lands inside it', () => {
      const { editor, docs } = setup({ blocks: [callout('c')] });
      editor.focus();
      caretAt(editor.querySelector('aside > div > p')!, 0);
      const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
      Object.defineProperty(evt, 'inputType', { value: 'insertFromDrop' });
      Object.defineProperty(evt, 'data', { value: null });
      Object.defineProperty(evt, 'dataTransfer', {
        value: { getData: (t: string) => (t === 'text/plain' ? 'dropped' : '') },
      });
      act(() => {
        editor.dispatchEvent(evt);
      });
      expect(evt.defaultPrevented).toBe(true);
      expect(docs.at(-1)!.blocks[1]).toMatchObject({ parent: 'c', inlines: [{ text: 'dropped' }] });
    });
  });

  it('other input in an empty container is swallowed, never handed to the browser', () => {
    const { editor, docs } = setup({ blocks: [callout('c')] });
    editor.focus();
    caretAt(editor.querySelector('aside > div > p')!, 0);
    expect(beforeInput(editor, 'deleteContentForward').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(0);
  });

  it('Backspace in an empty callout removes it: one edit, caret in the paragraph left behind', () => {
    const { editor, docs } = setup({ blocks: [callout('c'), p('x', 'after')] });
    editor.focus();
    caretAt(editor.querySelector('aside > div > p')!, 0);
    expect(beforeInput(editor, 'deleteContentBackward').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks.map((b) => [b.type, b.parent])).toEqual([
      ['paragraph', undefined],
      ['paragraph', undefined],
    ]);
    expect(editor.querySelector('aside')).toBeNull();
    expect(readSelection(editor)).toEqual(caret(docs[0].blocks[0].id, 0));
  });

  it('Backspace in an empty toggle body unwraps it to its summary paragraph', () => {
    const { editor, docs } = setup({ blocks: [toggle('t', 'Sum', true)] });
    editor.focus();
    caretAt(editor.querySelector('[data-container-id="t"] > div > p:not([data-block-id])')!, 0);
    beforeInput(editor, 'deleteContentBackward');
    expect(docs).toHaveLength(1);
    expect(docs[0].blocks).toEqual([p('t', 'Sum')]);
    expect(readSelection(editor)).toEqual(caret('t', 3));
  });

  it('Enter in an empty container exits: a paragraph after it holds the caret', () => {
    const { editor, docs } = setup({ blocks: [callout('c'), p('x', 'after')] });
    editor.focus();
    caretAt(editor.querySelector('aside > div > p')!, 0);
    expect(beforeInput(editor, 'insertParagraph').defaultPrevented).toBe(true);
    expect(docs).toHaveLength(1);
    const [c, n, x] = docs[0].blocks;
    expect([c.id, n.type, n.parent, x.id]).toEqual(['c', 'paragraph', undefined, 'x']);
    expect(readSelection(editor)).toEqual(caret(n.id, 0));
  });

  it('Enter on an empty last child of a callout moves it after the callout', () => {
    const { editor, docs } = setup({
      blocks: [callout('c'), p('a', 'Hi', 'c'), p('e', '', 'c'), p('x', 'after')],
    });
    editor.focus();
    caretAt(editor.querySelector('[data-block-id="e"]')!, 0);
    beforeInput(editor, 'insertParagraph');
    expect(docs.at(-1)!.blocks.map((b) => [b.id, b.parent])).toEqual([
      ['c', undefined],
      ['a', 'c'],
      ['e', undefined],
      ['x', undefined],
    ]);
    expect(readSelection(editor)).toEqual(caret('e', 0));
    expect(editor.querySelector('aside [data-block-id="e"]')).toBeNull();
  });

  it('Backspace at the start of an empty only child unwraps the callout', () => {
    const { editor, docs } = setup({ blocks: [callout('c'), p('e', '', 'c')] });
    editor.focus();
    caretAt(editor.querySelector('[data-block-id="e"]')!, 0);
    beforeInput(editor, 'deleteContentBackward');
    expect(docs.at(-1)!.blocks).toEqual([p('e', '')]);
  });

  it('renamed new blocks carry their remapped parent ids', () => {
    mockReadSelection.mockReturnValue(caret('x', 0));
    let n = 0;
    const { editor, docs } = setup(
      { blocks: [p('x', '')] },
      { createBlockId: () => `new-${(n += 1)}`, blocks: { callout: true, toggle: true } },
    );
    const evt: Event & { clipboardData?: unknown } = new Event('paste', {
      bubbles: true,
      cancelable: true,
    });
    (evt as { clipboardData: unknown }).clipboardData = {
      getData: (t: string) =>
        t === 'text/html' ? '<aside data-callout data-tone="info"><p>in</p></aside>' : '',
    };
    act(() => {
      editor.dispatchEvent(evt);
    });
    const blocks = docs.at(-1)!.blocks;
    const c = blocks.find((b) => b.type === 'callout')!;
    const child = blocks.find((b) => b.inlines[0]?.text === 'in')!;
    expect(c.id).toMatch(/^new-/);
    expect(child.parent).toBe(c.id);
  });

  describe('toggle chevron', () => {
    const doc = (open?: boolean) => ({
      blocks: [toggle('t', 'Sum', open), p('k', 'kid', 't'), p('x', 'after')],
    });
    it('is a real button wired to the body; open state is view-only (no onChange)', () => {
      const { editor, docs } = setup(doc(true));
      const btn = screen.getByRole('button', { name: 'Collapse' });
      const body = editor.querySelector('[data-container-id="t"] > div[id]')!;
      expect(btn).toHaveAttribute('type', 'button');
      expect(btn).toHaveAttribute('aria-expanded', 'true');
      expect(btn).toHaveAttribute('aria-controls', body.id);
      expect(btn.closest('[contenteditable="false"]')).not.toBeNull();
      expect(body).not.toHaveAttribute('hidden');
      expect(fireEvent.pointerDown(btn)).toBe(false); // never steals the caret
      fireEvent.click(btn);
      expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(body).toHaveAttribute('hidden');
      expect(docs).toHaveLength(0);
    });

    it('starts from defaultOpen: closed when unset', () => {
      const { editor } = setup(doc());
      expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
      expect(editor.querySelector('[data-container-id="t"] > div[id]')).toHaveAttribute('hidden');
    });

    it('uses the Russian labels', () => {
      setup(doc(true), {}, 'ru');
      expect(screen.getByRole('button', { name: 'Свернуть' })).toBeInTheDocument();
    });

    it('collapsing with the caret in the body moves the caret to the end of the summary', () => {
      const { editor } = setup(doc(true));
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="k"]')!.firstChild!, 1);
      fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
      expect(readSelection(editor)).toEqual(caret('t', 3));
    });

    it('collapsing with the caret elsewhere leaves it alone', () => {
      const { editor } = setup(doc(true));
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="x"]')!.firstChild!, 2);
      fireEvent.click(screen.getByRole('button', { name: 'Collapse' }));
      expect(readSelection(editor)).toEqual(caret('x', 2));
    });

    it('an edit that puts the caret in a closed body opens it (Enter at the end of the summary)', () => {
      const { editor, docs } = setup(doc(false));
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="t"]')!.firstChild!, 3);
      beforeInput(editor, 'insertParagraph');
      const first = docs.at(-1)!.blocks[1];
      expect(first.parent).toBe('t');
      expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(readSelection(editor)).toEqual(caret(first.id, 0));
    });

    it('a toggle created during the session starts open regardless of defaultOpen', () => {
      mockReadSelection.mockReturnValue(caret('x', 0));
      const { editor } = setup({ blocks: [p('x', '')] }, { blocks: { toggle: true } });
      const evt: Event & { clipboardData?: unknown } = new Event('paste', {
        bubbles: true,
        cancelable: true,
      });
      (evt as { clipboardData: unknown }).clipboardData = {
        getData: (t: string) =>
          t === 'text/html' ? '<details data-toggle><summary>S</summary><p>b</p></details>' : '',
      };
      act(() => {
        editor.dispatchEvent(evt);
      });
      expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
  });
});

describe('RichTextEditor container editing (DS-100/102)', () => {
  beforeEach(() => {
    mockReadSelection.mockReset();
  });
  type B = RichDoc['blocks'][number];
  const caret = (blockId: string, offset: number) => ({
    anchor: { blockId, offset },
    focus: { blockId, offset },
  });
  const p = (id: string, text: string, parent?: string): B => ({
    id,
    type: 'paragraph',
    inlines: [{ text, marks: [] }],
    ...(parent ? { parent } : {}),
  });
  const callout = (id: string, extra: Partial<B> = {}): B => ({
    id,
    type: 'callout',
    inlines: [{ text: '', marks: [] }],
    ...extra,
  });
  function beforeInput(editor: HTMLElement, inputType: string, data: string | null = null) {
    const evt = new Event('beforeinput', { bubbles: true, cancelable: true });
    Object.defineProperty(evt, 'inputType', { value: inputType });
    Object.defineProperty(evt, 'data', { value: data });
    act(() => {
      editor.dispatchEvent(evt);
    });
    return evt;
  }
  function caretAt(node: Node, offset: number) {
    const r = document.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  }
  function setup(
    initial: RichDoc,
    props: Record<string, unknown> = {},
    locale: 'en' | 'ru' = 'en',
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
          onEdit={(e: { kind: string }) => edits.push(e.kind)}
          {...props}
        />
      );
    }
    render(
      <I18nProvider locale={locale} messages={locale === 'ru' ? ru : undefined}>
        <Harness />
      </I18nProvider>,
    );
    return { editor: screen.getByRole('textbox'), docs, edits };
  }
  const undo = (editor: HTMLElement) =>
    act(() => {
      fireEvent.keyDown(editor, { key: 'z', code: 'KeyZ', metaKey: true });
    });
  const shape = (d: RichDoc) => d.blocks.map((b) => [b.id, b.type, b.parent]);

  describe('toolbar block dropdown', () => {
    it('offers Callout / Toggle only when enabled', async () => {
      const user = userEvent.setup();
      setup({ blocks: [p('a', 'one')] }, { toolbar: true });
      await user.click(screen.getByRole('button', { name: 'Text style' }));
      expect(screen.queryByRole('menuitem', { name: 'Callout' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Toggle' })).toBeNull();
    });

    it('Callout wraps the caret block as one undo step; undo restores structure and caret', async () => {
      const user = userEvent.setup();
      const { editor, docs, edits } = setup(
        { blocks: [p('a', 'one'), p('b', 'two')] },
        { toolbar: true, blocks: { callout: true, toggle: true } },
      );
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="a"]')!.firstChild!, 3);
      beforeInput(editor, 'insertText', '!');
      const typed = docs.at(-1)!;
      await user.click(screen.getByRole('button', { name: 'Text style' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Callout' }));
      const wrapped = docs.at(-1)!;
      expect(shape(wrapped)).toEqual([
        [wrapped.blocks[0].id, 'callout', undefined],
        ['a', 'paragraph', wrapped.blocks[0].id],
        ['b', 'paragraph', undefined],
      ]);
      expect(edits.at(-1)).toBe('other');
      expect(editor.querySelector('aside [data-block-id="a"]')).not.toBeNull();
      undo(editor);
      expect(docs.at(-1)).toEqual(typed);
      expect(editor.querySelector('aside')).toBeNull();
      expect(readSelection(editor)).toEqual(caret('a', 4));
    });

    it('Toggle turns a paragraph into the summary of a new toggle (the label shows Toggle)', async () => {
      const user = userEvent.setup();
      const { editor, docs } = setup(
        { blocks: [p('a', 'Title')] },
        { toolbar: true, blocks: { toggle: true } },
      );
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="a"]')!.firstChild!, 2);
      await user.click(screen.getByRole('button', { name: 'Text style' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Toggle' }));
      expect(shape(docs.at(-1)!)).toEqual([
        ['a', 'toggle', undefined],
        [docs.at(-1)!.blocks[1].id, 'paragraph', 'a'],
      ]);
      editor.focus();
      caretAt(editor.querySelector('[data-block-id="a"]')!.firstChild!, 2);
      act(() => {
        document.dispatchEvent(new Event('selectionchange'));
      });
      expect(screen.getByRole('button', { name: 'Text style' })).toHaveTextContent('Toggle');
    });

    it('in a toggle summary, Paragraph unwraps it (undo restores) and other types are disabled', async () => {
      const user = userEvent.setup();
      const initial: RichDoc = {
        blocks: [
          { id: 't', type: 'toggle', inlines: [{ text: 'Sum', marks: [] }] },
          p('k', 'kid', 't'),
        ],
      };
      const { editor, docs, edits } = setup(initial, {
        toolbar: true,
        blocks: { toggle: true },
      });
      // jsdom moves the DOM selection when the toolbar takes focus: pin the caret.
      mockReadSelection.mockReturnValue(caret('t', 1));
      editor.focus();
      act(() => {
        document.dispatchEvent(new Event('selectionchange'));
      });
      expect(screen.getByRole('button', { name: 'Text style' })).toHaveTextContent('Toggle');
      await user.click(screen.getByRole('button', { name: 'Text style' }));
      for (const name of ['Heading 1', 'Heading 2', 'Heading 3', 'Quote', 'Code block']) {
        expect(await screen.findByRole('menuitem', { name })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
      }
      await user.click(screen.getByRole('menuitem', { name: 'Paragraph' }));
      expect(shape(docs.at(-1)!)).toEqual([
        ['t', 'paragraph', undefined],
        ['k', 'paragraph', undefined],
      ]);
      expect(edits.at(-1)).toBe('other');
      undo(editor);
      expect(docs.at(-1)).toEqual(initial);
    });
  });

  describe('block menu', () => {
    async function openMenu(user: ReturnType<typeof userEvent.setup>, el: Element) {
      await user.hover(el as HTMLElement);
      await user.click(screen.getByRole('button', { name: 'Block actions' }));
    }

    it('Turn into → Callout wraps the block; Callout/Toggle hidden when disabled', async () => {
      const user = userEvent.setup();
      const { editor, docs } = setup(
        { blocks: [p('a', 'one')] },
        { blockControls: true, blocks: { callout: true } },
      );
      await openMenu(user, editor.querySelector('[data-block-id="a"]')!);
      await user.click(await screen.findByRole('menuitem', { name: 'Turn into' }));
      expect(screen.queryByRole('menuitem', { name: 'Toggle' })).toBeNull();
      await user.click(await screen.findByRole('menuitem', { name: 'Callout' }));
      expect(docs.at(-1)!.blocks.map((b) => b.type)).toEqual(['callout', 'paragraph']);
    });

    it('Unwrap on a callout child lifts its blocks out; undo restores the callout', async () => {
      const user = userEvent.setup();
      const initial: RichDoc = {
        blocks: [callout('c', { tone: 'warning' }), p('a', 'one', 'c'), p('b', 'two', 'c')],
      };
      const { editor, docs, edits } = setup(initial, { blockControls: true });
      await openMenu(user, editor.querySelector('[data-block-id="a"]')!);
      // A container is never "turned into" anything; only unwrapped.
      await user.click(await screen.findByRole('menuitem', { name: 'Unwrap' }));
      expect(shape(docs.at(-1)!)).toEqual([
        ['a', 'paragraph', undefined],
        ['b', 'paragraph', undefined],
      ]);
      expect(edits.at(-1)).toBe('other');
      undo(editor);
      expect(docs.at(-1)).toEqual(initial);
    });

    it('a toggle summary offers Unwrap but no Turn into', async () => {
      const user = userEvent.setup();
      const { editor, docs } = setup(
        {
          blocks: [
            { id: 't', type: 'toggle', inlines: [{ text: 'S', marks: [] }] },
            p('k', 'k', 't'),
          ],
        },
        { blockControls: true, blocks: { callout: true, toggle: true } },
      );
      await openMenu(user, editor.querySelector('[data-block-id="t"]')!);
      expect(screen.queryByRole('menuitem', { name: 'Turn into' })).toBeNull();
      expect(screen.queryByRole('menuitem', { name: 'Tone' })).toBeNull();
      await user.click(await screen.findByRole('menuitem', { name: 'Unwrap' }));
      expect(shape(docs.at(-1)!)).toEqual([
        ['t', 'paragraph', undefined],
        ['k', 'paragraph', undefined],
      ]);
    });

    it('Tone ▸ sets the enclosing callout tone (radio items, current one checked)', async () => {
      const user = userEvent.setup();
      const { editor, docs } = setup(
        { blocks: [callout('c'), p('a', 'one', 'c')] },
        { blockControls: true },
      );
      await openMenu(user, editor.querySelector('[data-block-id="a"]')!);
      await user.click(await screen.findByRole('menuitem', { name: 'Tone' }));
      expect(screen.getByRole('menuitemradio', { name: 'Info' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await user.click(screen.getByRole('menuitemradio', { name: 'Danger' }));
      expect(docs.at(-1)!.blocks[0].tone).toBe('danger');
    });

    it('Icon… opens an emoji picker for the callout; Remove icon clears it', async () => {
      const user = userEvent.setup();
      const { editor, docs } = setup(
        { blocks: [callout('c', { icon: '🔥' }), p('a', 'one', 'c')] },
        { blockControls: true },
      );
      await openMenu(user, editor.querySelector('[data-block-id="a"]')!);
      await user.click(await screen.findByRole('menuitem', { name: 'Icon…' }));
      const picker = await screen.findByRole('group', { name: 'Icon…' });
      await user.click(within(picker).getAllByRole('option')[0]);
      const picked = docs.at(-1)!.blocks[0].icon;
      expect(picked).toBeTruthy();
      expect(picked).not.toBe('🔥');
      expect(screen.queryByRole('group', { name: 'Icon…' })).toBeNull();
      await openMenu(user, editor.querySelector('[data-block-id="a"]')!);
      await user.click(await screen.findByRole('menuitem', { name: 'Icon…' }));
      await user.click(
        within(await screen.findByRole('group', { name: 'Icon…' })).getByRole('button', {
          name: 'Remove icon',
        }),
      );
      expect('icon' in docs.at(-1)!.blocks[0]).toBe(false);
    });

    it('labels in Russian', async () => {
      const user = userEvent.setup();
      const { editor } = setup(
        { blocks: [callout('c'), p('a', 'one', 'c')] },
        { blockControls: true, blocks: { callout: true, toggle: true } },
        'ru',
      );
      await user.hover(editor.querySelector('[data-block-id="a"]') as HTMLElement);
      await user.click(screen.getByRole('button', { name: 'Действия с блоком' }));
      expect(await screen.findByRole('menuitem', { name: 'Убрать контейнер' })).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Значок…' })).toBeInTheDocument();
      await user.click(screen.getByRole('menuitem', { name: 'Тон' }));
      expect(screen.getByRole('menuitemradio', { name: 'Предупреждение' })).toBeInTheDocument();
    });
  });

  describe('input rule', () => {
    it('">> " makes a toggle (one commit) only with toggles enabled; "> " stays a blockquote', () => {
      const on = setup({ blocks: [p('a', '>>Title')] }, { blocks: { toggle: true } });
      mockReadSelection.mockReturnValue(caret('a', 2));
      beforeInput(on.editor, 'insertText', ' ');
      expect(on.docs).toHaveLength(1);
      expect(shape(on.docs[0])).toEqual([
        ['a', 'toggle', undefined],
        [on.docs[0].blocks[1].id, 'paragraph', 'a'],
      ]);
      expect(on.docs[0].blocks[0].inlines[0].text).toBe('Title');
    });
    it('">> " without toggles enabled is plain text', () => {
      const off = setup({ blocks: [p('a', '>>')] });
      mockReadSelection.mockReturnValue(caret('a', 2));
      beforeInput(off.editor, 'insertText', ' ');
      expect(off.docs.at(-1)!.blocks[0]).toMatchObject({ type: 'paragraph' });
    });
  });

  describe('paste gating', () => {
    function paste(editor: HTMLElement, html: string) {
      const evt: Event & { clipboardData?: unknown } = new Event('paste', {
        bubbles: true,
        cancelable: true,
      });
      (evt as { clipboardData: unknown }).clipboardData = {
        getData: (t: string) => (t === 'text/html' ? html : ''),
        files: [],
      };
      act(() => {
        editor.dispatchEvent(evt);
      });
    }
    const html =
      '<aside data-callout data-tone="warning"><p>Careful</p></aside>' +
      '<details data-toggle><summary>More</summary><p>Hidden</p></details>';

    it('a pasted callout/toggle degrades to its text when the type is disabled', () => {
      const { editor, docs } = setup({ blocks: [p('x', '')] });
      mockReadSelection.mockReturnValue(caret('x', 0));
      paste(editor, html);
      const blocks = docs.at(-1)!.blocks;
      expect(blocks.some((b) => b.type === 'callout' || b.type === 'toggle')).toBe(false);
      expect(blocks.map((b) => b.inlines.map((r) => r.text).join('')).filter(Boolean)).toEqual([
        'Careful',
        'More',
        'Hidden',
      ]);
      expect(blocks.every((b) => b.parent === undefined)).toBe(true);
    });

    it('an enabled type pastes as-is; a disabled one still degrades', () => {
      const { editor, docs } = setup({ blocks: [p('x', '')] }, { blocks: { callout: true } });
      mockReadSelection.mockReturnValue(caret('x', 0));
      paste(editor, html);
      const types = docs.at(-1)!.blocks.map((b) => b.type);
      expect(types).toContain('callout');
      expect(types).not.toContain('toggle');
    });

    it('`value` renders containers as-is even with every type disabled', () => {
      const { editor } = setup({ blocks: [callout('c'), p('a', 'in', 'c')] });
      expect(editor.querySelector('aside [data-block-id="a"]')).not.toBeNull();
    });
  });

  describe('slash menu', () => {
    it('lists Callout and Toggle only when enabled', async () => {
      mockReadSelection.mockReturnValue(caret('a', 1));
      setup({ blocks: [p('a', '/')] }, { slashMenu: true });
      const listbox = await screen.findByRole('listbox', { name: 'Insert block' });
      expect(within(listbox).queryByRole('option', { name: /Callout/ })).toBeNull();
      expect(within(listbox).queryByRole('option', { name: /Toggle/ })).toBeNull();
    });
    it('picking Callout wraps the block (the /query stripped) as one edit', async () => {
      mockReadSelection.mockReturnValue(caret('a', 5));
      const { docs } = setup(
        { blocks: [p('a', '/call')] },
        { slashMenu: true, blocks: { callout: true, toggle: true } },
      );
      const listbox = await screen.findByRole('listbox', { name: 'Insert block' });
      await userEvent.click(within(listbox).getByRole('option', { name: /Callout/ }));
      expect(docs).toHaveLength(1);
      expect(docs[0].blocks.map((b) => [b.type, b.inlines[0].text])).toEqual([
        ['callout', ''],
        ['paragraph', ''],
      ]);
    });
  });
});
