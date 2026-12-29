import { createRef, useState } from 'react';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Field } from '../Field';
import { I18nProvider } from '../../i18n/I18nProvider';
import { ru } from '../../i18n/ru';
import { CodeInput } from './CodeInput';
import type { CodeInputProps, CodeInputSuggest } from './types';

const OPTIONS = [
  { label: 'height', insert: 'height', description: 'Product height' },
  { label: 'heightMax', insert: 'heightMax' },
  { label: 'if', insert: 'if()', caret: 3 },
];

/** Offers names that start with the word before the caret; a choice replaces the whole word. */
const suggestNames: CodeInputSuggest = (value, caret, { explicit }) => {
  const typed = /[a-z]*$/i.exec(value.slice(0, caret))![0];
  const rest = /^[a-z]*/i.exec(value.slice(caret))![0];
  if (!typed && !explicit) return null;
  return {
    from: caret - typed.length,
    to: caret + rest.length,
    options: OPTIONS.filter((o) => o.label.startsWith(typed)),
  };
};

type HostProps = Partial<CodeInputProps> & { initial?: string };

/** Keeps the value, and has a button that replaces it from outside. */
function Host({ initial = '', onChange, ...props }: HostProps) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CodeInput
        aria-label="Formula"
        suggest={suggestNames}
        {...props}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
      <button onClick={() => setValue(value === 'other' ? initial : 'other')}>Replace</button>
    </>
  );
}

const field = () => screen.getByLabelText<HTMLTextAreaElement>('Formula');
const layer = () => field().parentElement!.querySelector('[aria-hidden="true"]')!;
const list = () => screen.queryByRole('listbox');
const labels = () => screen.queryAllByRole('option').map((o) => o.textContent);
const activeOption = () => document.getElementById(field().getAttribute('aria-activedescendant')!);

/** Renders the host with the caret after `initial`. */
function setup(props: HostProps = {}) {
  const user = userEvent.setup();
  render(<Host {...props} />);
  field().focus();
  field().setSelectionRange(field().value.length, field().value.length);
  return user;
}

describe('CodeInput', () => {
  it('round-trips the value and is a plain textbox without `suggest`', async () => {
    const onChange = vi.fn();
    const user = setup({ suggest: undefined, onChange });
    await user.keyboard('a+1');
    expect(onChange).toHaveBeenLastCalledWith('a+1');
    expect(screen.getByRole('textbox', { name: 'Formula' })).toHaveValue('a+1');
    expect(field()).not.toHaveAttribute('aria-expanded');
    expect(field()).not.toHaveAttribute('aria-invalid');
  });

  it('forwards the ref and native attributes to the textarea, className and style to the root', () => {
    const ref = createRef<HTMLTextAreaElement>();
    render(
      <CodeInput
        ref={ref}
        value=""
        onChange={() => {}}
        aria-label="Formula"
        name="width"
        spellCheck
        className="external"
        style={{ maxWidth: 100 }}
      />,
    );
    expect(ref.current).toBe(field());
    expect(field()).toHaveAttribute('name', 'width');
    expect(field()).toHaveAttribute('autocomplete', 'off');
    expect(field()).toHaveAttribute('spellcheck', 'true');
    const root = field().parentElement!;
    expect(root).toHaveClass('external');
    expect(root.className).toMatch(/root/);
    expect(root).toHaveStyle({ maxWidth: '100px' });
  });

  it.each(['sm', 'md', 'lg'] as const)('applies size %s', (size) => {
    setup({ size });
    expect(field().parentElement!.className).toContain(`size-${size}`);
  });

  it('defaults to size md', () => {
    setup();
    expect(field().parentElement!.className).toContain('size-md');
  });

  it('takes no input when disabled or read-only', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<Host disabled onChange={onChange} />);
    expect(field()).toBeDisabled();
    await user.type(field(), 'x');
    unmount();
    render(<Host readOnly initial="a" onChange={onChange} />);
    await user.type(field(), 'x');
    await user.paste('a\nb');
    expect(field()).toHaveValue('a');
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('text layer', () => {
    it('draws the value with a class per token and error', () => {
      setup({
        initial: 'a+1',
        tokens: [
          { start: 0, end: 1, kind: 'name' },
          { start: 2, end: 3, kind: 'number' },
        ],
        errors: [{ start: 2, end: 3 }],
      });
      expect(layer()).toHaveTextContent('a+1');
      expect(screen.getByText('a', { selector: 'span' }).className).toMatch(/name/);
      expect(screen.getByText('1', { selector: 'span' }).className).toMatch(/number.*error/);
    });

    it('loses no text while errors lag behind the value', async () => {
      const user = setup({ initial: 'a + (', errors: [{ start: 4, end: 5 }] });
      await user.keyboard('{Backspace}{Backspace}');
      expect(layer().textContent).toBe('a +');
    });

    it.each([
      ['', '\u200b'],
      ['a\n', 'a\n\u200b'],
    ])('keeps a line box for the last line of %j', (initial, text) => {
      setup({ initial });
      expect(layer().textContent).toBe(text);
    });
  });

  describe('errors and description', () => {
    it.each<[string, Partial<CodeInputProps>]>([
      ['invalid', { invalid: true }],
      ['an error', { errors: [{ start: 0, end: 0 }] }],
      ['an error, although `invalid` is false', { invalid: false, errors: [{ start: 0, end: 0 }] }],
    ])('%s sets aria-invalid and the invalid class', (_name, props) => {
      setup(props);
      expect(field()).toHaveAttribute('aria-invalid', 'true');
      expect(field().parentElement!.className).toMatch(/invalid/);
    });

    it('describes the field with the messages, after the consumer’s description', () => {
      render(<p id="hint">In millimetres.</p>);
      setup({
        initial: 'a+b',
        'aria-describedby': 'hint',
        errors: [
          { start: 0, end: 1, message: 'No name a' },
          { start: 1, end: 2 },
          { start: 2, end: 3, message: 'No name b' },
        ],
      });
      expect(field()).toHaveAccessibleDescription('In millimetres. No name a; No name b');
    });

    it('references no description when no error has a message', () => {
      setup({ initial: 'a', errors: [{ start: 0, end: 1 }] });
      expect(field()).not.toHaveAttribute('aria-describedby');
    });

    it('takes its label, error and invalid state from Field', () => {
      render(
        <Field label="Width" error="No such name">
          <CodeInput value="a" onChange={() => {}} />
        </Field>,
      );
      const input = screen.getByRole('textbox', { name: 'Width' });
      expect(input).toHaveAccessibleDescription('No such name');
      expect(input).toBeInvalid();
    });

    it('stays invalid from `errors` in a Field without an error', () => {
      render(
        <Field label="Width">
          <CodeInput value="a" onChange={() => {}} errors={[{ start: 0, end: 1 }]} />
        </Field>,
      );
      expect(screen.getByRole('textbox', { name: 'Width' })).toBeInvalid();
    });
  });

  describe('opening the list', () => {
    it('opens on typed text and marks the first option', async () => {
      const suggest = vi.fn(suggestNames);
      const user = setup({ suggest });
      expect(field()).toHaveAttribute('role', 'combobox');
      expect(field()).toHaveAttribute('aria-expanded', 'false');
      expect(field()).not.toHaveAttribute('aria-controls');
      await user.keyboard('he');
      expect(suggest).toHaveBeenLastCalledWith('he', 2, { explicit: false });
      expect(labels()).toEqual(['heightProduct height', 'heightMax']);
      expect(field()).toHaveAttribute('aria-expanded', 'true');
      expect(field()).toHaveAttribute('aria-controls', list()!.id);
      expect(activeOption()).toHaveTextContent('height');
      expect(list()).toHaveAccessibleName('Suggestions');
    });

    it('names the list in the active locale', async () => {
      const user = userEvent.setup();
      render(
        <I18nProvider locale="ru" messages={ru}>
          <Host />
        </I18nProvider>,
      );
      await user.type(field(), 'he');
      expect(list()).toHaveAccessibleName('Подсказки');
    });

    it('stays closed on focus, deletion and paste', async () => {
      const user = setup({ initial: 'hei' });
      await user.click(field());
      expect(list()).toBeNull();
      await user.keyboard('{Backspace}');
      expect(list()).toBeNull();
      await user.paste('i');
      expect(field()).toHaveValue('hei');
      expect(list()).toBeNull();
    });

    it.each(['{Control>} {/Control}', '{Alt>}{ArrowDown}{/Alt}'])('opens on %s', async (keys) => {
      const suggest = vi.fn(suggestNames);
      const user = setup({ suggest });
      await user.keyboard(keys);
      expect(suggest).toHaveBeenLastCalledWith('', 0, { explicit: true });
      expect(labels()).toHaveLength(3);
      expect(field()).toHaveValue('');
    });

    it('does not open when read-only', async () => {
      const user = setup({ readOnly: true });
      await user.keyboard('{Control>} {/Control}');
      expect(list()).toBeNull();
    });

    it('offers only what fits in maxLength', async () => {
      const user = setup({ maxLength: 6 });
      await user.keyboard('he');
      expect(labels()).toEqual(['heightProduct height']);
    });

    it('shows no list when nothing fits in maxLength', async () => {
      const user = setup({ maxLength: 5 });
      await user.keyboard('he');
      expect(list()).toBeNull();
    });
  });

  describe('using the list', () => {
    it('moves through the options with the arrows and wraps', async () => {
      const user = setup();
      await user.keyboard('he{ArrowDown}');
      expect(activeOption()).toHaveTextContent('heightMax');
      expect(activeOption()).toHaveAttribute('aria-selected', 'true');
      await user.keyboard('{ArrowDown}');
      expect(activeOption()).toHaveTextContent('Product height');
      await user.keyboard('{ArrowUp}');
      expect(activeOption()).toHaveTextContent('heightMax');
    });

    it.each(['{Enter}', '{Tab}'])('accepts with %s', async (key) => {
      const onChange = vi.fn();
      const user = setup({ onChange });
      await user.keyboard(`he{ArrowDown}${key}`);
      expect(field()).toHaveValue('heightMax');
      expect(onChange).toHaveBeenLastCalledWith('heightMax');
      expect(field().selectionStart).toBe(9);
      expect(field()).toHaveFocus();
      expect(list()).toBeNull();
    });

    it('puts the caret where the option says', async () => {
      const user = setup();
      await user.keyboard('i{Enter}');
      expect(field()).toHaveValue('if()');
      expect([field().selectionStart, field().selectionEnd]).toEqual([3, 3]);
    });

    it('replaces the whole from..to range', async () => {
      const user = setup({ initial: '2*hight+1' });
      field().setSelectionRange(3, 3);
      await user.keyboard('e{ArrowDown}{Enter}');
      expect(field()).toHaveValue('2*heightMax+1');
      expect(field().selectionStart).toBe(11);
    });

    it('accepts a click and keeps focus', async () => {
      const user = setup();
      await user.keyboard('he');
      await user.click(screen.getByRole('option', { name: 'heightMax' }));
      expect(field()).toHaveValue('heightMax');
      expect(field()).toHaveFocus();
      expect(list()).toBeNull();
      // The option unmounted on mousedown, so React missed the mouseup and would
      // hold back `onSelect` in the tests below. In a browser it lands on the page.
      fireEvent.mouseUp(field());
    });

    it('inserts through execCommand, which keeps the browser’s undo', async () => {
      const execCommand = vi.fn(() => true);
      document.execCommand = execCommand;
      try {
        const user = setup({ initial: '1+' });
        await user.keyboard('he');
        execCommand.mockImplementationOnce(() => {
          expect([field().selectionStart, field().selectionEnd]).toEqual([2, 4]);
          return true;
        });
        await user.keyboard('{Enter}');
        expect(execCommand).toHaveBeenCalledExactlyOnceWith('insertText', false, 'height');
      } finally {
        delete (document as Partial<Document>).execCommand;
      }
    });

    it('updates while deleting', async () => {
      const user = setup();
      await user.keyboard('heightM');
      expect(labels()).toHaveLength(1);
      await user.keyboard('{Backspace}');
      expect(labels()).toHaveLength(2);
    });

    it('Escape closes the list and keeps the value', async () => {
      const user = setup();
      await user.keyboard('he{Escape}');
      expect(list()).toBeNull();
      expect(field()).toHaveValue('he');
    });

    it('Shift+Tab leaves without accepting', async () => {
      const user = setup();
      await user.keyboard('he{Shift>}{Tab}{/Shift}');
      expect(field()).toHaveValue('he');
      expect(field()).not.toHaveFocus();
      expect(list()).toBeNull();
    });

    it('Tab leaves when no list is open', async () => {
      const user = setup();
      await user.keyboard('he{Escape}{Tab}');
      expect(field()).toHaveValue('he');
      expect(field()).not.toHaveFocus();
    });

    it('Tab leaves when the option is already typed in full', async () => {
      const user = setup();
      await user.keyboard('height{Tab}');
      expect(field()).toHaveValue('height');
      expect(field()).not.toHaveFocus();
    });

    it('Enter only closes the list when the option is already typed in full', async () => {
      const onChange = vi.fn();
      const user = setup({ multiline: true, onChange });
      await user.keyboard('height');
      onChange.mockClear();
      await user.keyboard('{Enter}');
      expect(list()).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(field()).toHaveFocus();
    });

    it.each(['Enter', 'Tab', 'ArrowDown', 'Escape'])(
      'leaves %s to the input method while composing',
      async (key) => {
        const user = setup();
        await user.keyboard('he');
        const event = createEvent.keyDown(field(), { key, isComposing: true });
        fireEvent(field(), event);
        expect(event.defaultPrevented).toBe(false);
        expect(field()).toHaveValue('he');
        expect(activeOption()).toHaveTextContent('Product height');
      },
    );

    it('leaves Safari’s Enter that ends a composition alone', async () => {
      const user = setup();
      await user.keyboard('he');
      fireEvent.keyDown(field(), { key: 'Enter', keyCode: 229 });
      expect(field()).toHaveValue('he');
    });

    it('lets a consumer’s onKeyDown take a key', async () => {
      const user = setup({ onKeyDown: (e) => e.key === 'Enter' && e.preventDefault() });
      await user.keyboard('he{Enter}');
      expect(field()).toHaveValue('he');
      expect(list()).toBeInTheDocument();
    });
  });

  describe('closing the list', () => {
    it('closes when the caret moves', async () => {
      const user = setup();
      await user.keyboard('he{ArrowLeft}');
      expect(list()).toBeNull();
    });

    it('closes on blur', async () => {
      const user = setup();
      await user.keyboard('he');
      await user.click(document.body);
      expect(list()).toBeNull();
    });

    it('closes for good when the value changes from outside, and inserts nothing', async () => {
      const user = setup({ initial: 'h' });
      await user.keyboard('{Control>} {/Control}');
      expect(list()).toBeInTheDocument();
      // fireEvent: a real click would close the list by moving focus.
      fireEvent.click(screen.getByText('Replace'));
      expect(list()).toBeNull();
      await user.keyboard('{Enter}');
      expect(field()).toHaveValue('other');
      fireEvent.click(screen.getByText('Replace'));
      expect(field()).toHaveValue('h');
      expect(list()).toBeNull();
    });

    it('does not come back after readOnly went on and off', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<Host />);
      field().focus();
      await user.keyboard('he');
      expect(list()).toBeInTheDocument();
      rerender(<Host readOnly />);
      expect(list()).toBeNull();
      rerender(<Host />);
      expect(list()).toBeNull();
    });

    it('stays open, without a render loop, when the parent passes new arrays and functions', async () => {
      let renders = 0;
      function Fresh({ tick }: { tick: number }) {
        renders += 1;
        return (
          <Host
            data-tick={tick}
            tokens={[{ start: 0, end: 1, kind: 'name' }]}
            errors={[{ start: 0, end: 1 }]}
            suggest={(...args) => suggestNames(...args)}
          />
        );
      }
      const user = userEvent.setup();
      const { rerender } = render(<Fresh tick={0} />);
      await user.type(field(), 'he{ArrowDown}');
      rerender(<Fresh tick={1} />);
      rerender(<Fresh tick={2} />);
      expect(renders).toBe(3);
      expect(activeOption()).toHaveTextContent('heightMax');
    });
  });

  describe('line breaks', () => {
    it('Enter adds none', async () => {
      const user = setup({ suggest: undefined, initial: 'a' });
      await user.keyboard('{Enter}');
      expect(field()).toHaveValue('a');
    });

    it('Enter adds one with `multiline`', async () => {
      const user = setup({ suggest: undefined, initial: 'a', multiline: true });
      await user.keyboard('{Enter}');
      expect(field()).toHaveValue('a\n');
    });

    it.each([
      ['a\n+ b\n', 'a + b'],
      ['a\r\n+ b\r\n', 'a + b'],
    ])('pastes %j on one line', async (text, pasted) => {
      const user = setup({ initial: '()' });
      field().setSelectionRange(1, 1);
      await user.paste(text);
      expect(field()).toHaveValue(`(${pasted})`);
      expect(field().selectionStart).toBe(1 + pasted.length);
    });

    it('pastes them unchanged with `multiline`', async () => {
      const user = setup({ multiline: true });
      await user.paste('a\n+ b\n');
      expect(field()).toHaveValue('a\n+ b\n');
    });

    it('never rewrites a stored value that has them', () => {
      const onChange = vi.fn();
      setup({ initial: 'a\n+ b', onChange });
      expect(field()).toHaveValue('a\n+ b');
      expect(layer().textContent).toBe('a\n+ b');
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
