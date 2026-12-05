import { readFileSync as readTouchTokens } from 'node:fs';
import { resolve as resolveTouchTokens } from 'node:path';
import { Field } from '../Field';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Button } from '../Button';
import { ButtonGroup } from './ButtonGroup';

describe('<ButtonGroup> (visual mode)', () => {
  it('renders without crashing with default props', () => {
    render(
      <ButtonGroup>
        <Button>Cut</Button>
        <Button>Copy</Button>
      </ButtonGroup>,
    );
    expect(screen.getByText('Cut')).toBeInTheDocument();
    expect(screen.getByText('Copy')).toBeInTheDocument();
  });

  it('root has role="group" and data-mode="visual"', () => {
    render(
      <ButtonGroup aria-label="Edit actions">
        <Button>Cut</Button>
      </ButtonGroup>,
    );
    const group = screen.getByRole('group', { name: 'Edit actions' });
    expect(group).toHaveAttribute('data-mode', 'visual');
  });

  it('aria-label passes through to root', () => {
    render(
      <ButtonGroup aria-label="Custom label">
        <Button>X</Button>
      </ButtonGroup>,
    );
    expect(screen.getByRole('group')).toHaveAttribute('aria-label', 'Custom label');
  });

  it('renders Button children as direct siblings (not wrapped)', () => {
    const { container } = render(
      <ButtonGroup>
        <Button>A</Button>
        <Button>B</Button>
      </ButtonGroup>,
    );
    const group = container.firstChild as HTMLElement;
    expect(group.children).toHaveLength(2);
    expect(group.children[0]!.tagName).toBe('BUTTON');
    expect(group.children[1]!.tagName).toBe('BUTTON');
  });

  it('propagates size to Button children that have no size set', () => {
    render(
      <ButtonGroup size="sm">
        <Button>A</Button>
      </ButtonGroup>,
    );
    const btn = screen.getByText('A');
    expect(btn.className).toMatch(/sm/);
  });

  it('per-Button size overrides group size', () => {
    render(
      <ButtonGroup size="sm">
        <Button size="lg">Big</Button>
      </ButtonGroup>,
    );
    const btn = screen.getByText('Big');
    expect(btn.className).toMatch(/lg/);
    expect(btn.className).not.toMatch(/\bsm\b/);
  });

  it('passes non-Button children through unchanged', () => {
    render(
      <ButtonGroup size="sm">
        <Button>A</Button>
        <span data-testid="divider">|</span>
        <Button>B</Button>
      </ButtonGroup>,
    );
    const divider = screen.getByTestId('divider');
    expect(divider.className).toBe('');
  });

  it('merges className onto root', () => {
    const { container } = render(
      <ButtonGroup className="custom-class">
        <Button>A</Button>
      </ButtonGroup>,
    );
    expect((container.firstChild as HTMLElement).className).toMatch(/custom-class/);
  });

  it('throws when ButtonGroup.Item is used in visual mode (no context)', () => {
    // Suppress the error log noise React adds for render errors.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => {
      render(
        <ButtonGroup>
          <ButtonGroup.Item value="x">X</ButtonGroup.Item>
        </ButtonGroup>,
      );
    }).toThrow(/must be used inside/i);
    errorSpy.mockRestore();
  });
});

describe('<ButtonGroup> (segmented mode)', () => {
  function Controlled({ initial = 'a', disabled }: { initial?: string; disabled?: boolean }) {
    const [v, setV] = useState(initial);
    return (
      <ButtonGroup value={v} onValueChange={setV} aria-label="Choices" disabled={disabled}>
        <ButtonGroup.Item value="a">Option A</ButtonGroup.Item>
        <ButtonGroup.Item value="b">Option B</ButtonGroup.Item>
        <ButtonGroup.Item value="c">Option C</ButtonGroup.Item>
      </ButtonGroup>
    );
  }

  it('forwards aria-label / aria-describedby to the radio (#609)', () => {
    render(
      <>
        <p id="size-hint">Applies to the file grid</p>
        <ButtonGroup value="s" onValueChange={() => {}} aria-label="Tile size">
          <ButtonGroup.Item value="s" aria-label="S, small tiles" aria-describedby="size-hint">
            S
          </ButtonGroup.Item>
          <ButtonGroup.Item value="l">L</ButtonGroup.Item>
        </ButtonGroup>
      </>,
    );
    const small = screen.getByRole('radio', { name: 'S, small tiles' });
    expect(small).toHaveAccessibleDescription('Applies to the file grid');
    expect(screen.getByRole('radio', { name: 'L' })).not.toHaveAttribute('aria-label');
  });

  it('renders as role="radiogroup" with data-mode="segmented"', () => {
    render(<Controlled />);
    const group = screen.getByRole('radiogroup', { name: 'Choices' });
    expect(group).toHaveAttribute('data-mode', 'segmented');
  });

  it('selected item has aria-checked=true; others have aria-checked=false', () => {
    render(<Controlled initial="b" />);
    expect(screen.getByRole('radio', { name: 'Option A' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('radio', { name: 'Option B' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Option C' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('roving tabindex: selected item is 0, others are -1', () => {
    render(<Controlled initial="b" />);
    expect(screen.getByRole('radio', { name: 'Option A' }).tabIndex).toBe(-1);
    expect(screen.getByRole('radio', { name: 'Option B' }).tabIndex).toBe(0);
    expect(screen.getByRole('radio', { name: 'Option C' }).tabIndex).toBe(-1);
  });

  it('click an unselected item fires onValueChange with that value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <ButtonGroup value="a" onValueChange={onValueChange} aria-label="x">
        <ButtonGroup.Item value="a">A</ButtonGroup.Item>
        <ButtonGroup.Item value="b">B</ButtonGroup.Item>
      </ButtonGroup>,
    );
    await user.click(screen.getByRole('radio', { name: 'B' }));
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  it('click an already-selected item does NOT fire onValueChange', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <ButtonGroup value="a" onValueChange={onValueChange} aria-label="x">
        <ButtonGroup.Item value="a">A</ButtonGroup.Item>
        <ButtonGroup.Item value="b">B</ButtonGroup.Item>
      </ButtonGroup>,
    );
    await user.click(screen.getByRole('radio', { name: 'A' }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('ArrowRight from selected item moves selection + focus to next item', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="a" />);
    const itemA = screen.getByRole('radio', { name: 'Option A' });
    itemA.focus();
    await user.keyboard('{ArrowRight}');
    const itemB = screen.getByRole('radio', { name: 'Option B' });
    expect(itemB).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(itemB);
  });

  it('ArrowLeft from selected item moves to previous item', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="b" />);
    const itemB = screen.getByRole('radio', { name: 'Option B' });
    itemB.focus();
    await user.keyboard('{ArrowLeft}');
    const itemA = screen.getByRole('radio', { name: 'Option A' });
    expect(itemA).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(itemA);
  });

  it('ArrowRight from last item wraps to first', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="c" />);
    const itemC = screen.getByRole('radio', { name: 'Option C' });
    itemC.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Option A' })).toHaveAttribute('aria-checked', 'true');
  });

  it('ArrowLeft from first item wraps to last', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="a" />);
    const itemA = screen.getByRole('radio', { name: 'Option A' });
    itemA.focus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Option C' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Home jumps to first item', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="c" />);
    const itemC = screen.getByRole('radio', { name: 'Option C' });
    itemC.focus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('radio', { name: 'Option A' })).toHaveAttribute('aria-checked', 'true');
  });

  it('End jumps to last item', async () => {
    const user = userEvent.setup();
    render(<Controlled initial="a" />);
    const itemA = screen.getByRole('radio', { name: 'Option A' });
    itemA.focus();
    await user.keyboard('{End}');
    expect(screen.getByRole('radio', { name: 'Option C' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Arrow navigation skips disabled items', async () => {
    const user = userEvent.setup();
    function H() {
      const [v, setV] = useState('a');
      return (
        <ButtonGroup value={v} onValueChange={setV} aria-label="x">
          <ButtonGroup.Item value="a">A</ButtonGroup.Item>
          <ButtonGroup.Item value="b" disabled>
            B
          </ButtonGroup.Item>
          <ButtonGroup.Item value="c">C</ButtonGroup.Item>
        </ButtonGroup>
      );
    }
    render(<H />);
    const itemA = screen.getByRole('radio', { name: 'A' });
    itemA.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'C' })).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'C' }));
  });

  it('group-level disabled: items get aria-disabled and clicks do not fire onValueChange', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <ButtonGroup value="a" onValueChange={onValueChange} aria-label="x" disabled>
        <ButtonGroup.Item value="a">A</ButtonGroup.Item>
        <ButtonGroup.Item value="b">B</ButtonGroup.Item>
      </ButtonGroup>,
    );
    expect(screen.getByRole('radio', { name: 'A' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('radio', { name: 'B' }));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('group-level disabled also sets aria-disabled on the radiogroup root', () => {
    render(
      <ButtonGroup value="a" onValueChange={() => {}} aria-label="x" disabled>
        <ButtonGroup.Item value="a">A</ButtonGroup.Item>
      </ButtonGroup>,
    );
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-disabled', 'true');
  });

  it('warns in dev when segmented mode is used without aria-label or aria-labelledby', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // TypeScript enforces aria-label in segmented mode via the discriminated
    // union, but the component also has a defensive runtime warning that fires
    // when both labels are missing — protecting JavaScript consumers and code
    // paths that bypass types. @ts-expect-error deliberately violates the type
    // so we can verify the runtime guard.
    render(
      // @ts-expect-error — intentionally omit required aria-label to trigger the runtime warning.
      <ButtonGroup value="a" onValueChange={() => {}}>
        <ButtonGroup.Item value="a">A</ButtonGroup.Item>
      </ButtonGroup>,
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('Arrow nav still works when the currently-selected item is per-item disabled', async () => {
    const user = userEvent.setup();
    function H() {
      const [v, setV] = useState('a');
      return (
        <ButtonGroup value={v} onValueChange={setV} aria-label="x">
          <ButtonGroup.Item value="a" disabled>
            A
          </ButtonGroup.Item>
          <ButtonGroup.Item value="b">B</ButtonGroup.Item>
          <ButtonGroup.Item value="c">C</ButtonGroup.Item>
        </ButtonGroup>
      );
    }
    render(<H />);
    // Focus B (first enabled item) and navigate forward.
    const itemB = screen.getByRole('radio', { name: 'B' });
    itemB.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'C' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('<ButtonGroup> TypeScript-level', () => {
  it('value + onValueChange must be passed together (compile-time mutual exclusion)', () => {
    // @ts-expect-error — value without onValueChange should be a compile error.
    const A = <ButtonGroup value="x">{null}</ButtonGroup>;
    // @ts-expect-error — onValueChange without value should be a compile error.
    const B = <ButtonGroup onValueChange={() => {}}>{null}</ButtonGroup>;
    expect(A).toBeDefined();
    expect(B).toBeDefined();
  });
});

describe('unselected segmented group is reachable by keyboard (#499)', () => {
  it('gives the first item the tab stop when value matches nothing', () => {
    // The initial state of a single-select group with nothing chosen. Before
    // #499 every item was tabIndex={-1} and the radiogroup itself had none, so
    // Tab skipped the control entirely — and because the arrow keys live on
    // the items, roving navigation could never be entered either.
    render(
      <ButtonGroup value="" onValueChange={() => {}} aria-label="Date presets">
        <ButtonGroup.Item value="7d">Last 7 days</ButtonGroup.Item>
        <ButtonGroup.Item value="30d">Last 30 days</ButtonGroup.Item>
      </ButtonGroup>,
    );
    const items = screen.getAllByRole('radio');
    expect(items.map((el) => el.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });

  it('hands the tab stop back to the selection once there is one', () => {
    render(
      <ButtonGroup value="30d" onValueChange={() => {}} aria-label="Date presets">
        <ButtonGroup.Item value="7d">Last 7 days</ButtonGroup.Item>
        <ButtonGroup.Item value="30d">Last 30 days</ButtonGroup.Item>
      </ButtonGroup>,
    );
    expect(screen.getAllByRole('radio').map((el) => el.getAttribute('tabindex'))).toEqual([
      '-1',
      '0',
    ]);
  });

  it('keeps a tab stop when every item is disabled', () => {
    // Items carry `aria-disabled`, not the native `disabled`, so they are meant
    // to stay focusable — a user tabs in and hears why the choice is
    // unavailable. Without the `?? items[0]` fallback there was no enabled item
    // to hand the stop to, so the whole group dropped out of the tab order —
    // the exact behaviour `aria-disabled` was chosen to avoid.
    render(
      <ButtonGroup value="" onValueChange={() => {}} aria-label="Date presets" disabled>
        <ButtonGroup.Item value="7d">Last 7 days</ButtonGroup.Item>
        <ButtonGroup.Item value="30d">Last 30 days</ButtonGroup.Item>
      </ButtonGroup>,
    );
    const items = screen.getAllByRole('radio');
    expect(items.every((el) => el.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(items.map((el) => el.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });

  it('skips a disabled first item', () => {
    render(
      <ButtonGroup value="" onValueChange={() => {}} aria-label="Date presets">
        <ButtonGroup.Item value="7d" disabled>
          Last 7 days
        </ButtonGroup.Item>
        <ButtonGroup.Item value="30d">Last 30 days</ButtonGroup.Item>
      </ButtonGroup>,
    );
    expect(screen.getAllByRole('radio').map((el) => el.getAttribute('tabindex'))).toEqual([
      '-1',
      '0',
    ]);
  });
});

describe('<ButtonGroup> in Field (#568)', () => {
  it('segmented: invalid/required land on the radiogroup as ARIA, never as raw attributes', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(
      <Field label="View" error="Pick one" required>
        <ButtonGroup value="a" onValueChange={() => {}} aria-label="View">
          <ButtonGroup.Item value="a">A</ButtonGroup.Item>
        </ButtonGroup>
      </Field>,
    );
    const group = screen.getByRole('radiogroup');
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAttribute('aria-required', 'true');
    expect(container.querySelectorAll('[invalid], div[required]')).toHaveLength(0);
    expect(errSpy.mock.calls.flat().join(' ')).not.toMatch(/non-boolean attribute/);
    errSpy.mockRestore();
  });

  it('visual: invalid/required are consumed', () => {
    const { container } = render(
      <Field label="Actions" error="x" required>
        <ButtonGroup>
          <Button>A</Button>
        </ButtonGroup>
      </Field>,
    );
    expect(container.querySelectorAll('[invalid], div[required]')).toHaveLength(0);
  });
});

describe('ButtonGroup touch tokens (DS-35)', () => {
  const scss = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.tokens.scss'), 'utf8');
  it('re-points --button-group-item-height-md to size-touch on coarse pointers', () => {
    expect(scss).toMatch(
      /@media \(pointer: coarse\)[\s\S]*--button-group-item-height-md:\s*calc\(\s*var\(--size-touch\)/,
    );
  });
  it('re-points --button-group-item-height-lg to size-touch on coarse pointers', () => {
    expect(scss).toMatch(
      /@media \(pointer: coarse\)[\s\S]*--button-group-item-height-lg:\s*calc\(\s*var\(--size-touch\)/,
    );
  });
});

it('segmented xs and sm items are real 44px controls on touch, not overlapping hit areas (DS-35)', () => {
  const module = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.module.scss'), 'utf8');
  expect(module).not.toMatch(/@include touch-hit-area/);
  // Joined visual-mode Buttons grow too, so their own hit areas cannot overlap.
  expect(module).toMatch(/\.group\[data-mode='visual'\] \{\s*@include touch-dense-group;/);
  const tokens = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.tokens.scss'), 'utf8');
  for (const size of ['xs', 'sm']) {
    expect(tokens).toMatch(
      new RegExp(
        `@media \\(pointer: coarse\\)[\\s\\S]*--button-group-item-height-${size}:\\s*calc\\(\\s*var\\(--size-touch\\)`,
      ),
    );
  }
});

describe('ButtonGroup segmented items are 44px both axes on touch (DS-42)', () => {
  const tokens = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.tokens.scss'), 'utf8');
  const module = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.module.scss'), 'utf8');
  const coarse = tokens.slice(tokens.indexOf('@media (pointer: coarse)'));
  it('grows the track by its padding so the ITEM (track - 2 * padding) is --size-touch tall', () => {
    for (const size of ['xs', 'sm', 'md', 'lg']) {
      expect(coarse).toMatch(
        new RegExp(
          `--button-group-item-height-${size}:\\s*calc\\(\\s*var\\(--size-touch\\) \\+ 2 \\* var\\(--button-group-segmented-padding\\)\\s*\\);`,
        ),
      );
    }
  });
  it('item min width is auto by default and --size-touch on coarse, applied to items', () => {
    expect(tokens).toMatch(/--button-group-item-min-width:\s*auto;/);
    expect(coarse).toContain('--button-group-item-min-width: var(--size-touch);');
    expect(module).toMatch(/\.item \{[^}]*min-inline-size:\s*var\(--button-group-item-min-width\)/);
  });
});

describe('<ButtonGroup> (visual mode) — Button with a loading region (DS-77)', () => {
  // jsdom does not apply the CSS module, so pin the selector shape plus the DOM
  // fact it relies on: the status span trails the last button, so the end
  // button is :last-of-type but not :last-child.
  it('end corners key off button:first/last-of-type, not child position', () => {
    render(
      <ButtonGroup>
        <Button loading={false}>Cut</Button>
        <Button loading>Paste</Button>
      </ButtonGroup>,
    );
    const last = screen.getByRole('button', { name: 'Paste' });
    expect(last.matches(':last-child')).toBe(false);
    expect(last.matches('button:last-of-type')).toBe(true);
    expect(screen.getByRole('button', { name: 'Cut' }).matches('button:first-of-type')).toBe(true);
    const scss = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.module.scss'), 'utf8');
    expect(scss).toMatch(/> button:first-of-type/);
    expect(scss).toMatch(/> button:last-of-type/);
    expect(scss).not.toMatch(/> button:(first|last)-child/);
  });
});

// DS-125: jsdom has no layout, so pin the stylesheet contract instead — the
// root sizes its own box (Hard rule 4) and never overrides the parent's
// cross-axis alignment, so a centred Cluster / Stack centres the group.
describe('ButtonGroup root placement (DS-125)', () => {
  const scss = readTouchTokens(resolveTouchTokens(__dirname, 'ButtonGroup.module.scss'), 'utf8');
  it('sets no align-self, so the parent alignment wins', () => {
    expect(scss).not.toMatch(/^\s*align-self:/m);
  });
  it.each(['visual', 'segmented'])('%s mode shrinks to its own content', (mode) => {
    const block = scss.match(new RegExp(`\\.group\\[data-mode='${mode}'\\] \\{[^}]*\\}`))?.[0];
    expect(block).toMatch(/^\s*width:\s*fit-content;/m);
  });
});
