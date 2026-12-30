import { readFileSync as readTouchTokens } from 'node:fs';
import { resolve as resolveTouchTokens } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { LiquidEditor } from './LiquidEditor';
import { I18nProvider } from '../../i18n';
import { DEFAULT_LIQUID_FILTERS } from '../../index';
import { DEFAULT_LIQUID_FILTERS as EDITOR_DEFAULT_FILTERS } from './liquidFilters';
import type { LiquidVariable } from './types';

const VARS: LiquidVariable[] = [
  { code: 'first_name', label: 'First name', type: 'text', group: 'Built-in' },
  { code: 'last_name', label: 'Last name', type: 'text', group: 'Built-in' },
  { code: 'score', label: 'Score', type: 'number', group: 'Custom fields' },
];

function renderEditor(ui: ReactElement) {
  return render(<I18nProvider locale="en">{ui}</I18nProvider>);
}

// A controlled harness so onChange round-trips like a real consumer.
function Harness({ initial = '', ...rest }: { initial?: string } & Record<string, unknown>) {
  const [value, setValue] = useState(initial);
  return <LiquidEditor value={value} onChange={setValue} variables={VARS} {...rest} />;
}

describe('LiquidEditor', () => {
  it('renders a textarea with the value', () => {
    renderEditor(<LiquidEditor value="{{ first_name }}" onChange={() => {}} />);
    expect(screen.getByRole('combobox')).toHaveValue('{{ first_name }}');
  });

  it('uses the default aria-label when none is supplied', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} />);
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Liquid template');
  });

  it('respects a supplied aria-label over the default', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} aria-label="Email body" />);
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Email body');
  });

  it('round-trips controlled typing', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox');
    await user.type(ta, 'hello');
    expect(ta).toHaveValue('hello');
  });

  it('forwards ref to the textarea', () => {
    const ref = { current: null as HTMLTextAreaElement | null };
    renderEditor(<LiquidEditor ref={ref} value="" onChange={() => {}} />);
    expect(ref.current).toBeInstanceOf(HTMLTextAreaElement);
  });

  it('merges className onto the root', () => {
    const { container } = renderEditor(
      <LiquidEditor value="" onChange={() => {}} className="custom" />,
    );
    expect(container.querySelector('.custom')).not.toBeNull();
  });

  it('sets the combobox ARIA contract on the textarea', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} />);
    const ta = screen.getByRole('combobox');
    expect(ta).toHaveAttribute('aria-autocomplete', 'list');
    expect(ta).toHaveAttribute('aria-expanded', 'false');
    // aria-controls is only present while the listbox is open.
    expect(ta).not.toHaveAttribute('aria-controls');
  });

  it('shows the line-number gutter by default and hides it when disabled', () => {
    // The gutter is aria-hidden, so query the rendered text content directly.
    // Default whitespace normalization collapses the newline-joined numbers,
    // so match the raw textContent of the gutter <div> instead.
    const isGutter = (_content: string, el: Element | null) =>
      el?.tagName === 'DIV' && el.textContent === '1\n2\n3';
    const { rerender, container } = renderEditor(
      <LiquidEditor value={'a\nb\nc'} onChange={() => {}} />,
    );
    expect(screen.getByText(isGutter)).toBeInTheDocument();
    rerender(
      <I18nProvider locale="en">
        <LiquidEditor value={'a\nb\nc'} onChange={() => {}} showLineNumbers={false} />
      </I18nProvider>,
    );
    expect([...container.querySelectorAll('div')].some((d) => d.textContent === '1\n2\n3')).toBe(
      false,
    );
  });

  it('flags an unknown variable in the footer', () => {
    renderEditor(<LiquidEditor value="{{ first_naem }}" onChange={() => {}} variables={VARS} />);
    expect(screen.getByText(/Unknown variable/)).toHaveTextContent('first_naem');
  });

  it('does not flag when flagUnknownVariables is false', () => {
    renderEditor(
      <LiquidEditor
        value="{{ nope }}"
        onChange={() => {}}
        variables={VARS}
        flagUnknownVariables={false}
      />,
    );
    expect(screen.queryByText(/Unknown variable/)).not.toBeInTheDocument();
  });

  it('renders an external error in the footer and sets aria-invalid', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} invalid error="Liquid syntax error" />);
    expect(screen.getByText('Liquid syntax error')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-invalid', 'true');
  });

  it('associates the error footer with the textarea via aria-describedby', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} invalid error="Liquid syntax error" />);
    const ta = screen.getByRole('combobox');
    const describedby = ta.getAttribute('aria-describedby');
    expect(describedby).toBeTruthy();
    expect(document.getElementById(describedby!)).toHaveTextContent('Liquid syntax error');
  });

  it('merges a consumer aria-describedby with the footer description', () => {
    renderEditor(
      <LiquidEditor
        value="{{ nope }}"
        onChange={() => {}}
        variables={VARS}
        aria-describedby="ext-help"
      />,
    );
    const describedby = screen.getByRole('combobox').getAttribute('aria-describedby') ?? '';
    expect(describedby.split(' ')).toContain('ext-help');
    // the footer id is also present
    expect(describedby.split(' ').length).toBeGreaterThan(1);
  });

  it('renders the preview pane with content', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} preview="Ada SMITH" />);
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByText('Ada SMITH')).toBeInTheDocument();
  });

  it('shows the rendering state when previewStatus is loading', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} previewStatus="loading" />);
    expect(screen.getByText('Rendering…')).toBeInTheDocument();
  });

  it('shows the error state when previewStatus is error', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} previewStatus="error" />);
    expect(screen.getByText('Could not render preview')).toBeInTheDocument();
  });

  it('insert-variable menu supports typeahead on the rich item labels', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    await screen.findByRole('menuitem', { name: /First name/ });
    await user.keyboard('l');
    expect(screen.getByRole('menuitem', { name: /Last name/ })).toHaveFocus();
  });

  it('exposes the variable-insert menu and inserts at the end', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    // Exact match would break now that the "text" type tag rides the item's
    // trailing shortcut slot and folds into its accessible name.
    await user.click(await screen.findByRole('menuitem', { name: /First name/ }));
    const ta = screen.getByRole('combobox');
    await screen.findByDisplayValue('{{ first_name }}');
    expect(ta).toHaveValue('{{ first_name }}');
  });

  it('opens autocomplete inside an output tag and accepts on Enter', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    // userEvent treats `{` as a special-key delimiter — escape each literal
    // brace by doubling it, so `{{{{ fir` types the literal text `{{ fir`.
    await user.type(ta, '{{{{ fir');
    // Listbox appears with the matching variable.
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /First name/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    // The completion replaces the partial word.
    await screen.findByDisplayValue('{{ first_name');
    expect(ta).toHaveValue('{{ first_name');
    // Menu closed after accept.
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('inserts the clicked suggestion, not the keyboard-active one', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    // `{{{{ ` types the literal `{{ ` — an empty query opens the full list,
    // with the FIRST option keyboard-active.
    await user.type(ta, '{{{{ ');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    // Click a NON-active option (last_name) — it must win over the active first_name.
    await user.click(screen.getByRole('option', { name: /Last name/ }));
    await screen.findByDisplayValue('{{ last_name');
    expect(ta).toHaveValue('{{ last_name');
  });

  it('ArrowDown moves the active suggestion and accepts the navigated one', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    // `{{{{ ` types the literal `{{ ` — empty query opens the full list with the
    // first option active. ArrowDown must move the active row to the second.
    await user.type(ta, '{{{{ ');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    // Second option is last_name — accepting must insert THAT, not the first.
    await screen.findByDisplayValue('{{ last_name');
    expect(ta).toHaveValue('{{ last_name');
  });

  it('scrolls the active suggestion into view as keyboard nav moves it', async () => {
    const user = userEvent.setup();
    // jsdom doesn't implement scrollIntoView at all, so define a spy (the
    // component calls it optionally). Proves the active option is kept in view
    // when ArrowDown changes the active row.
    const scrollSpy = vi.fn();
    const proto = HTMLElement.prototype as unknown as { scrollIntoView?: () => void };
    const had = 'scrollIntoView' in proto;
    proto.scrollIntoView = scrollSpy;
    try {
      renderEditor(<Harness />);
      const ta = screen.getByRole('combobox');
      await user.click(ta);
      await user.type(ta, '{{{{ ');
      expect(await screen.findByRole('listbox')).toBeInTheDocument();
      scrollSpy.mockClear();
      await user.keyboard('{ArrowDown}');
      // The newly-active option scrolled itself into view.
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });
    } finally {
      if (!had) delete proto.scrollIntoView;
    }
  });

  it('closes autocomplete on Escape without bubbling', async () => {
    const user = userEvent.setup();
    const onParentEscape = vi.fn();
    renderEditor(
      <div onKeyDown={(e) => e.key === 'Escape' && onParentEscape()}>
        <Harness />
      </div>,
    );
    const ta = screen.getByRole('combobox');
    // `{{{{ fir` types the literal `{{ fir` (each `{` escaped by doubling).
    await user.type(ta, '{{{{ fir');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onParentEscape).not.toHaveBeenCalled();
  });

  it('respects readOnly (no edits, no insert)', async () => {
    const user = userEvent.setup();
    renderEditor(<LiquidEditor value="locked" onChange={() => {}} readOnly variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.type(ta, 'x');
    expect(ta).toHaveValue('locked');
  });

  it('renders toolbarActions in the toolbar, before the Insert variable button', () => {
    renderEditor(
      <LiquidEditor
        value=""
        onChange={() => {}}
        variables={VARS}
        toolbarActions={<button type="button">Docs</button>}
      />,
    );
    const docs = screen.getByRole('button', { name: 'Docs' });
    const insert = screen.getByRole('button', { name: 'Insert variable' });
    expect(docs).toBeInTheDocument();
    // Docs comes before Insert variable in DOM order (both right-aligned).
    expect(docs.compareDocumentPosition(insert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The spacer is the first toolbar child → actions + Insert are pushed right.
    const toolbar = docs.parentElement!;
    expect(toolbar.firstElementChild?.tagName).toBe('SPAN');
    expect(toolbar.firstElementChild).toBeEmptyDOMElement();
    // Insert variable is the bordered "secondary" button.
    expect(insert.className).toMatch(/secondary/);
  });

  it('does not render toolbarActions when the toolbar is hidden', () => {
    renderEditor(
      <LiquidEditor
        value=""
        onChange={() => {}}
        showToolbar={false}
        toolbarActions={<button type="button">Docs</button>}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Docs' })).not.toBeInTheDocument();
  });
});

describe('descriptions + collection tag in autocomplete (#304)', () => {
  const VARS: LiquidVariable[] = [
    { code: 'event.type', label: 'Event type', description: 'The journal event type' },
    { code: 'record.associations', label: 'Associations', collection: true },
  ];

  it('renders the description as a second line in suggestions', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ ');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('The journal event type')).toBeInTheDocument();
  });

  // The autocomplete builds its items in `useLiquidAutocomplete`, a SECOND
  // reader of the same `LiquidVariable.label` the insert menu reads. Fixing
  // only the menu left `label: ''` rendering a blank `role="option"` here,
  // while `types.ts` and docs/accessible-names.md both promised `''` means unset.
  it('treats an empty variable label as unset in the autocomplete too', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={[{ code: 'blank_one', label: '' }]} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ ');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('option')).toHaveAccessibleName('blank_one');
  });

  it('renders a "list" tag for collection variables', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ ');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('list')).toBeInTheDocument();
  });
});

describe('insert menu with grouped palette (#304)', () => {
  const VARS = [
    { code: 'event.type', label: 'Event type', description: 'The journal event type' },
    { code: 'record.associations', label: 'Associations', collection: true },
  ];

  it('inserts a for-loop snippet for collection variables, caret after {{ item }}', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    // A controlled harness (not a bare onChange spy), so the new value stays in
    // the field and the caret has a place in it.
    function Controlled() {
      const [value, setValue] = useState('');
      return (
        <LiquidEditor
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
          variables={VARS}
        />
      );
    }
    render(<Controlled />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    await user.click(screen.getByRole('menuitem', { name: /Associations/ }));
    const expected = '{% for item in record.associations %}{{ item }}{% endfor %}';
    expect(onChange).toHaveBeenCalledWith(expected);
    const ta = (await screen.findByDisplayValue(expected)) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(ta.selectionStart).toBe('{% for item in record.associations %}{{ item }}'.length);
    });
  });

  it('inserts {{ code }} for non-collection variables', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<LiquidEditor value="" onChange={onChange} variables={VARS} />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    // A lone dotted code is a flat top-level item, not a sub-menu.
    await user.click(screen.getByRole('menuitem', { name: /Event type/ }));
    expect(onChange).toHaveBeenCalledWith('{{ event.type }}');
  });

  // `code` is the fallback precisely so every menu item has something
  // readable; `label: ''` used to defeat it and render a blank menuitem whose
  // only name came from the description line beside it. Exact name, since a
  // description-only name is non-empty and would pass a loose assertion.
  it('treats an empty variable label as unset in the insert menu', async () => {
    const user = userEvent.setup();
    render(
      <LiquidEditor value="" onChange={() => {}} variables={[{ code: 'blank_one', label: '' }]} />,
    );
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(screen.getByRole('menuitem', { name: /blank_one/ })).toHaveAccessibleName('blank_one');
  });

  it('shows the description line in the insert menu', async () => {
    const user = userEvent.setup();
    render(<LiquidEditor value="" onChange={() => {}} variables={VARS} />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(await screen.findByText('The journal event type')).toBeInTheDocument();
  });

  it('does not flag its own for-loop snippet as an unknown variable', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    await user.click(screen.getByRole('menuitem', { name: /Associations/ }));
    await screen.findByDisplayValue('{% for item in record.associations %}{{ item }}{% endfor %}');
    expect(screen.queryByText(/Unknown variable/)).not.toBeInTheDocument();
  });
});

describe('footer caret description (#304)', () => {
  const VARS: LiquidVariable[] = [
    { code: 'event.type', label: 'Event type', description: 'The journal event type' },
  ];

  it('shows label — description when the caret is inside the reference', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ event.type');
    expect(await screen.findByText('Event type — The journal event type')).toBeInTheDocument();
  });

  it('unknown-variable warning wins over the description', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ bogus }}}} {{{{ event.type');
    expect(screen.getByText('Unknown variable "bogus"')).toBeInTheDocument();
    expect(screen.queryByText('Event type — The journal event type')).toBeNull();
  });

  it('the error prop wins over the description', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} error="Liquid syntax error" />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ event.type');
    expect(screen.getByText('Liquid syntax error')).toBeInTheDocument();
    expect(screen.queryByText('Event type — The journal event type')).toBeNull();
  });

  it('hides the description when the caret moves out of the reference', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ event.type');
    expect(await screen.findByText('Event type — The journal event type')).toBeInTheDocument();
    // Close the tag and keep typing — the caret is now past the reference.
    await user.type(ta, ' }}}} and more');
    expect(screen.queryByText('Event type — The journal event type')).toBeNull();
  });

  it('styles the description footer as info, not danger', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ event.type');
    const footer = await screen.findByText('Event type — The journal event type');
    expect(footer.className).toMatch(/footerInfo/);
  });

  it('does NOT style the unknown-variable warning as info', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={VARS} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ bogus');
    const footer = screen.getByText('Unknown variable "bogus"');
    expect(footer.className).not.toMatch(/footerInfo/);
    expect(footer.className).toMatch(/footer/);
  });
});

describe('LiquidEditor — empty aria-label', () => {
  it('falls back to the default name when aria-label is an empty string', () => {
    renderEditor(<LiquidEditor value="" onChange={() => {}} aria-label="" />);
    expect(screen.getByRole('combobox')).toHaveAccessibleName('Liquid template');
  });
});

describe('insert tag menu (#749)', () => {
  const IF_ITEM = /^if Show content only when a condition is true/;

  it('inserts an if block at the caret with the caret in the condition', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness initial="Hi " />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    ta.setSelectionRange(3, 3);
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    await user.click(await screen.findByRole('menuitem', { name: IF_ITEM }));
    await waitFor(() => expect(ta.selectionStart).toBe('Hi {% if '.length));
    expect(ta).toHaveValue('Hi {% if  %}{% endif %}');
  });

  it('wraps the selected text as the block body', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness initial="Hello" />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    ta.setSelectionRange(0, 5);
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    await user.click(await screen.findByRole('menuitem', { name: IF_ITEM }));
    await waitFor(() => expect(ta).toHaveValue('{% if  %}Hello{% endif %}'));
  });

  it('tags prop narrows the menu', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness tags={['assign']} />);
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    expect(await screen.findAllByRole('menuitem', { name: /assign/ })).toHaveLength(1);
    expect(screen.queryByRole('menuitem', { name: /^if/ })).toBeNull();
  });

  it('tags={[]} hides the Insert tag button', () => {
    renderEditor(<Harness tags={[]} />);
    expect(screen.queryByRole('button', { name: 'Insert tag' })).toBeNull();
  });

  it('Insert tag is disabled when readOnly', () => {
    renderEditor(<Harness readOnly />);
    expect(screen.getByRole('button', { name: 'Insert tag' })).toBeDisabled();
  });

  describe('{% tag autocomplete (#749)', () => {
    it('expands the accepted snippet', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness />);
      const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
      await user.type(ta, '{{% ca');
      expect(screen.getByRole('option', { name: /case/ })).toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(ta).toHaveValue('{% case  %}{% when "" %}{% endcase %}');
      await waitFor(() => expect(ta.selectionStart).toBe('{% case '.length));
      expect(screen.queryByText(/unknown variable/i)).not.toBeInTheDocument();
    });

    it('consumes an existing %} tail', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness initial="{% un %}" />);
      const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
      ta.focus();
      ta.setSelectionRange(5, 5);
      await user.keyboard('{ArrowRight}{ArrowLeft}');
      await user.keyboard('{Enter}');
      expect(ta).toHaveValue('{% unless  %}{% endunless %}');
    });

    it('is off for tags={[]} and readOnly', async () => {
      const user = userEvent.setup();
      const { unmount } = renderEditor(<Harness tags={[]} />);
      await user.type(screen.getByRole('combobox'), '{{% i');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      unmount();
      renderEditor(<Harness readOnly initial="{% i" />);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('empty {% with nothing after does not throw on navigation', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness />);
      await user.type(screen.getByRole('combobox'), '{{% ');
      await user.keyboard('{ArrowDown}{Enter}');
      expect(screen.getByRole('combobox')).toHaveValue('{% if  %}{% else %}{% endif %}');
    });

    it('does not hijack Enter inside an existing complete tag', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness initial="{% if x %}" />);
      const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
      ta.focus();
      ta.setSelectionRange(5, 5);
      await user.keyboard('{ArrowRight}{ArrowLeft}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      await user.keyboard('{Enter}');
      expect(ta).toHaveValue('{% if\n x %}');
    });

    it('keeps the whitespace-control dash', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness />);
      await user.type(screen.getByRole('combobox'), '{{%- i');
      await user.keyboard('{Enter}');
      expect(screen.getByRole('combobox')).toHaveValue('{%- if  %}{% endif %}');
    });

    it('opens mid-document before other text or later tags', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness initial=" Hello {{ x }}" />);
      const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
      ta.focus();
      ta.setSelectionRange(0, 0);
      await user.keyboard('{{%  i'.replace('  ', ' '));
      await user.keyboard('{Enter}');
      expect(ta).toHaveValue('{% if  %}{% endif %} Hello {{ x }}');
    });

    it('opens on an earlier line before a later {% endif %}', async () => {
      const user = userEvent.setup();
      renderEditor(<Harness initial={'\nHi\n{% endif %}'} />);
      const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
      ta.focus();
      ta.setSelectionRange(0, 0);
      await user.keyboard('{{% i');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });
  });
});

describe('focus after a menu insert (final review I1)', () => {
  it.each([
    ['assign', /^assign /],
    ['if', /^if Show content only when a condition is true/],
  ])('Insert tag > %s leaves the textarea focused with no listbox', async (_n, name) => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    await user.click(await screen.findByRole('menuitem', { name }));
    await waitFor(() => expect(ta).toHaveFocus());
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('typing after Insert tag > if lands at the caret', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    await user.click(
      await screen.findByRole('menuitem', {
        name: /^if Show content only when a condition is true/,
      }),
    );
    await waitFor(() => expect(ta).toHaveFocus());
    await user.keyboard('x');
    expect(ta).toHaveValue('{% if x %}{% endif %}');
  });

  it('Insert variable > undotted variable leaves the textarea focused', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    await user.click(await screen.findByRole('menuitem', { name: /Score/ }));
    await waitFor(() => expect(ta).toHaveValue('{{ score }}'));
    await waitFor(() => expect(ta).toHaveFocus());
  });
});

describe('trailing -%} dash (final review M3)', () => {
  it('keeps the dash on the closer when accepting a snippet', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness initial="{%- i -%}" />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    ta.focus();
    ta.setSelectionRange(5, 5);
    await user.keyboard('{ArrowRight}{ArrowLeft}');
    await user.keyboard('{Enter}');
    expect(ta).toHaveValue('{%- if  -%}{% endif %}');
  });
});

describe('nested insert variable menu (#750)', () => {
  const NESTED = [
    { code: 'record.status', label: 'Status' },
    { code: 'record.status.name', label: 'Status name' },
    { code: 'score', label: 'Score' },
  ];

  function renderNested() {
    renderEditor(<Harness variables={NESTED} />);
    return screen.getByRole('combobox') as HTMLTextAreaElement;
  }

  it('flattens record › status into one sub-menu and inserts the leaf', async () => {
    const user = userEvent.setup();
    const ta = renderNested();
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    // `record` merges into the declared `record.status`; its label is the declared one.
    await user.click(await screen.findByRole('menuitem', { name: 'Status' }));
    await user.click(await screen.findByRole('menuitem', { name: /Status name/ }));
    await waitFor(() => expect(ta).toHaveValue('{{ record.status.name }}'));
  });

  it('shows a declared parent as the first item of its sub-menu', async () => {
    const user = userEvent.setup();
    const ta = renderNested();
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Status' }));
    const items = await screen.findAllByRole('menuitem', { name: /^Status/ });
    // [0] is the sub-trigger itself, [1] the declared parent inside it.
    expect(items[1]).toHaveTextContent(/^Status$/);
    await user.click(items[1]);
    await waitFor(() => expect(ta).toHaveValue('{{ record.status }}'));
  });

  it('keeps undotted variables flat', async () => {
    const user = userEvent.setup();
    renderNested();
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(await screen.findByRole('menuitem', { name: /Score/ })).toBeInTheDocument();
  });

  it('ArrowRight on a focused sub-trigger opens its sub-menu', async () => {
    const user = userEvent.setup();
    renderNested();
    screen.getByRole('button', { name: 'Insert variable' }).focus();
    await user.keyboard('{ArrowDown}'); // opens the menu, focuses the `Status` sub-trigger
    expect(await screen.findByRole('menuitem', { name: 'Status' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByRole('menuitem', { name: /Status name/ })).toBeVisible();
  });

  it('labels a branch by its joined path when no declared parent names it', async () => {
    const user = userEvent.setup();
    renderEditor(
      <Harness
        variables={[
          { code: 'a.b.c', label: 'C' },
          { code: 'a.b.d', label: 'D' },
        ]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(await screen.findByRole('menuitem', { name: 'a.b' })).toBeInTheDocument();
  });
});

describe('grouped shared-root insert menu (DS-67)', () => {
  const RECORD: LiquidVariable[] = [
    { code: 'record.id', label: 'id', group: 'Record' },
    { code: 'record.title', label: 'title', group: 'Record' },
    { code: 'record.status.id', label: 'Status id', group: 'Record' },
    { code: 'record.status.name', label: 'Status name', group: 'Record' },
  ];

  it("lists the shared root's children directly under the group label", async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={RECORD} />);
    const ta = screen.getByRole('combobox') as HTMLTextAreaElement;
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(await screen.findByRole('menuitem', { name: 'id' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'title' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'record' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'status' }));
    await user.click(await screen.findByRole('menuitem', { name: /Status name/ }));
    await waitFor(() => expect(ta).toHaveValue('{{ record.status.name }}'));
  });

  it('variablePathLabels relabels an undeclared sub-trigger', async () => {
    const user = userEvent.setup();
    renderEditor(<Harness variables={RECORD} variablePathLabels={{ 'record.status': 'Status' }} />);
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    expect(await screen.findByRole('menuitem', { name: 'Status' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'status' })).toBeNull();
  });
});

describe('tags prop typing', () => {
  const T = ['if', 'assign'] as const; // readonly tuple must be accepted (compile-time check)
  it('accepts a readonly tags array', async () => {
    const user = userEvent.setup();
    renderEditor(<LiquidEditor value="" onChange={() => {}} tags={T} />);
    await user.click(screen.getByRole('button', { name: 'Insert tag' }));
    expect(await screen.findByRole('menuitem', { name: /assign/ })).toBeInTheDocument();
  });
});

describe('LiquidEditor touch tokens (DS-35)', () => {
  const scss = readTouchTokens(resolveTouchTokens(__dirname, 'LiquidEditor.tokens.scss'), 'utf8');
  it('re-points --liquid-editor-font-size to font-size-lg on coarse pointers', () => {
    expect(scss).toMatch(
      /@media \(pointer: coarse\)[\s\S]*--liquid-editor-font-size:\s*var\(\-\-font\-size\-lg\)/,
    );
  });
});

describe('DEFAULT_LIQUID_FILTERS (DS-83)', () => {
  it('exports DEFAULT_LIQUID_FILTERS from the package root so consumers can extend it', async () => {
    // The root export is the very list the editor offers when `filters` is omitted.
    expect(DEFAULT_LIQUID_FILTERS).toBe(EDITOR_DEFAULT_FILTERS);
    expect(DEFAULT_LIQUID_FILTERS).toContain('upcase');

    const user = userEvent.setup();
    renderEditor(<Harness filters={[...DEFAULT_LIQUID_FILTERS, 'local_date']} />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    await user.type(ta, '{{{{ x | lo');
    expect(await screen.findByRole('option', { name: /local_date/ })).toBeInTheDocument();
  });
});

describe('caret after an insert (DS-134)', () => {
  // `apply` decides when and how the parent stores what `onChange` reports.
  function setup(initial: string, apply = (next: string, set: (v: string) => void) => set(next)) {
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <LiquidEditor value={value} onChange={(next) => apply(next, setValue)} variables={VARS} />
      );
    }
    renderEditor(<Host />);
    return screen.getByRole('combobox') as HTMLTextAreaElement;
  }

  /** Puts the caret right after `text`, which opens the list there. */
  async function caretAfter(ta: HTMLTextAreaElement, text: string) {
    const user = userEvent.setup();
    await user.click(ta);
    ta.setSelectionRange(
      ta.value.indexOf(text) + text.length,
      ta.value.indexOf(text) + text.length,
    );
    await user.keyboard('{Shift}');
    return user;
  }

  it('text typed right after accepting a suggestion keeps its order', async () => {
    const user = userEvent.setup();
    const ta = setup('');
    await user.type(ta, '{{{{ sco{Enter} }} abc');
    expect(ta).toHaveValue('{{ score }} abc');
  });

  it('text typed right after a keyboard menu insert goes to the caret', async () => {
    const user = userEvent.setup();
    const ta = setup('');
    screen.getByRole('button', { name: 'Insert tag' }).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menuitem', { name: /^if Show/ });
    await user.keyboard('if{Enter}x y');
    expect(ta).toHaveValue('{% if x y %}{% endif %}');
  });

  it('puts the caret after the insert when the parent applies the value late', async () => {
    // The open tag at the end: React sends the caret there while the old text shows.
    const text = 'Hi {{ sco }} there {{ la';
    const ta = setup(text, (next, set) => setTimeout(() => set(next), 60));
    const user = await caretAfter(ta, 'sco');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await waitFor(() => expect(ta).toHaveValue('Hi {{ score }} there {{ la'));
    expect(ta.selectionStart).toBe('Hi {{ score'.length);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it.each([
    ['after', 'Hi {{ sco }} there  ', (v: string) => v.trimEnd(), 'Hi {{ score }} there'],
    [
      'before',
      'Hi {{ sco }} there',
      (v: string) => v.replace('Hi', 'Hey'),
      'Hey {{ score }} there',
    ],
  ])('keeps the caret when the parent changes text %s it', async (_n, text, change, expected) => {
    const ta = setup(text, (next, set) => set(change(next)));
    const user = await caretAfter(ta, 'sco');
    await user.keyboard('{Enter}');
    expect(ta).toHaveValue(expected);
    expect(ta.selectionStart).toBe(expected.indexOf('score') + 'score'.length);
  });

  it('stays in the inserted text when the parent cuts it short', async () => {
    const ta = setup('Hi {{ sco }} there', (next, set) => set(next.slice(0, 9)));
    ta.focus();
    ta.setSelectionRange(3, 3);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    ta.setSelectionRange(3, 3);
    await user.click(await screen.findByRole('menuitem', { name: /Score/ }));
    expect(ta).toHaveValue('Hi {{ sco');
    expect(ta.selectionStart).toBe('Hi {{ sco'.length);
  });

  it('leaves the caret where it was when the parent rejects the insert', async () => {
    const ta = setup('Hi {{ sco }} there', () => {});
    const user = await caretAfter(ta, 'sco');
    await user.keyboard('{Enter}');
    expect(ta).toHaveValue('Hi {{ sco }} there');
    expect(ta.selectionStart).toBe('Hi {{ sco'.length);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('keeps the list closed when the parent changes the inserted text', async () => {
    const ta = setup('Hi {{ sco', (next, set) => set(next.replace('Hi', 'Hello')));
    const user = await caretAfter(ta, 'sco');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(ta).toHaveValue('Hello {{ score');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  // user-event sends the caret to the end when React writes the CRLF value again
  // (browsers don't), so these put it back right before the key or click.
  it('inserts at the caret when the value has CRLF line breaks', async () => {
    const ta = setup('a\r\nb\r\n{{ sco }} end');
    await caretAfter(ta, 'sco');
    ta.setSelectionRange('a\nb\n{{ sco'.length, 'a\nb\n{{ sco'.length);
    fireEvent.keyDown(ta, { key: 'Enter' });
    expect(ta).toHaveValue('a\nb\n{{ score }} end');
    expect(ta.selectionStart).toBe('a\nb\n{{ score'.length);
  });

  it('inserts a menu variable at the caret when the value has CRLF line breaks', async () => {
    const user = userEvent.setup();
    const ta = setup('a\r\nb\r\nend');
    await user.click(screen.getByRole('button', { name: 'Insert variable' }));
    const item = await screen.findByRole('menuitem', { name: /Score/ });
    ta.setSelectionRange('a\nb\n'.length, 'a\nb\n'.length);
    fireEvent.click(item);
    expect(ta).toHaveValue('a\nb\n{{ score }}end');
    expect(ta.selectionStart).toBe('a\nb\n{{ score }}'.length);
  });
});
