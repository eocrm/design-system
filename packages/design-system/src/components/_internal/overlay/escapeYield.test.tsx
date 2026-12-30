// #274 — parametrized host-yield contract: with a floating surface open
// inside a Modal, the FIRST Escape closes only the surface and the SECOND
// closes the host. Deleting any surface's useFloatingSurface registration
// (or its consumeEscape call) fails its case here. (Select's case lives in
// Modal.test.tsx / Drawer.test.tsx.)
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { Modal } from '../../Modal';
import { Drawer } from '../../Drawer';
import { Lightbox } from '../../Lightbox';
import { Popover } from '../../Popover';
import { Tooltip } from '../../Tooltip';
import { Tour } from '../../Tour';
import { Select } from '../../Select';
import { DropdownMenu } from '../../DropdownMenu';
import { DatePicker } from '../../DatePicker';
import { DateRangePicker } from '../../DateRangePicker';
import { TimeField } from '../../TimeField';
import { Rail } from '../../Rail';
import { TopBar } from '../../TopBar';
import { Button } from '../../Button';
import { CodeInput } from '../../CodeInput';
import { LiquidEditor } from '../../LiquidEditor';
import { LocaleProvider } from '../../../i18n/LocaleProvider';
import { RichTextLinkEditor } from '../../RichTextEditor/RichTextLinkEditor';
import { RichTextMentionMenu } from '../../RichTextEditor/RichTextMentionMenu';
import { RichTextAttachmentConfig } from '../../RichTextEditor/RichTextAttachmentConfig';
import type { Block } from '../../RichText/engine/model';
import { overlayStack } from './index';

function Host({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <LocaleProvider locale="en-US">
      <Modal open={open} onOpenChange={setOpen} aria-label="Host">
        {children}
      </Modal>
    </LocaleProvider>
  );
}

afterEach(() => {
  overlayStack._reset();
});

const dialogOpen = () => screen.queryAllByRole('dialog').length > 0;

describe('Escape yield contract per surface (#274)', () => {
  it('Popover: first Escape closes the popover, second the modal', async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>
            <div>Panel body</div>
          </Popover.Content>
        </Popover>
      </Host>,
    );
    expect(screen.getByText('Panel body')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Panel body')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('Tooltip: first Escape dismisses the tooltip, second closes the modal (#281)', () => {
    render(
      <Host>
        <Tooltip content="Tip" delay={0}>
          <Button>Info</Button>
        </Tooltip>
      </Host>,
    );
    // Open via hover (delay 0) — avoids the :focus-visible gate; the Escape
    // handling under test is identical however it opened.
    act(() => {
      fireEvent.pointerEnter(screen.getByRole('button', { name: 'Info' }));
    });
    expect(screen.getByRole('tooltip')).toHaveTextContent('Tip');
    // First Escape: the host's capture listener runs first but yields because
    // the tooltip is a registered floating surface (useFloatingSurface) — so the
    // tooltip dismisses and the modal survives. (Deleting the registration would
    // close the modal here.)
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(dialogOpen()).toBe(true);
    // Second Escape: nothing floating left → the modal closes.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(dialogOpen()).toBe(false);
  });

  it('DropdownMenu: first Escape closes the menu, second the modal', async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <DropdownMenu defaultOpen>
          <DropdownMenu.Trigger>
            <Button>Actions</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Host>,
    );
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('TimeField: first Escape closes the clock, second the modal', async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <TimeField aria-label="Time" value={{ hours: 9, minutes: 30 }} onChange={() => {}} />
      </Host>,
    );
    await user.click(screen.getByRole('button', { name: /Open time list/i }));
    expect(document.querySelector('[data-timefield-popover="true"]')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(document.querySelector('[data-timefield-popover="true"]')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('DatePicker: first Escape closes the calendar, second the modal', async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <DatePicker aria-label="Due" value={null} onChange={() => {}} />
      </Host>,
    );
    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    // Two dialogs open: the modal + the calendar popover.
    expect(screen.getAllByRole('dialog').length).toBe(2);
    await user.keyboard('{Escape}');
    expect(screen.getAllByRole('dialog').length).toBe(1);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('Rail flyout: first Escape closes the flyout, second the modal', () => {
    vi.useFakeTimers();
    try {
      function RailHost() {
        const [open, setOpen] = useState(true);
        return (
          <Modal open={open} onOpenChange={setOpen} aria-label="Host">
            <Rail defaultCollapsed>
              <Rail.Section title="Ops">
                <Rail.Group icon={<span aria-hidden />} label="Settings">
                  <Rail.Item as="span">Sub A</Rail.Item>
                </Rail.Group>
              </Rail.Section>
            </Rail>
          </Modal>
        );
      }
      render(<RailHost />);
      const trigger = screen.getByRole('button', { name: /Settings/ });
      act(() => {
        fireEvent.pointerEnter(trigger);
      });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      // Flyout (role=dialog) + modal both open.
      expect(screen.getAllByRole('dialog').length).toBe(2);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.getAllByRole('dialog').length).toBe(1);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryAllByRole('dialog').length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('RTE link editor: first Escape cancels the bubble, second closes the modal', async () => {
    const user = userEvent.setup();
    function LinkHost() {
      const [open, setOpen] = useState(true);
      // Mounted after the modal (via the Add link click) so the modal's
      // capture listener runs first — see the attachment-config case.
      const [bubble, setBubble] = useState(false);
      return (
        <Modal open={open} onOpenChange={setOpen} aria-label="Host">
          <Button onClick={() => setBubble(true)}>Add link</Button>
          {bubble ? (
            <RichTextLinkEditor
              href=""
              editing={false}
              anchorRect={{ top: 10, left: 10, width: 10, height: 10 }}
              onApply={() => {}}
              onRemove={() => {}}
              onCancel={() => setBubble(false)}
            />
          ) : null}
        </Modal>
      );
    }
    render(<LinkHost />);
    await user.click(screen.getByRole('button', { name: 'Add link' }));
    expect(screen.getByRole('group')).toBeInTheDocument();
    // The modal's focus trap must NOT steal focus from the bubble.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('DateRangePicker: first Escape closes the calendar, second the modal', async () => {
    const user = userEvent.setup();
    render(
      <Host>
        <DateRangePicker aria-label="Period" value={null} onChange={() => {}} />
      </Host>,
    );
    await user.click(screen.getByRole('button', { name: 'Open calendar' }));
    // Two dialogs open: the modal + the calendar popover.
    expect(screen.getAllByRole('dialog').length).toBe(2);
    await user.keyboard('{Escape}');
    expect(screen.getAllByRole('dialog').length).toBe(1);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('LiquidEditor autocomplete: first Escape closes the menu, second the modal', async () => {
    const user = userEvent.setup();
    function LiquidHost() {
      const [open, setOpen] = useState(true);
      const [value, setValue] = useState('');
      return (
        <Modal open={open} onOpenChange={setOpen} aria-label="Host">
          <LiquidEditor
            value={value}
            onChange={setValue}
            variables={[{ code: 'first_name', label: 'First name', type: 'text' }]}
          />
        </Modal>
      );
    }
    render(<LiquidHost />);
    const ta = screen.getByRole('combobox');
    await user.click(ta);
    // `{{{{ fir` types the literal `{{ fir` (userEvent escapes `{` by doubling).
    await user.type(ta, '{{{{ fir');
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('CodeInput suggestions: first Escape closes the list, second the modal', async () => {
    const user = userEvent.setup();
    function CodeHost() {
      const [value, setValue] = useState('');
      return (
        <Host>
          <CodeInput
            value={value}
            onChange={setValue}
            suggest={(_value, caret) => ({
              from: 0,
              to: caret,
              options: [{ insert: 'height', label: 'height' }],
            })}
          />
        </Host>
      );
    }
    render(<CodeHost />);
    await user.type(screen.getByRole('combobox'), 'he');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('RTE mention menu: first Escape closes the menu, second the modal', async () => {
    const user = userEvent.setup();
    function MentionHost() {
      const [open, setOpen] = useState(true);
      const [menu, setMenu] = useState(true);
      return (
        <Modal open={open} onOpenChange={setOpen} aria-label="Host">
          {/* The real editor closes the menu from its own element-scoped
              keydown — mirror that here; the menu itself only registers. */}
          <div onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}>
            <Button>Editor stand-in</Button>
          </div>
          {menu ? (
            <RichTextMentionMenu
              items={[{ id: 'u1', label: 'Alice' }]}
              activeIndex={0}
              anchorRect={{ top: 10, left: 10, width: 0, height: 16 }}
              listboxId="lb"
              getOptionId={(i) => `opt-${i}`}
              label="Mentions"
              emptyLabel="No matches"
              onSelect={() => {}}
              onHover={() => {}}
            />
          ) : null}
        </Modal>
      );
    }
    render(<MentionHost />);
    expect(screen.getByRole('listbox', { name: 'Mentions' })).toBeInTheDocument();
    // The real editor owns focus while the menu is open — mirror that, else
    // the element-scoped close handler never sees the press. Click (not bare
    // .focus()): the Modal's initial-focus microtask is still pending at the
    // first await and would steal a synchronously-set focus.
    await user.click(screen.getByRole('button', { name: 'Editor stand-in' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });

  it('RTE attachment config: Escape with focus OUTSIDE the popover closes it, second press the modal', async () => {
    const user = userEvent.setup();
    const block: Block = {
      id: 'a',
      type: 'attachment',
      status: 'ready',
      src: 'http://u/p.png',
      mime: 'image/png',
      name: 'p.png',
      alt: 'Chart',
      inlines: [],
    };
    function ConfigHost() {
      const [open, setOpen] = useState(true);
      // Mounted AFTER the modal (via the Configure click) so listener order
      // matches production: the modal's capture listener registered first and
      // runs first — ONLY the useFloatingSurface registration saves the host.
      // Mounting both in one commit would register the config's listener
      // first (child effects run before parent effects) and consumeEscape
      // would mask a deleted registration.
      const [cfg, setCfg] = useState(false);
      return (
        <Modal open={open} onOpenChange={setOpen} aria-label="Host">
          <Button onClick={() => setCfg(true)}>Configure</Button>
          <Button>Elsewhere</Button>
          {cfg ? (
            <RichTextAttachmentConfig
              block={block}
              anchorRect={{ top: 10, left: 10, width: 200, height: 120 }}
              maxWidth={600}
              onAltChange={() => {}}
              onAlignChange={() => {}}
              onWidthChange={() => {}}
              onWidthReset={() => {}}
              onReplace={() => {}}
              onClose={() => setCfg(false)}
            />
          ) : null}
        </Modal>
      );
    }
    render(<ConfigHost />);
    await user.click(screen.getByRole('button', { name: 'Configure' }));
    expect(screen.getByRole('group')).toBeInTheDocument();
    expect(overlayStack.hasOpenFloating()).toBe(true);
    // Focus OUTSIDE the popover: only the document-capture listener sees this
    // press (the container onKeyDown is dead) — pins that listener specifically.
    // No click (pointerdown-outside would dismiss the popover); bare .focus()
    // is safe here — the Modal's initial-focus microtask flushed during the
    // Configure click.
    screen.getByRole('button', { name: 'Elsewhere' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group')).toBeNull();
    expect(dialogOpen()).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });
});

describe('Surface-in-surface Escape ordering (#280)', () => {
  it('Select inside a Popover: first Escape closes the Select, second the Popover', async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="en-US">
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Filters</Button>
          </Popover.Trigger>
          <Popover.Content>
            <span>panel body</span>
            <Select
              options={[
                { value: 'a', label: 'Alpha' },
                { value: 'b', label: 'Beta' },
              ]}
              placeholder="Pick"
            />
          </Popover.Content>
        </Popover>
      </LocaleProvider>,
    );
    expect(screen.getByText('panel body')).toBeInTheDocument();
    // Open the Select nested inside the popover.
    await user.click(screen.getByRole('combobox', { name: 'Pick' }));
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    // First Escape: only the INNERMOST surface (the Select) closes; the popover
    // survives. Before #280 both closed on this one press.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByText('panel body')).toBeInTheDocument();
    // Second Escape: the popover is now innermost → it closes.
    await user.keyboard('{Escape}');
    expect(screen.queryByText('panel body')).toBeNull();
  });

  it('Popover inside a Popover: first Escape closes the inner, second the outer', async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="en-US">
        <Popover defaultOpen>
          <Popover.Trigger>
            <Button>Outer</Button>
          </Popover.Trigger>
          <Popover.Content>
            <span>outer body</span>
            <Popover>
              <Popover.Trigger>
                <Button>Open inner</Button>
              </Popover.Trigger>
              <Popover.Content>
                <span>inner body</span>
              </Popover.Content>
            </Popover>
          </Popover.Content>
        </Popover>
      </LocaleProvider>,
    );
    expect(screen.getByText('outer body')).toBeInTheDocument();
    // Open the inner popover (registers AFTER the outer ⇒ innermost).
    await user.click(screen.getByRole('button', { name: 'Open inner' }));
    expect(screen.getByText('inner body')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('inner body')).toBeNull();
    expect(screen.getByText('outer body')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('outer body')).toBeNull();
  });

  it('DropdownMenu defers Escape while a DEEPER floating surface is open (#280)', async () => {
    // The realistic case is a ConfirmationPopover/Select opened from a menu
    // item; that popover registers as a floating surface AFTER the menu, so it's
    // innermost. Simulate that registration directly (rendering a Popover inside
    // a menu's Content doesn't compose in jsdom) — it exercises the exact
    // isTopFloating deferral the menu's Escape handler uses.
    const user = userEvent.setup();
    render(
      <Host>
        <DropdownMenu defaultOpen>
          <DropdownMenu.Trigger>
            <Button>Actions</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </Host>,
    );
    expect(screen.getByRole('menu')).toBeInTheDocument();
    act(() => overlayStack.registerFloating('deeper-surface'));
    await user.keyboard('{Escape}');
    // The whole menu defers to the deeper surface — it stays open (before #280 it
    // would have closed on this press).
    expect(screen.getByRole('menu')).toBeInTheDocument();
    // Deeper surface gone → the menu is innermost again → Escape closes it.
    act(() => overlayStack.unregisterFloating('deeper-surface'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('DropdownMenu with focus closes though an unrelated submenu is open below it', async () => {
    // Menu A > open Sub > Popover > this menu: A's submenu panel is on the page
    // with a greater depth, so the document listener leaves the press alone.
    const user = userEvent.setup();
    const foreign = document.body.appendChild(document.createElement('div'));
    foreign.setAttribute('data-dropdown-menu-content', '');
    foreign.setAttribute('data-dropdown-depth', '1');
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <Button>Actions</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('menu')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    foreign.remove();
  });

  it('TopBar.Search results panel: first Escape closes the panel, second the Modal', async () => {
    render(
      <Host>
        <TopBar.Search
          placeholder="Search"
          defaultValue="a"
          results={[{ label: 'G', items: [{ id: '1', label: 'One' }] }]}
        />
      </Host>,
    );
    const input = screen.getByRole('combobox', { name: 'Search' });
    await userEvent.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(dialogOpen()).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(dialogOpen()).toBe(false);
  });
});

describe('A host opened from inside a surface closes first (DS-135)', () => {
  type HostProps = { open: boolean; onOpenChange: (open: boolean) => void };
  const HOSTS: [string, (p: HostProps) => ReactNode][] = [
    ['Modal', (p) => <Modal {...p} aria-label="Top" children={<button>In host</button>} />],
    ['Drawer', (p) => <Drawer {...p} aria-label="Top" children={<button>In host</button>} />],
    [
      'Lightbox',
      (p) => <Lightbox {...p} items={[{ src: '/a.jpg', alt: 'In host' }]} aria-label="Top" />,
    ],
  ];
  const hostShown = () => screen.queryByText('In host') ?? screen.queryByAltText('In host');

  function Surface({ kind, children }: { kind: string; children: ReactNode }) {
    return kind === 'Popover' ? (
      <Popover defaultOpen>
        <Popover.Trigger>
          <Button>Trigger</Button>
        </Popover.Trigger>
        <Popover.Content>
          <span>surface body</span>
          {children}
        </Popover.Content>
      </Popover>
    ) : (
      <DropdownMenu defaultOpen>
        <DropdownMenu.Trigger>
          <Button>Trigger</Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>surface body</DropdownMenu.Item>
          {children}
        </DropdownMenu.Content>
      </DropdownMenu>
    );
  }

  const CASES = ['Popover', 'DropdownMenu'].flatMap((kind) =>
    HOSTS.map(([name, host]) => [name, kind, host] as const),
  );

  it.each(CASES)(
    '%s in a %s: first Escape the host, second the surface',
    async (_n, kind, host) => {
      const user = userEvent.setup();
      let openHost = () => {};
      function Page() {
        const [open, setOpen] = useState(false);
        openHost = () => setOpen(true);
        return (
          <LocaleProvider locale="en-US">
            <Surface kind={kind}>{host({ open, onOpenChange: setOpen })}</Surface>
          </LocaleProvider>
        );
      }
      render(<Page />);
      await act(async () => openHost());
      expect(hostShown()).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(hostShown()).toBeNull();
      expect(screen.getByText('surface body')).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(screen.queryByText('surface body')).toBeNull();
    },
  );

  it('holds when both open in the same commit', async () => {
    const user = userEvent.setup();
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <LocaleProvider locale="en-US">
          <Surface kind="Popover">{HOSTS[0][1]({ open, onOpenChange: setOpen })}</Surface>
        </LocaleProvider>
      );
    }
    render(<Page />);
    await user.keyboard('{Escape}');
    expect(hostShown()).toBeNull();
    expect(screen.getByText('surface body')).toBeInTheDocument();
  });

  // The card shows above the Modal, so Escape goes to the one that has focus.
  it.each([
    ['before', true],
    ['after', false],
  ])('non-modal Tour, Modal opened %s it: Escape goes to the one with focus', async (_n, first) => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    let show = () => {};
    function Page() {
      const [shown, setShown] = useState(false);
      const [open, setOpen] = useState(true);
      show = () => setShown(true);
      return (
        <LocaleProvider locale="en-US">
          {(!first || shown) && (
            <Tour
              open
              onOpenChange={() => {}}
              onFinish={onFinish}
              modal={false}
              steps={[{ title: 'Tour step' }]}
            />
          )}
          {(first || shown) && HOSTS[0][1]({ open, onOpenChange: setOpen })}
        </LocaleProvider>
      );
    }
    render(<Page />);
    await act(async () => show());
    act(() => screen.getByRole('dialog', { name: 'Tour step' }).focus());
    await user.keyboard('{Escape}');
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(hostShown()).toBeInTheDocument();
    act(() => screen.getByText('In host').focus());
    await user.keyboard('{Escape}');
    expect(hostShown()).toBeNull();
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it('holds for a Modal rendered beside the popover that opened it', async () => {
    const user = userEvent.setup();
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <LocaleProvider locale="en-US">
          <Surface kind="Popover">
            <Button onClick={() => setOpen(true)}>Edit</Button>
          </Surface>
          {HOSTS[0][1]({ open, onOpenChange: setOpen })}
        </LocaleProvider>
      );
    }
    render(<Page />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.keyboard('{Escape}');
    expect(hostShown()).toBeNull();
    expect(screen.getByText('surface body')).toBeInTheDocument();
  });

  it('a surface inside the Modal still closes before it', async () => {
    const user = userEvent.setup();
    function Page() {
      const [open, setOpen] = useState(true);
      return (
        <LocaleProvider locale="en-US">
          <Surface kind="Popover">
            <Modal open={open} onOpenChange={setOpen} aria-label="Top">
              <span>In host</span>
              <Popover defaultOpen>
                <Popover.Trigger>
                  <Button>Inner</Button>
                </Popover.Trigger>
                <Popover.Content>inner body</Popover.Content>
              </Popover>
            </Modal>
          </Surface>
        </LocaleProvider>
      );
    }
    render(<Page />);
    await user.keyboard('{Escape}');
    expect(screen.queryByText('inner body')).toBeNull();
    expect(hostShown()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(hostShown()).toBeNull();
    expect(screen.getByText('surface body')).toBeInTheDocument();
  });

  it('a disableEscapeClose Modal keeps the press from the popover under it', async () => {
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="en-US">
        <Surface kind="Popover">
          <Modal open onOpenChange={() => {}} disableEscapeClose aria-label="Top">
            In host
          </Modal>
        </Surface>
      </LocaleProvider>,
    );
    await user.keyboard('{Escape}');
    expect(hostShown()).toBeInTheDocument();
    expect(screen.getByText('surface body')).toBeInTheDocument();
  });

  // In a browser the closed host can be gone before the surface's listener
  // runs (React flushes between listeners), so the press itself is marked.
  it.each(HOSTS)('%s marks the Escape it closes on', (_n, host) => {
    render(
      <LocaleProvider locale="en-US">
        {host({ open: true, onOpenChange: () => {} })}
      </LocaleProvider>,
    );
    const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => void document.dispatchEvent(press));
    expect(overlayStack.wasEscapeConsumed(press)).toBe(true);
  });

  it.each(['Popover', 'DropdownMenu'])('%s ignores an Escape that is already used', (kind) => {
    render(
      <LocaleProvider locale="en-US">
        <Surface kind={kind}>{null}</Surface>
      </LocaleProvider>,
    );
    const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    overlayStack.consumeEscape(press);
    act(() => void document.dispatchEvent(press));
    expect(screen.getByText('surface body')).toBeInTheDocument();
  });
});
