import { render, screen, fireEvent } from '@testing-library/react';
import { SuggestionMenu, suggestionOptionId, type SuggestionMenuProps } from './SuggestionMenu';

const reference = { getBoundingClientRect: () => new DOMRect() };

function renderMenu(props: Partial<SuggestionMenuProps> = {}) {
  return render(
    <SuggestionMenu
      items={[
        { label: 'first', group: 'Contact', description: 'First name', tags: ['list', 'string'] },
        { label: 'last', group: 'Contact' },
        { label: 'total', group: 'Deal' },
      ]}
      activeIndex={1}
      reference={reference}
      listboxId="lb"
      label="Suggestions"
      onSelect={() => {}}
      {...props}
    />,
  );
}

describe('SuggestionMenu', () => {
  it('portals a named listbox to document.body, merging className', () => {
    const { container } = renderMenu({ className: 'host' });
    const listbox = screen.getByRole('listbox', { name: 'Suggestions' });
    expect(container).toBeEmptyDOMElement();
    expect(listbox.parentElement).toBe(document.body);
    expect(listbox).toHaveAttribute('id', 'lb');
    expect(listbox.classList).toContain('host');
    expect(listbox.classList.length).toBeGreaterThan(1);
  });

  it('shows a group label once per run of equal group', () => {
    renderMenu();
    expect(screen.getAllByText('Contact')).toHaveLength(1);
    expect(screen.getAllByText('Deal')).toHaveLength(1);
  });

  it('marks only the active option selected, under the shared option id', () => {
    renderMenu();
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(options[1]).toHaveAttribute('id', suggestionOptionId('lb', 1));
    expect(suggestionOptionId('lb', 1)).toBe('lb-opt-1');
  });

  it('selects on mousedown and keeps the field focused', () => {
    const onSelect = vi.fn();
    renderMenu({ onSelect });
    // fireEvent returns false when the default was prevented.
    expect(fireEvent.mouseDown(screen.getByRole('option', { name: /total/ }))).toBe(false);
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('keeps the field focused when a group heading is pressed', () => {
    const onSelect = vi.fn();
    renderMenu({ onSelect });
    expect(fireEvent.mouseDown(screen.getByText('Deal'))).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renders description and tags', () => {
    renderMenu();
    expect(screen.getByText('First name')).toBeInTheDocument();
    expect(screen.getByText('list')).toBeInTheDocument();
    expect(screen.getByText('string')).toBeInTheDocument();
  });
});
