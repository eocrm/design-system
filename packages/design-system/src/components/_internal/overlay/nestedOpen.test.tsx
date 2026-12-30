// DS-136: hosts nested and opened in the same render. Layout effects run
// child-first, so without the render-time order the OUTER host registers last
// and covers the inner one.
import { StrictMode, useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Modal } from '../../Modal';
import { Drawer } from '../../Drawer';
import { Lightbox } from '../../Lightbox';
import { Popover } from '../../Popover';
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
    await escape();
    expect(dialog('inner')).toBeNull();
    expect(screen.getByText('Panel body')).toBeInTheDocument();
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
