// DS-136: hosts nested and opened in the same render. Layout effects run
// child-first, so without the render-time order the OUTER host registers last
// and covers the inner one.
import { StrictMode, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Modal } from '../../Modal';
import { Drawer } from '../../Drawer';
import { Lightbox } from '../../Lightbox';
import { Popover } from '../../Popover';
import { DropdownMenu } from '../../DropdownMenu';
import { Select } from '../../Select';
import { DatePicker } from '../../DatePicker';
import { DateRangePicker } from '../../DateRangePicker';
import { TimeField } from '../../TimeField';
import { Button } from '../../Button';
import { RichTextLinkEditor } from '../../RichTextEditor/RichTextLinkEditor';
import { RichTextAttachmentConfig } from '../../RichTextEditor/RichTextAttachmentConfig';
import { RichTextCalloutIconPicker } from '../../RichTextEditor/RichTextCalloutIconPicker';
import { TriggerListbox } from '../../RichTextEditor/RichTextMentionMenu';
import type { Block } from '../../RichText/engine/model';
import { overlayStack, useFloatingSurface } from './index';

afterEach(() => {
  overlayStack._reset();
});

type HostProps = { name: string; children?: ReactNode };

function ModalHost({ name, children }: HostProps) {
  const [open, setOpen] = useState(true);
  return (
    <Modal open={open} onOpenChange={setOpen} aria-label={name}>
      {children}
    </Modal>
  );
}
function OverlayModalHost({ name, children }: HostProps) {
  const [open, setOpen] = useState(true);
  return (
    <Modal open={open} onOpenChange={setOpen} aria-label={name} stackMode="overlay">
      {children}
    </Modal>
  );
}
function DrawerHost({ name, children }: HostProps) {
  const [open, setOpen] = useState(true);
  return (
    <Drawer open={open} onOpenChange={setOpen} aria-label={name}>
      {children}
    </Drawer>
  );
}
function LightboxHost({ name, children }: HostProps) {
  const [open, setOpen] = useState(true);
  return (
    <Lightbox
      open={open}
      onOpenChange={setOpen}
      aria-label={name}
      items={[{ src: '/a.png', alt: 'A', caption: children }]}
    />
  );
}

const HOSTS = {
  Modal: ModalHost,
  'Modal (overlay)': OverlayModalHost,
  Drawer: DrawerHost,
  Lightbox: LightboxHost,
};
type HostName = keyof typeof HOSTS;

const dialog = (name: string) =>
  document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${name}"]`);
const portalOf = (name: string) =>
  [...document.body.children].find((el) => el.contains(dialog(name))) as HTMLElement;
const escape = () =>
  act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  });

/** `name` is the only host in charge: focused, reachable, with the page inert. */
function expectOnTop(name: string, root: HTMLElement) {
  expect(dialog(name)).toHaveFocus();
  expect(portalOf(name)).not.toHaveAttribute('inert');
  expect(portalOf(name)).not.toHaveAttribute('data-stack-position', 'hidden');
  expect(root).toHaveAttribute('inert');
}

/** Not inert, nor inside anything inert. */
function expectUsable(el: HTMLElement) {
  expect(el.closest('[inert]')).toBeNull();
}

const PAIRS: [HostName, HostName][] = [
  ['Modal', 'Modal'],
  ['Modal (overlay)', 'Modal (overlay)'],
  ['Drawer', 'Drawer'],
  ['Modal', 'Drawer'],
  ['Drawer', 'Modal'],
  ['Modal', 'Lightbox'],
  ['Drawer', 'Lightbox'],
  ['Lightbox', 'Modal'],
];

describe.each([
  ['plain', false],
  ['StrictMode', true],
])('hosts opened in one render (%s)', (_, strict) => {
  const mount = async (ui: ReactNode) => {
    let root!: HTMLElement;
    await act(async () => {
      root = render(strict ? <StrictMode>{ui}</StrictMode> : ui).container;
    });
    return root;
  };

  it.each(PAIRS)('%s > %s: the inner one is on top; Escape closes one at a time', async (a, b) => {
    const Outer = HOSTS[a];
    const Inner = HOSTS[b];
    const root = await mount(
      <Outer name="outer">
        <Inner name="inner" />
      </Outer>,
    );
    expectOnTop('inner', root);
    if (a === 'Lightbox') expect(portalOf('outer')).toHaveAttribute('inert');

    await escape();
    expect(dialog('inner')).toBeNull();
    expectOnTop('outer', root);

    await escape();
    expect(dialog('outer')).toBeNull();
    expect(root).not.toHaveAttribute('inert');
  });

  it('Modal > Lightbox > Modal: the page stays inert all the way down', async () => {
    const root = await mount(
      <ModalHost name="one">
        <LightboxHost name="two">
          <ModalHost name="three" />
        </LightboxHost>
      </ModalHost>,
    );
    expectOnTop('three', root);
    await escape();
    expectOnTop('two', root);
    await escape();
    expectOnTop('one', root);
    await escape();
    expect(root).not.toHaveAttribute('inert');
  });

  it('Modal > open Popover > Modal: one Escape closes one surface', async () => {
    await mount(
      <ModalHost name="outer">
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>
            <ModalHost name="inner" />
            <p>Panel body</p>
          </Popover.Content>
        </Popover>
      </ModalHost>,
    );
    expect(dialog('inner')).toHaveFocus();
    expect(screen.getByText('Panel body').closest('[inert]')).not.toBeNull();
    await escape();
    expect(dialog('inner')).toBeNull();
    expectUsable(screen.getByText('Panel body'));
    await escape();
    expect(screen.queryByText('Panel body')).toBeNull();
    expect(dialog('outer')).not.toBeNull();
    await escape();
    expect(dialog('outer')).toBeNull();
  });

  it('open Popover > open Popover: the inner one has focus and closes first', async () => {
    await mount(
      <Popover defaultOpen>
        <Popover.Trigger>
          <Button>Outer</Button>
        </Popover.Trigger>
        <Popover.Content>
          <p>Outer body</p>
          <Popover defaultOpen>
            <Popover.Trigger>
              <Button>Inner</Button>
            </Popover.Trigger>
            <Popover.Content>
              <p>Inner body</p>
            </Popover.Content>
          </Popover>
        </Popover.Content>
      </Popover>,
    );
    expect(screen.getByText('Inner body').parentElement).toHaveFocus();
    await escape();
    expect(screen.queryByText('Inner body')).toBeNull();
    expect(screen.getByText('Outer body')).toBeInTheDocument();
  });

  // DS-137
  it.each(['Modal', 'Drawer', 'Lightbox'] as const)(
    '%s > open Popover: the popover is usable and keeps its focus',
    async (name) => {
      const Outer = HOSTS[name];
      const root = await mount(
        <Outer name="outer">
          <Popover defaultOpen>
            <Popover.Trigger>
              <Button>Filters</Button>
            </Popover.Trigger>
            <Popover.Content>
              <p>Panel body</p>
            </Popover.Content>
          </Popover>
        </Outer>,
      );
      expectUsable(screen.getByText('Panel body'));
      expect(screen.getByText('Panel body').parentElement).toHaveFocus();
      expect(root).toHaveAttribute('inert');
    },
  );

  it('Modal > open Select: its options can be picked', async () => {
    await mount(
      <ModalHost name="outer">
        <Select defaultOpen aria-label="Stage" options={[{ value: 'won', label: 'Won' }]} />
      </ModalHost>,
    );
    expectUsable(screen.getByRole('option', { name: 'Won' }));
  });

  it('open DropdownMenu > Modal: the menu is covered; Escape closes one at a time', async () => {
    await mount(
      <DropdownMenu defaultOpen>
        <DropdownMenu.Trigger>
          <Button>Actions</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <ModalHost name="inner" />
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    expect(dialog('inner')).toHaveFocus();
    expect(screen.getByText('Edit').closest('[inert]')).not.toBeNull();
    await escape();
    expect(dialog('inner')).toBeNull();
    expect(screen.getByText('Edit')).toBeInTheDocument();
  });

  it('a page Popover beside an open Modal stays behind it', async () => {
    await mount(
      <>
        <ModalHost name="modal" />
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>
            <p>Panel body</p>
          </Popover.Content>
        </Popover>
      </>,
    );
    // Being inert also keeps the focus out, but jsdom does not implement that.
    expect(screen.getByText('Panel body').closest('[inert]')).not.toBeNull();
  });

  it('Modal > Popover > Modal, one after another: the popover works again after the inner one', async () => {
    let show!: (on: boolean) => void;
    function Inner() {
      const [on, setOn] = useState(false);
      show = setOn;
      return (
        <>
          <button>In panel</button>
          <Modal open={on} onOpenChange={setOn} aria-label="inner">
            Inner
          </Modal>
        </>
      );
    }
    await mount(
      <ModalHost name="outer">
        <Popover>
          <Popover.Trigger>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>
            <Inner />
          </Popover.Content>
        </Popover>
      </ModalHost>,
    );
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Filters' })));
    const inPanel = screen.getByText('In panel');
    inPanel.focus();
    await act(async () => show(true));
    expect(inPanel.closest('[inert]')).not.toBeNull();
    await escape();
    expectUsable(inPanel);
    expect(inPanel).toHaveFocus();
  });

  // DS-141
  it.each(['root', 'sub'])(
    'Modal > DropdownMenu > Modal, one after another: the %s panel works again after the inner one',
    async (level) => {
      let show!: (on: boolean) => void;
      function Inner() {
        const [on, setOn] = useState(false);
        show = setOn;
        return (
          <>
            <DropdownMenu.Item closeOnSelect={false} onSelect={() => {}}>
              In panel
            </DropdownMenu.Item>
            <Modal open={on} onOpenChange={setOn} aria-label="inner">
              Inner
            </Modal>
          </>
        );
      }
      await mount(
        <ModalHost name="outer">
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <Button>Actions</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              {level === 'root' ? (
                <Inner />
              ) : (
                <DropdownMenu.Sub open>
                  <DropdownMenu.SubTrigger>More</DropdownMenu.SubTrigger>
                  <DropdownMenu.SubContent>
                    <Inner />
                  </DropdownMenu.SubContent>
                </DropdownMenu.Sub>
              )}
            </DropdownMenu.Content>
          </DropdownMenu>
        </ModalHost>,
      );
      await act(async () => fireEvent.pointerDown(screen.getByRole('button', { name: 'Actions' })));
      const item = screen.getByRole('menuitem', { name: 'In panel' });
      item.focus();
      await act(async () => show(true));
      expect(item.closest('[inert]')).not.toBeNull();
      await escape();
      expect(dialog('inner')).toBeNull();
      expectUsable(item);
      expect(item).toHaveFocus();
    },
  );

  it('Modal > open DropdownMenu: the menu has focus and its items work', async () => {
    const onSelect = vi.fn();
    await mount(
      <ModalHost name="outer">
        <DropdownMenu defaultOpen>
          <DropdownMenu.Trigger>
            <Button>Actions</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={onSelect}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </ModalHost>,
    );
    expectUsable(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(screen.getByRole('menu')).toHaveFocus();
    await escape();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(dialog('outer')).not.toBeNull();
  });

  it('Popover > open Select: the popover takes focus, since a listbox never does', async () => {
    await mount(
      <Popover defaultOpen>
        <Popover.Trigger>
          <Button>Filters</Button>
        </Popover.Trigger>
        <Popover.Content>
          <p>Panel body</p>
          <Select defaultOpen aria-label="Stage" options={[{ value: 'won', label: 'Won' }]} />
        </Popover.Content>
      </Popover>,
    );
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Panel body').parentElement).toHaveFocus();
  });

  it('a host mounted already open over another keeps the page inert', async () => {
    let show!: (on: boolean) => void;
    function Page() {
      const [on, setOn] = useState(false);
      show = setOn;
      return <ModalHost name="outer">{on && <ModalHost name="inner" />}</ModalHost>;
    }
    const root = await mount(<Page />);
    expectOnTop('outer', root);
    await act(async () => show(true));
    expectOnTop('inner', root);
    await act(async () => show(false));
    expectOnTop('outer', root);
  });

  it('gives the outer dialog its initial focus once the inner one closes', async () => {
    function Page() {
      const [field, setField] = useState<HTMLInputElement | null>(null);
      return (
        <Modal open onOpenChange={() => {}} aria-label="outer" initialFocusRef={{ current: field }}>
          <input aria-label="First field" ref={setField} />
          <ModalHost name="inner" />
        </Modal>
      );
    }
    await mount(<Page />);
    expect(dialog('inner')).toHaveFocus();
    await escape();
    expect(document.querySelector('input')).toHaveFocus();
  });

  it('keeps an inner returnFocusRef over the outer initial focus', async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      const [target, setTarget] = useState<HTMLButtonElement | null>(null);
      return (
        <ModalHost name="outer">
          <button ref={setTarget}>Row</button>
          <Modal
            open={open}
            onOpenChange={setOpen}
            aria-label="inner"
            returnFocusRef={{ current: target }}
          >
            Confirm
          </Modal>
        </ModalHost>
      );
    }
    await mount(<Page />);
    await escape();
    expect(screen.getByRole('button', { name: 'Row' })).toHaveFocus();
  });
});

// DS-138: jsdom has no layers, so this reads the elevated layer the panel gets.
// tests/popover-nested-press.spec.ts compares the real ones.
describe('a panel covered by a dialog opened from it', () => {
  const layer = (el: HTMLElement) =>
    el
      .closest<HTMLElement>('[data-in-overlay][style]')!
      .style.getPropertyValue('--z-overlay-floating');
  const closed = (panel: () => HTMLElement | null) => {
    try {
      return !panel();
    } catch {
      return true; // a getByRole or parentElement that found nothing
    }
  };
  const under = (n: number) => `calc(var(--z-modal) + ${n})`;

  function Later({ children }: { children: ReactNode }) {
    const [on, setOn] = useState(false);
    return (
      <>
        <button onClick={() => setOn(true)}>Open next</button>
        {on && children}
      </>
    );
  }
  const openNext = (n: number) =>
    act(async () => {
      fireEvent.click(screen.getAllByText('Open next')[n]!);
    });

  it('Popover: sits above its own dialog and below every later one', async () => {
    await act(async () => {
      render(
        <ModalHost name="a">
          <Popover defaultOpen>
            <Popover.Trigger>
              <Button>Filters</Button>
            </Popover.Trigger>
            <Popover.Content>
              <p>Panel body</p>
              <Later>
                <ModalHost name="b">
                  <Later>
                    <ModalHost name="c" />
                  </Later>
                </ModalHost>
              </Later>
            </Popover.Content>
          </Popover>
        </ModalHost>,
      );
    });
    const body = screen.getByText('Panel body');
    expect(layer(body)).toBe('');
    await openNext(0);
    expect(layer(body)).toBe(under(1));
    await openNext(1); // a third dialog: the panel keeps its place
    expect(layer(body)).toBe(under(1));
    await escape();
    expect(layer(body)).toBe(under(1));
    await escape();
    expect(layer(body)).toBe('');
  });

  it('DropdownMenu: the same', async () => {
    await act(async () => {
      render(
        <ModalHost name="a">
          <DropdownMenu defaultOpen>
            <DropdownMenu.Trigger>
              <Button>Actions</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
              <Later>
                <ModalHost name="b" />
              </Later>
            </DropdownMenu.Content>
          </DropdownMenu>
        </ModalHost>,
      );
    });
    expect(layer(screen.getByText('Edit'))).toBe('');
    await openNext(0);
    expect(layer(screen.getByText('Edit'))).toBe(under(1));
    await escape();
    expect(layer(screen.getByText('Edit'))).toBe('');
  });

  it('a nested Popover on the page goes under the first dialog', async () => {
    await act(async () => {
      render(
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Outer</Button>
          </Popover.Trigger>
          <Popover.Content>
            <Popover defaultOpen>
              <Popover.Trigger>
                <Button>Inner</Button>
              </Popover.Trigger>
              <Popover.Content>
                <p>Panel body</p>
                <Later>
                  <ModalHost name="a" />
                </Later>
              </Popover.Content>
            </Popover>
          </Popover.Content>
        </Popover>,
      );
    });
    expect(layer(screen.getByText('Panel body'))).toBe('');
    await openNext(0);
    expect(layer(screen.getByText('Panel body'))).toBe(under(-1));
  });

  // DS-142: these close when they lose the focus, but not to a dialog over them.
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));
  const PICKERS = [
    ['DatePicker', DatePicker],
    ['DateRangePicker', DateRangePicker],
  ] as const;
  it.each(PICKERS.flatMap(([n, P]) => [[n, 'input', P] as const, [n, 'calendar', P] as const]))(
    '%s with focus in the %s: a dialog takes the focus, then gives it back',
    async (_, where, Picker) => {
      await act(async () => {
        render(
          <>
            <ModalHost name="a">
              <Picker aria-label="Due" />
            </ModalHost>
            <Later>
              <ModalHost name="b" />
            </Later>
          </>,
        );
      });
      const field = screen.getByRole('textbox', { name: 'Due' });
      field.focus();
      fireEvent.click(field);
      if (where === 'calendar') fireEvent.keyDown(field, { key: 'ArrowDown' });
      await settle();
      const focused = document.activeElement;
      expect(focused === field).toBe(where === 'input');
      await openNext(0);
      await settle();
      expect(dialog('b')).toHaveFocus();
      await escape();
      await settle();
      expect(focused).toHaveFocus();
      expectUsable(screen.getByRole('dialog', { name: 'Open calendar' }));
    },
  );

  it.each(PICKERS)(
    '%s: leaving it closes the calendar, also when the change opens a dialog',
    async (name, Picker) => {
      function Page() {
        const [on, setOn] = useState(false);
        return (
          <ModalHost name="a">
            <button>Before</button>
            <Picker aria-label="Due" onChange={() => setOn(true)} />
            {on && <ModalHost name="b" />}
          </ModalHost>
        );
      }
      await act(async () => {
        render(<Page />);
      });
      const field = screen.getByRole('textbox', { name: 'Due' });
      await act(async () => field.focus());
      fireEvent.click(field);
      const day = (d: number) => new Date(2026, 0, d).toLocaleDateString('en-US');
      fireEvent.change(field, {
        target: { value: name === 'DatePicker' ? day(5) : `${day(5)} — ${day(9)}` },
      });
      await act(async () => screen.getByText('Before').focus());
      await settle();
      expect(dialog('b')).toHaveFocus();
      expect(screen.queryByRole('dialog', { name: 'Open calendar', hidden: true })).toBeNull();
    },
  );

  it('DatePicker: a dialog opened by leaving the time input keeps the focus', async () => {
    function Page() {
      const [on, setOn] = useState(false);
      return (
        <ModalHost name="a">
          <button>Before</button>
          <DatePicker
            aria-label="Due"
            granularity="minute"
            defaultValue={new Date(2026, 0, 5)}
            onChange={() => setOn(true)}
          />
          {on && <ModalHost name="b" />}
        </ModalHost>
      );
    }
    await act(async () => {
      render(<Page />);
    });
    fireEvent.click(screen.getByRole('textbox', { name: 'Due' }));
    await settle();
    const time = screen
      .getByRole('dialog', { name: 'Open calendar' })
      .querySelector<HTMLInputElement>('input')!;
    await act(async () => time.focus());
    fireEvent.change(time, { target: { value: '10:30' } });
    const seen: unknown[] = [];
    const log = () => seen.push(document.activeElement?.getAttribute('aria-label'));
    await act(async () => screen.getByText('Before').focus());
    document.addEventListener('focusin', log);
    await settle();
    document.removeEventListener('focusin', log);
    expect(dialog('b')).toHaveFocus();
    expect(seen).not.toContain('Due');
    expect(screen.queryByRole('dialog', { name: 'Open calendar', hidden: true })).toBeNull();
  });

  // DS-143: the editor's panels, rendered on their own as in escapeYield.test.tsx.
  const RECT = { top: 0, left: 0, width: 0, height: 0 };
  const EMBED: Block = {
    id: 'e',
    type: 'embed',
    provider: 'youtube',
    href: 'https://x.test/',
    inlines: [],
  };
  const noop = () => {};
  const EDITOR_PANELS: [string, (onClose: () => void) => ReactNode, () => HTMLElement][] = [
    [
      'link bubble',
      (onClose) => (
        <RichTextLinkEditor
          href=""
          editing={false}
          anchorRect={RECT}
          onApply={noop}
          onRemove={noop}
          onCancel={onClose}
        />
      ),
      () => screen.getByRole('group', { name: 'Edit link' }),
    ],
    [
      'attachment settings',
      (onClose) => (
        <RichTextAttachmentConfig
          block={EMBED}
          anchorRect={RECT}
          maxWidth={400}
          onAltChange={noop}
          onAlignChange={noop}
          onWidthChange={noop}
          onWidthReset={noop}
          onReplace={noop}
          onClose={onClose}
        />
      ),
      () => screen.getByRole('group', { name: 'Configure' }),
    ],
    [
      'callout icons',
      (onClose) => (
        <RichTextCalloutIconPicker
          hasIcon={false}
          getAnchorRect={() => RECT}
          onSelect={noop}
          onClose={onClose}
        />
      ),
      () => screen.getByRole('group', { name: 'Icon…' }),
    ],
    [
      'mention list',
      () => (
        <TriggerListbox anchorRect={RECT} listboxId="m" label="Mentions">
          <div role="option">Anna</div>
        </TriggerListbox>
      ),
      () => screen.getByRole('listbox', { name: 'Mentions' }),
    ],
  ];
  it.each(EDITOR_PANELS)(
    'the editor’s %s: a later dialog covers it, gets Escape and presses, then leaves it usable',
    async (name, ui, panel) => {
      const onClose = vi.fn();
      const layerOf = () =>
        [panel(), panel().parentElement!]
          .map((el) => el.style.getPropertyValue('--z-overlay-floating'))
          .join('');
      await act(async () => {
        render(
          <>
            <ModalHost name="a">{ui(onClose)}</ModalHost>
            <Later>
              <ModalHost name="b" />
            </Later>
          </>,
        );
      });
      const focused = document.activeElement;
      expect(layerOf()).toBe('');
      await openNext(0);
      expect(dialog('b')).toHaveFocus();
      expect(layerOf()).toBe(under(1));
      fireEvent.pointerDown(dialog('b')!);
      expect(onClose).not.toHaveBeenCalled();
      await escape();
      expect(screen.queryByRole('dialog', { name: 'b', hidden: true })).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(focused).toHaveFocus();
      expect(layerOf()).toBe('');
      expectUsable(panel());
      if (name === 'mention list') return; // the editor closes it, from its own keys
      await escape();
      expect(onClose).toHaveBeenCalled();
      expect(dialog('a')).toBeInTheDocument();
    },
  );

  it.each(EDITOR_PANELS.slice(0, 3))(
    'the editor’s %s: Escape closes only a tooltip over it, and never reaches a parent of the editor',
    async (_, ui, panel) => {
      const onClose = vi.fn();
      const onParentKey = vi.fn();
      await act(async () => {
        render(
          <ModalHost name="a">
            <div onKeyDown={onParentKey}>{ui(onClose)}</div>
          </ModalHost>,
        );
      });
      expect(panel()).toContainElement(document.activeElement as HTMLElement);
      overlayStack.registerFloating('tooltip');
      await escape();
      overlayStack.unregisterFloating('tooltip');
      expect(onClose).not.toHaveBeenCalled();
      await escape();
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onParentKey).not.toHaveBeenCalled();
    },
  );

  it('a surface that says nothing about Escape leaves it to a later dialog', async () => {
    // The editor's cell selection stays registered without focus: Escape was dead.
    function Surface() {
      useFloatingSurface(true);
      return null;
    }
    await act(async () => {
      render(
        <ModalHost name="a">
          <Surface />
          <Later>
            <ModalHost name="b" />
          </Later>
        </ModalHost>,
      );
    });
    await escape();
    expect(dialog('a')).toBeInTheDocument(); // not covered: the host yields
    await openNext(0);
    await escape();
    expect(screen.queryByRole('dialog', { name: 'b', hidden: true })).toBeNull();
  });

  // DS-138: covered. DS-142: Escape goes to the dialog first. DS-141: the panel
  // works again after it. Opened beside the field, as from a timer or `onCreate`.
  it.each<[string, ReactNode, () => HTMLElement]>([
    [
      'Select',
      <Select
        key="s"
        multiple
        defaultOpen
        aria-label="Tags"
        options={[{ value: 'vip', label: 'VIP' }]}
      />,
      () => screen.getByRole('listbox', { hidden: true }).parentElement!,
    ],
    [
      'DatePicker',
      <DatePicker key="d" aria-label="Due" />,
      () => screen.getByRole('dialog', { name: 'Open calendar', hidden: true }),
    ],
    [
      'DateRangePicker',
      <DateRangePicker key="r" aria-label="Period" />,
      () => screen.getByRole('dialog', { name: 'Open calendar', hidden: true }),
    ],
    [
      'TimeField',
      <TimeField key="t" aria-label="Time" value={{ hours: 9, minutes: 0 }} onChange={() => {}} />,
      () => document.querySelector<HTMLElement>('[data-timefield-popover]')!,
    ],
  ])('%s: covered, then usable again once the dialog closes', async (name, field, panel) => {
    await act(async () => {
      render(
        <>
          <ModalHost name="a">{field}</ModalHost>
          <Later>
            <ModalHost name="b" />
          </Later>
        </>,
      );
    });
    // The date fields open from the input, TimeField from its button.
    if (name !== 'Select')
      await act(async () => {
        const triggers = document.querySelectorAll('[data-modal-portal-root] [aria-haspopup]');
        fireEvent.click(triggers[triggers.length - 1]!);
      });
    expect(layer(panel())).toBe('');
    await openNext(0);
    expect(layer(panel())).toBe(under(1));
    await escape();
    expect(dialog('b')).toBeNull();
    expect(layer(panel())).toBe('');
    expectUsable(panel());
    await escape();
    expect(panel).toSatisfy(closed);
    expect(dialog('a')).not.toBeNull();
    await escape();
    expect(dialog('a')).toBeNull();
  });
});

it('leaves an element that was inert before the dialog inert after it', async () => {
  const own = document.body.appendChild(document.createElement('div'));
  own.setAttribute('inert', '');
  await act(async () => {
    render(<ModalHost name="only" />);
  });
  await escape();
  expect(own).toHaveAttribute('inert');
  own.remove();
});
