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
import { Button } from '../../Button';
import { overlayStack } from './index';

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

// DS-138: the level sets the z-index (coveredLevel.test.ts checks the CSS).
describe('a panel covered by a dialog opened from it', () => {
  const level = (el: HTMLElement | null) => {
    const panel = el?.closest<HTMLElement>('[data-popover-content], [data-dropdown-menu-content]');
    return panel?.hasAttribute('data-covered')
      ? panel.style.getPropertyValue('--covered-level')
      : null;
  };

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
    expect(level(body)).toBeNull();
    await openNext(0);
    expect(level(body)).toBe('1');
    await openNext(1); // a third dialog: the panel keeps its place
    expect(level(body)).toBe('1');
    await escape();
    expect(level(body)).toBe('1');
    await escape();
    expect(level(body)).toBeNull();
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
    expect(level(screen.getByText('Edit'))).toBeNull();
    await openNext(0);
    expect(level(screen.getByText('Edit'))).toBe('1');
    await escape();
    expect(level(screen.getByText('Edit'))).toBeNull();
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
