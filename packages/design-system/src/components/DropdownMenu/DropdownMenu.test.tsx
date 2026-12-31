import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRef, useState, type ReactNode } from 'react';
import axe from 'axe-core';
import { DropdownMenu } from './DropdownMenu';
import { DropdownMenuInternalContext } from './context';
import { Avatar } from '../Avatar';
import { ConfirmationPopover } from '../ConfirmationPopover';
import { Popover } from '../Popover';
import { addTourLayer, markTourTarget } from '../_internal/overlay/tourHold.testutil';

/** Raw SCSS, so a CSS-only contract can be asserted in a CSS-less DOM. */
const dropdownScss = readFileSync(resolve(__dirname, './DropdownMenu.module.scss'), 'utf8');

beforeEach(() => {
  window.ResizeObserver = class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe('DropdownMenu — Trigger', () => {
  it('renders its child unchanged', () => {
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
      </DropdownMenu>,
    );
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  });

  it('sets aria-haspopup="menu" and aria-expanded=false by default', () => {
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
      </DropdownMenu>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('toggles aria-expanded on click', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
      </DropdownMenu>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it("preserves the child element's own onClick", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button" onClick={onClick}>
            Open
          </button>
        </DropdownMenu.Trigger>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('forwards a ref through to the child element', () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button" ref={ref}>
            Open
          </button>
        </DropdownMenu.Trigger>
      </DropdownMenu>,
    );
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});

describe('DropdownMenu — Content', () => {
  it('does not render Content when closed', () => {
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('renders Content with role="menu" when open', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByText('menu body')).toBeInTheDocument();
  });

  it('portals Content outside its parent tree', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const menu = screen.getByRole('menu');
    expect(container.contains(menu)).toBe(false);
    expect(document.body.contains(menu)).toBe(true);
  });

  it('links trigger to content via aria-controls', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    const menu = screen.getByRole('menu');
    expect(trigger).toHaveAttribute('aria-controls', menu.id);
  });

  it('forwards ref and merges className on Content', async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content ref={ref} className="custom-content">
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
    expect(ref.current?.className).toMatch(/custom-content/);
  });

  it('positions Content via inline top/left, not transform (animation contract)', async () => {
    // Animation hooks `transform` for the scale-fade entrance. If Floating UI
    // ever switches back to transform-based positioning, our animation
    // transform would clobber the position. This test locks the contract in.
    //
    // Brittleness note: the regex matches `top:` / `left:` literally. If a
    // future Floating UI version writes `inset:` shorthand instead, this test
    // will fail noisily — that's desired, not a bug. Re-validate manually.
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <div>menu body</div>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const menu = screen.getByRole('menu');
    const style = menu.getAttribute('style') ?? '';
    expect(style).toMatch(/top:/);
    expect(style).toMatch(/left:/);
    // Floating UI writes either nothing or `transform: translate(...)` —
    // assert it does NOT contain a translate(...) (the giveaway signature
    // of transform-based positioning).
    expect(style).not.toMatch(/translate\(/);
  });

  it('declares an @starting-style rule for the content selector (animation hook)', () => {
    // Animation is CSS-only and uses @starting-style for the entrance.
    //
    // We tried walking CSSOM (document.styleSheets) here — vitest with the
    // jsdom environment + CSS-modules plugin does NOT inject component
    // stylesheets into the DOM (CSS modules return a class-name map only,
    // the rules never reach document.styleSheets). So a CSSOM walk yields
    // an empty list and gives no real contract guarantee.
    //
    // Fallback: read the SCSS source directly and assert the animation hooks
    // are present. Weaker than a parsed-CSSOM check (it doesn't validate the
    // rule actually compiles) but it catches the regression we care about:
    // a future refactor silently dropping the @starting-style block or the
    // --opacity-hidden token reference.
    const scssPath = resolve(__dirname, 'DropdownMenu.module.scss');
    const scss = readFileSync(scssPath, 'utf8');
    expect(scss).toMatch(/@starting-style/);
    expect(scss).toMatch(/var\(--opacity-hidden\)/);
    // Locality: ensure the @starting-style block is anchored inside (or close
    // to) a `.content` selector. Catches the "moved to wrong selector" case
    // a bare substring match would miss.
    expect(scss).toMatch(/\.content[^{]*\{[\s\S]{0,500}?@starting-style/);
  });

  it('content panel scrolls when height-clamped (overflow-y on .content)', () => {
    // #303: Floating UI's size middleware sets an inline maxHeight on the
    // panel; without overflow-y the clamped panel clips its items with no
    // scrollbar. Same SCSS-source fallback as the @starting-style test above
    // (jsdom never loads the compiled stylesheet).
    const scssPath = resolve(__dirname, 'DropdownMenu.module.scss');
    const scss = readFileSync(scssPath, 'utf8');
    // [^}]* bounds the match inside the .content block — an overflow-y in a
    // LATER rule must not satisfy this.
    expect(scss).toMatch(/\.content\s*\{[^}]*overflow-y:\s*auto/);
    expect(scss).toMatch(/\.content\s*\{[^}]*overflow-x:\s*hidden/);
  });

  it('caps the content panel to Floating UI available width', async () => {
    const innerWidthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    const clientWidthDescriptor = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'clientWidth',
    );
    const clientHeightDescriptor = Object.getOwnPropertyDescriptor(
      document.documentElement,
      'clientHeight',
    );
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    });

    try {
      const user = userEvent.setup();
      render(
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content minWidth={500}>
            <DropdownMenu.Item onSelect={() => {}}>{'V'.repeat(255)}</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>,
      );
      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.getBoundingClientRect = () =>
        ({
          x: 8,
          y: 8,
          top: 8,
          left: 8,
          right: 64,
          bottom: 48,
          width: 56,
          height: 40,
          toJSON: () => undefined,
        }) as DOMRect;

      await user.click(trigger);
      const menu = screen.getByRole('menu');
      await waitFor(() => expect(menu.style.maxWidth).toBe('384px'));
      expect(menu.style.minWidth).toBe('calc(384px)');
    } finally {
      if (innerWidthDescriptor) Object.defineProperty(window, 'innerWidth', innerWidthDescriptor);
      if (clientWidthDescriptor) {
        Object.defineProperty(document.documentElement, 'clientWidth', clientWidthDescriptor);
      } else {
        delete (document.documentElement as unknown as { clientWidth?: number }).clientWidth;
      }
      if (clientHeightDescriptor) {
        Object.defineProperty(document.documentElement, 'clientHeight', clientHeightDescriptor);
      } else {
        delete (document.documentElement as unknown as { clientHeight?: number }).clientHeight;
      }
    }
  });

  it('allows unbroken item labels to wrap within a width-clamped panel', () => {
    const scssPath = resolve(__dirname, 'DropdownMenu.module.scss');
    const scss = readFileSync(scssPath, 'utf8');
    expect(scss).toMatch(/\.itemLabel\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });
});

describe('DropdownMenu — Item / Separator', () => {
  async function openMenu() {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => {}} disabled>
            Disabled
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    return { user };
  }

  it('renders items with role="menuitem"', async () => {
    await openMenu();
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
  });

  it('renders Separator with role="separator"', async () => {
    await openMenu();
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('fires onSelect on click of enabled item', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={onSelect}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('does not fire onSelect on click of disabled item', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={onSelect} disabled>
            Edit
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('sets aria-disabled="true" on disabled items', async () => {
    await openMenu();
    const disabled = screen.getByRole('menuitem', { name: 'Disabled' });
    expect(disabled).toHaveAttribute('aria-disabled', 'true');
  });

  it('merges className on Item and Separator', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} className="custom-item">
            Edit
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="custom-sep" />
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitem', { name: 'Edit' }).className).toMatch(/custom-item/);
    expect(screen.getByRole('separator').className).toMatch(/custom-sep/);
  });
});

describe('DropdownMenu — dismissal', () => {
  function setup() {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <div>
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={onSelect}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
        <button type="button">Outside</button>
      </div>,
    );
    return { user, onSelect };
  }

  it('closes on outside click (pointerdown on document)', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    const { user } = setup();
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('closes on Tab from inside the menu; focus moves past the trigger per WAI', async () => {
    const { user } = setup();
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    screen.getByRole('menu').focus();
    await user.tab();
    expect(screen.queryByRole('menu')).toBeNull();
    // After closing, the trigger was momentarily focused, then default Tab
    // continued to the next focusable element — the WAI-ARIA menu pattern.
    // jsdom does not advance native Tab past the trigger, so we assert the
    // softer form: focus left the trigger (moved to body or next element),
    // confirming preventDefault was NOT called.
    expect(trigger).not.toHaveFocus();
  });

  it('fires onSelect, closes, and refocuses the trigger when clicking an item', async () => {
    const { user, onSelect } = setup();
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Edit' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('clicking the trigger while open closes the menu (no re-open via outside-click)', async () => {
    const { user } = setup();
    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(trigger);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('mouse-opening does NOT auto-focus an item; ArrowDown then focuses first', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Alpha</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Beta</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // Menu is open, but no item has focus yet.
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).not.toHaveFocus();
    expect(screen.getByRole('menuitem', { name: 'Beta' })).not.toHaveFocus();
    // First ArrowDown moves to first enabled item.
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
  });
});

describe('DropdownMenu — Trigger keyboard open', () => {
  function renderMenu() {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>First</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Second</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it.each(['{Enter}', ' ', '{ArrowDown}'])(
    'opens the menu when Trigger receives %s',
    async (key) => {
      const { user } = renderMenu();
      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      await user.keyboard(key);
      expect(screen.getByRole('menu')).toBeInTheDocument();
    },
  );

  it('opens the menu when Trigger receives ArrowUp', async () => {
    const { user } = renderMenu();
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});

describe('DropdownMenu — item navigation', () => {
  function renderMenu(extra?: ReactNode) {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Alpha</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}} disabled>
            Beta
          </DropdownMenu.Item>
          <DropdownMenu.Separator />
          <DropdownMenu.Item onSelect={() => {}}>Gamma</DropdownMenu.Item>
          {extra}
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('first enabled item is active on open via ArrowDown', async () => {
    const { user } = renderMenu();
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
  });

  it('scrolls the focused item into view as keyboard nav moves it (#303)', async () => {
    // jsdom has no scrollIntoView, so define a spy (the component calls it
    // optionally). Item focus uses preventScroll (page-yank guard), which also
    // suppresses scrolling of the height-clamped panel — the explicit
    // scrollIntoView is what keeps keyboard-focused items visible.
    const scrollSpy = vi.fn();
    const proto = HTMLElement.prototype as unknown as { scrollIntoView?: () => void };
    const original = proto.scrollIntoView;
    proto.scrollIntoView = scrollSpy;
    try {
      const { user } = renderMenu();
      const trigger = screen.getByRole('button', { name: 'Open' });
      trigger.focus();
      await user.keyboard('{ArrowDown}'); // keyboard-open → focus first item
      // The open-path scroll waits for Floating UI's isPositioned (scrolling
      // at focus time would target the panel while it still sits at the
      // document origin and yank the window).
      await waitFor(() => expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' }));
      // Pin WHICH element scrolled — a refactor that scrolls the panel (or
      // scrolls at pre-position focus time) must not pass.
      expect(scrollSpy.mock.instances[0]).toBe(screen.getByRole('menuitem', { name: 'Alpha' }));
      scrollSpy.mockClear();
      await user.keyboard('{ArrowDown}'); // move within the open menu → Gamma
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollSpy.mock.instances[0]).toBe(screen.getByRole('menuitem', { name: 'Gamma' }));
    } finally {
      if (original) proto.scrollIntoView = original;
      else delete proto.scrollIntoView;
    }
  });

  it('last enabled item is active on open via ArrowUp', async () => {
    const { user } = renderMenu();
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Gamma' })).toHaveFocus();
  });

  it('ArrowDown skips disabled items and separators', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // Alpha
    await user.keyboard('{ArrowDown}'); // skip Beta (disabled), skip Separator → Gamma
    expect(screen.getByRole('menuitem', { name: 'Gamma' })).toHaveFocus();
  });

  it('ArrowDown wraps from last enabled to first enabled', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowUp}'); // open at last → Gamma
    await user.keyboard('{ArrowDown}'); // wrap → Alpha
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
  });

  it('ArrowUp wraps from first enabled to last enabled', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // Alpha
    await user.keyboard('{ArrowUp}'); // wrap → Gamma
    expect(screen.getByRole('menuitem', { name: 'Gamma' })).toHaveFocus();
  });

  it('Home jumps to first enabled item', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowUp}'); // Gamma
    await user.keyboard('{Home}'); // → Alpha
    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toHaveFocus();
  });

  it('End jumps to last enabled item', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // Alpha
    await user.keyboard('{End}'); // → Gamma
    expect(screen.getByRole('menuitem', { name: 'Gamma' })).toHaveFocus();
  });

  it('only the active item has tabIndex=0', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    const alpha = screen.getByRole('menuitem', { name: 'Alpha' });
    const beta = screen.getByRole('menuitem', { name: 'Beta' });
    const gamma = screen.getByRole('menuitem', { name: 'Gamma' });
    expect(alpha.tabIndex).toBe(0);
    expect(beta.tabIndex).toBe(-1);
    expect(gamma.tabIndex).toBe(-1);
  });
});

describe('DropdownMenu — item activation by keyboard', () => {
  function renderMenu(onSelect: () => void) {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={onSelect}>Alpha</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Beta</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('Enter on the active item fires onSelect and closes', async () => {
    const onSelect = vi.fn();
    const { user } = renderMenu(onSelect);
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Space on the active item fires onSelect and closes', async () => {
    const onSelect = vi.fn();
    const { user } = renderMenu(onSelect);
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('DropdownMenu — controlled open', () => {
  it('respects the controlled `open` prop', async () => {
    const { rerender } = render(
      <DropdownMenu open={false} onOpenChange={() => {}}>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    expect(screen.queryByRole('menu')).toBeNull();

    rerender(
      <DropdownMenu open={true} onOpenChange={() => {}}>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('calls onOpenChange when internal toggles fire (controlled mode)', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <DropdownMenu open={false} onOpenChange={onOpenChange}>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpenChange).toHaveBeenCalledWith(true);
    // Internal state is NOT mutated when controlled — menu stays closed.
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('DropdownMenu — placement props', () => {
  async function openWith(props: { side?: 'top' | 'bottom'; align?: 'start' | 'center' | 'end' }) {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content {...props}>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
  }

  it('writes data-side and data-align on Content', async () => {
    await openWith({ side: 'top', align: 'end' });
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('data-side', 'top');
    expect(menu).toHaveAttribute('data-align', 'end');
  });

  it('defaults to side=bottom and align=start', async () => {
    await openWith({});
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAttribute('data-side', 'bottom');
    expect(menu).toHaveAttribute('data-align', 'start');
  });
});

describe('DropdownMenu — Item closeOnSelect + consumer onClick chain', () => {
  it('closeOnSelect={false} keeps the menu open after click; onSelect still fires', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item closeOnSelect={false} onSelect={onSelect}>
            Stay open
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: 'Stay open' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('chains a consumer-supplied onClick before onSelect+closeAll', async () => {
    // Locks in the contract Popover.Trigger relies on when it clones onto a
    // <DropdownMenu.Item>: the injected onClick must run inside Item's
    // click handler, not be overridden by Item's own handler.
    const user = userEvent.setup();
    const order: string[] = [];
    const consumerOnClick = () => order.push('consumer');
    const onSelect = () => order.push('onSelect');
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={onSelect} onClick={consumerOnClick}>
            Action
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: 'Action' }));
    expect(order).toEqual(['consumer', 'onSelect']);
  });

  it('consumer onClick e.preventDefault() short-circuits onSelect+closeAll', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={onSelect} onClick={(e) => e.preventDefault()}>
            Guarded
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: 'Guarded' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});

describe('DropdownMenu — Item variants', () => {
  it('applies data-tone="danger" to danger items', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} tone="danger">
            Delete
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-tone', 'danger');
  });

  it('renders icon in leading slot before label', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} icon={<span data-testid="icon" />}>
            Edit
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitem', { name: 'Edit' });
    const icon = screen.getByTestId('icon');
    expect(item).toContainElement(icon);
    // Icon appears before the label in document order.
    const children = Array.from(item.children) as HTMLElement[];
    const iconIdx = children.findIndex((c) => c.contains(icon));
    const labelIdx = children.findIndex((c) => c.textContent === 'Edit');
    expect(iconIdx).toBeLessThan(labelIdx);
    expect(iconIdx).toBeGreaterThanOrEqual(0);
  });

  it('renders shortcut in trailing slot after label', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} shortcut="⌘D">
            Duplicate
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitem', { name: /Duplicate/ });
    expect(item).toHaveTextContent('⌘D');
    const children = Array.from(item.children) as HTMLElement[];
    const labelIdx = children.findIndex((c) => c.textContent === 'Duplicate');
    const shortcutIdx = children.findIndex((c) => c.textContent === '⌘D');
    expect(shortcutIdx).toBeGreaterThan(labelIdx);
  });
});

describe('DropdownMenu — meta slot (issue #469)', () => {
  it('Item renders meta after the label and before the shortcut', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} meta="3 files" shortcut="⌘D">
            Duplicate
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitem', { name: /Duplicate/ });
    const children = Array.from(item.children) as HTMLElement[];
    const labelIdx = children.findIndex((c) => c.textContent === 'Duplicate');
    const metaIdx = children.findIndex((c) => c.textContent === '3 files');
    const shortcutIdx = children.findIndex((c) => c.textContent === '⌘D');
    expect(labelIdx).toBeGreaterThanOrEqual(0);
    // meta and shortcut are separate elements — meta must not be routed
    // through the keyboard-hint slot.
    expect(metaIdx).toBeGreaterThan(labelIdx);
    expect(shortcutIdx).toBeGreaterThan(metaIdx);
    expect(children[metaIdx].className).not.toBe(children[shortcutIdx].className);
  });

  it('separates meta from the label in the accessible name via a non-inline display', () => {
    // jsdom applies no CSS, so accname sees two adjacent spans and glues them
    // ("demoRU"). A real browser separates them because `.item` is
    // `display: flex`, which blockifies every child — so the separation comes
    // from the parent, not from `.meta`'s own `display`. Asserting `.meta` is
    // `inline-flex` still guards the intended treatment (it is a slot, not a
    // run of inline text), but the accessible-name space does not depend on
    // it.
    expect(dropdownScss).toMatch(/\.meta\s*\{[^}]*display:\s*inline-flex/s);
  });

  it('Item meta joins the accessible name (not aria-hidden)', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} meta="3 files">
            Duplicate
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // The meta span carries no aria-hidden, so its text is part of the
    // computed accessible name. The separator between the two spans is
    // whitespace-optional here: jsdom applies no CSS, so accname sees two
    // adjacent inline spans and concatenates them without a space; a real
    // browser sees `.meta { display: inline-flex }` and inserts one.
    expect(screen.getByRole('menuitem', { name: /^Duplicate\s*3 files$/ })).toBeInTheDocument();
  });

  it('RadioItem meta disambiguates two rows with identical labels', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="demo-eu" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="demo-eu" meta="EU">
              demo
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="demo-ru" meta="RU">
              demo
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // Without meta both rows would compute the identical accessible name
    // "demo" — the exact failure the issue reports. (Whitespace-optional:
    // see the note on the Item accessible-name test above.)
    const eu = screen.getByRole('menuitemradio', { name: /^demo\s*EU$/ });
    const ru = screen.getByRole('menuitemradio', { name: /^demo\s*RU$/ });
    expect(eu).toHaveAttribute('aria-checked', 'true');
    expect(ru).toHaveAttribute('aria-checked', 'false');
  });

  it('RadioItem renders meta before shortcut when both are set', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="a" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="a" meta="RU" shortcut="⌘1">
              demo
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitemradio', { name: /demo/ });
    const children = Array.from(item.children) as HTMLElement[];
    const metaIdx = children.findIndex((c) => c.textContent === 'RU');
    const shortcutIdx = children.findIndex((c) => c.textContent === '⌘1');
    expect(metaIdx).toBeGreaterThanOrEqual(0);
    expect(shortcutIdx).toBeGreaterThan(metaIdx);
  });

  it('CheckboxItem renders meta in the trailing slot', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked onCheckedChange={() => {}} meta="12">
            Archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitemcheckbox', { name: /^Archived\s*12$/ })).toBeInTheDocument();
  });

  it('meta accepts an arbitrary ReactNode, not just a string', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} meta={<span data-testid="badge">beta</span>}>
            Preview
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitem', { name: /Preview/ });
    expect(item).toContainElement(screen.getByTestId('badge'));
  });

  it('omitting meta renders no extra slot element', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Rename</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitem', { name: 'Rename' });
    expect(item.children).toHaveLength(1);
  });
});

describe('DropdownMenu — Group and Label', () => {
  it('Label renders as a non-interactive text row', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Label>Sort by</DropdownMenu.Label>
          <DropdownMenu.Item onSelect={() => {}}>Name</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText('Sort by')).toBeInTheDocument();
    // Label is not a menuitem and not focusable.
    expect(screen.queryByRole('menuitem', { name: 'Sort by' })).toBeNull();
  });

  it('Group renders with role="group" and aria-labelledby points at Label id', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Sort by</DropdownMenu.Label>
            <DropdownMenu.Item onSelect={() => {}}>Name</DropdownMenu.Item>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const group = screen.getByRole('group');
    const label = screen.getByText('Sort by');
    expect(group).toHaveAttribute('aria-labelledby', label.id);
    expect(label.id).toBeTruthy();
  });

  it('forwards refs on Group and Label', async () => {
    const user = userEvent.setup();
    const groupRef = createRef<HTMLDivElement>();
    const labelRef = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group ref={groupRef}>
            <DropdownMenu.Label ref={labelRef}>Sort by</DropdownMenu.Label>
            <DropdownMenu.Item onSelect={() => {}}>Name</DropdownMenu.Item>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(groupRef.current).toBeInstanceOf(HTMLDivElement);
    expect(labelRef.current).toBeInstanceOf(HTMLDivElement);
  });

  it('Label outside a Group renders without aria id wiring', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Label>Quick actions</DropdownMenu.Label>
          <DropdownMenu.Item onSelect={() => {}}>Refresh</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText('Quick actions')).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });
});

describe('DropdownMenu — Header', () => {
  function renderHeaderMenu() {
    return render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Header data-testid="hdr">
            <span>Zed Account</span>
            <span>zed@example.com</span>
          </DropdownMenu.Header>
          <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Zeta</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
  }

  it('renders children with role="none" and forwards ref', async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Header ref={ref} data-testid="hdr">
            <span>Zed Account</span>
            <span>zed@example.com</span>
          </DropdownMenu.Header>
          <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const hdr = screen.getByTestId('hdr');
    expect(ref.current).toBe(hdr);
    expect(hdr).toHaveAttribute('role', 'none');
    expect(screen.getByText('zed@example.com')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Zed Account/ })).toBeNull();
  });

  // Header is aria-hidden itself, so an exposed Avatar inside doesn't trip
  // axe's aria-required-children in role="menu".
  it('a Header with a plain Avatar passes axe and is aria-hidden, not overridable', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Header aria-hidden={false} data-testid="hdr">
            <Avatar name="Zed Morgan" />
          </DropdownMenu.Header>
          <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const hdr = screen.getByTestId('hdr');
    expect(hdr).toHaveAttribute('aria-hidden', 'true');
    expect(hdr).toHaveAttribute('role', 'none');
    const results = await axe.run(screen.getByRole('menu'), {
      runOnly: ['aria-required-children'],
    });
    expect(results.violations).toEqual([]);
  });

  it('a Header with an aria-hidden Avatar passes axe inside role="menu"', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Header>
            <Avatar
              aria-hidden
              name="Zed Morgan"
              src="data:image/gif;base64,R0lGODlhAQABAAAAACw="
            />
            <Avatar aria-hidden name="Zed Morgan" />
            <span>Zed Morgan</span>
          </DropdownMenu.Header>
          <DropdownMenu.Item onSelect={() => {}}>Profile</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const results = await axe.run(screen.getByRole('menu'), {
      // jsdom has no layout or canvas, so contrast is unmeasurable here.
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.failureSummary)}`),
    ).toEqual([]);
  });

  it('is normal case (no uppercase transform)', () => {
    const scss = readFileSync(resolve(__dirname, 'DropdownMenu.module.scss'), 'utf8');
    const block = scss.match(/\.header\s*\{[^}]*\}/)?.[0] ?? '';
    expect(block).not.toBe('');
    expect(block).not.toMatch(/text-transform:\s*uppercase/);
    expect(block).not.toMatch(/letter-spacing/);
  });

  it('ArrowDown from the trigger focuses the first menuitem, not the header', async () => {
    const user = userEvent.setup();
    renderHeaderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus());
  });

  it('typeahead ignores the header text', async () => {
    const user = userEvent.setup();
    renderHeaderMenu();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.keyboard('z');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Zeta' })).toHaveFocus());
  });
});

describe('DropdownMenu — typeahead', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // @testing-library/react's asyncWrapper has a setTimeout(0) drain step that
    // only knows how to advance Jest fake timers. Override it to also advance
    // Vitest fake timers so the internal act() wrapper doesn't deadlock.
    configure({
      asyncWrapper: async (cb) => {
        const result = await cb();
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
          vi.advanceTimersByTime(0);
        });
        return result;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    // Restore the default asyncWrapper for all other test suites.
    configure({ asyncWrapper: async (cb) => cb() });
  });

  function renderMenu() {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Duplicate</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Delete</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('single-character typeahead jumps to first matching label', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // Edit active
    await user.keyboard('d');
    expect(screen.getByRole('menuitem', { name: 'Duplicate' })).toHaveFocus();
  });

  it('`textValue` makes rich (non-string) children typeahead-matchable', async () => {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Apple</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}} textValue="Banana">
            <span>Banana</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('b');
    expect(screen.getByRole('menuitem', { name: 'Banana' })).toHaveFocus();
  });

  it('multi-character typeahead accumulates within 500ms', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('d');
    await user.keyboard('e'); // "de"
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  });

  it('buffer resets after 500ms of inactivity', async () => {
    const { user } = renderMenu();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('d');
    vi.advanceTimersByTime(600);
    await user.keyboard('e'); // 'e' alone, "Edit"
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  });

  it('RadioItem `icon` prop keeps first-letter typeahead working (issue #294)', async () => {
    // Regression guard: passing the icon as a prop (not inlined into children)
    // keeps the typeahead label the pure string. Inlining a leading icon would
    // leave the JSX whitespace " " as the first string child → typeahead dead.
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="light" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="light" icon={<span aria-hidden="true" />}>
              Light
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="dark" icon={<span aria-hidden="true" />}>
              Dark
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // opens; first radio active
    await user.keyboard('d'); // jumps to "Dark"
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveFocus();
  });

  it('`meta` stays out of the typeahead label (issue #469)', async () => {
    // meta is a prop, not a child, so the typeahead label remains the pure
    // label string. Typing 'd' must jump to the item *labelled* "Delta",
    // not to "Alpha" (which only carries "Delta" as meta).
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}} meta="Delta">
            Alpha
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => {}}>Delta</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // opens; "Alpha Delta" active
    await user.keyboard('d');
    expect(screen.getByRole('menuitem', { name: 'Delta' })).toHaveFocus();
  });

  it('contrast: INLINING a leading icon into children breaks typeahead (the pitfall `icon` avoids)', async () => {
    // The failure mode #294 documents: with a leading icon inlined into
    // children, the first string child is the whitespace-prefixed text, so the
    // typeahead label no longer starts with the label's first letter and 'd'
    // fails to jump. This is the exact regression the `icon` prop above avoids.
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="light" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="light">
              <span aria-hidden="true" /> Light
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="dark">
              <span aria-hidden="true" /> Dark
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // opens; first radio (Light) active
    await user.keyboard('d'); // would jump to "Dark" IF the label were clean
    // It doesn't — focus stays on the first item because no label starts with 'd'.
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveFocus();
  });
});

describe('DropdownMenu — ItemIndicator', () => {
  it('is a passthrough wrapper component', async () => {
    // Standalone test: ItemIndicator inside a regular Item just renders its
    // children inline (Item doesn't extract it — only CheckboxItem/RadioItem do).
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>
            <DropdownMenu.ItemIndicator>marker</DropdownMenu.ItemIndicator>
            Edit
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByText('marker')).toBeInTheDocument();
  });
});

describe('DropdownMenu — RadioGroup and RadioItem', () => {
  function renderRadio(value: string, onValueChange: (v: string) => void = () => {}) {
    return render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value={value} onValueChange={onValueChange}>
            <DropdownMenu.RadioItem value="name">Name</DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="date">Date</DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="size">Size</DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
  }

  it('renders RadioGroup with role="radiogroup"', async () => {
    const user = userEvent.setup();
    renderRadio('name');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
  });

  it('RadioItems have role="menuitemradio" and aria-checked reflects value', async () => {
    const user = userEvent.setup();
    renderRadio('date');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitemradio', { name: 'Name' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Date' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('clicking a RadioItem fires onValueChange with its value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderRadio('name', onValueChange);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Date' }));
    expect(onValueChange).toHaveBeenCalledWith('date');
  });

  it('default closeOnSelect=true — menu closes after click', async () => {
    const user = userEvent.setup();
    renderRadio('name');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Date' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closeOnSelect={false} keeps menu open after click', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="name" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="name" closeOnSelect={false}>
              Name
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="date" closeOnSelect={false}>
              Date
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Date' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('renders no default glyph on selected or unselected RadioItems (visual cue is the tinted row)', async () => {
    const user = userEvent.setup();
    renderRadio('date');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // The selected item conveys its state via aria-checked + tinted background;
    // no ● or other glyph is rendered into the item text.
    expect(screen.getByRole('menuitemradio', { name: 'Date' }).textContent).not.toContain('●');
    expect(screen.getByRole('menuitemradio', { name: 'Name' }).textContent).not.toContain('●');
  });

  it('forwards refs on RadioGroup and RadioItem', async () => {
    const user = userEvent.setup();
    const groupRef = createRef<HTMLDivElement>();
    const itemRef = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup ref={groupRef} value="name" onValueChange={() => {}}>
            <DropdownMenu.RadioItem ref={itemRef} value="name">
              Name
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(groupRef.current).toBeInstanceOf(HTMLDivElement);
    expect(itemRef.current).toBeInstanceOf(HTMLDivElement);
  });

  it('RadioItem outside a RadioGroup throws a helpful error', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // open={true} so Content renders immediately and RadioItem mounts synchronously.
    expect(() =>
      render(
        <DropdownMenu open={true} onOpenChange={() => {}}>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.RadioItem value="x">X</DropdownMenu.RadioItem>
          </DropdownMenu.Content>
        </DropdownMenu>,
      ),
    ).toThrow(/RadioGroup/);
    spy.mockRestore();
  });

  it('renders custom ItemIndicator only on the selected RadioItem', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="date" onValueChange={() => {}}>
            <DropdownMenu.RadioItem value="name">
              <DropdownMenu.ItemIndicator>
                <span data-testid="indicator-name">★</span>
              </DropdownMenu.ItemIndicator>
              Name
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="date">
              <DropdownMenu.ItemIndicator>
                <span data-testid="indicator-date">★</span>
              </DropdownMenu.ItemIndicator>
              Date
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByTestId('indicator-date')).toBeInTheDocument();
    expect(screen.queryByTestId('indicator-name')).toBeNull();
  });

  it('renders the `icon` prop in a leading slot without polluting the accessible name', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.RadioGroup value="light" onValueChange={() => {}}>
            <DropdownMenu.RadioItem
              value="light"
              icon={<span data-testid="radio-icon" aria-hidden="true" />}
            >
              Light
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // Accessible name stays the pure label — the icon is aria-hidden AND passed
    // outside `children`, which is exactly what keeps typeahead's label clean.
    const item = screen.getByRole('menuitemradio', { name: 'Light' });
    const icon = screen.getByTestId('radio-icon');
    expect(item).toContainElement(icon);
    // Icon precedes the label in document order.
    const children = Array.from(item.children) as HTMLElement[];
    const iconIdx = children.findIndex((c) => c.contains(icon));
    const labelIdx = children.findIndex((c) => c.textContent === 'Light');
    expect(iconIdx).toBeGreaterThanOrEqual(0);
    expect(iconIdx).toBeLessThan(labelIdx);
  });
});

describe('DropdownMenu — CheckboxItem', () => {
  it('renders as role="menuitemcheckbox" with aria-checked', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={true} onCheckedChange={() => {}}>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitemcheckbox', { name: /Show archived/ });
    expect(item).toHaveAttribute('aria-checked', 'true');
  });

  it('aria-checked is false when checked=false', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={() => {}}>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitemcheckbox', { name: /Show archived/ })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('fires onCheckedChange with !checked when clicked', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={onCheckedChange}>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }));
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('default closeOnSelect=false — menu stays open after click', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={() => {}}>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('closeOnSelect={true} closes the menu after click', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={() => {}} closeOnSelect>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('disabled CheckboxItem does not fire onCheckedChange', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={onCheckedChange} disabled>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }));
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it('renders no default glyph in checked or unchecked CheckboxItems (visual cue is the tinted row)', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={true} onCheckedChange={() => {}}>
            Checked
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={() => {}}>
            Unchecked
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Checked' }).textContent).not.toContain(
      '✓',
    );
    expect(screen.getByRole('menuitemcheckbox', { name: 'Unchecked' }).textContent).not.toContain(
      '✓',
    );
  });

  it('forwards refs to the menuitemcheckbox div', async () => {
    const user = userEvent.setup();
    const ref = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem ref={ref} checked={false} onCheckedChange={() => {}}>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  it('renders a custom ItemIndicator when provided and checked', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={true} onCheckedChange={() => {}}>
            <DropdownMenu.ItemIndicator>
              <span data-testid="custom-indicator">★</span>
            </DropdownMenu.ItemIndicator>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByTestId('custom-indicator')).toBeInTheDocument();
    expect(
      screen.getByRole('menuitemcheckbox', { name: /Show archived/ }).textContent,
    ).not.toContain('✓');
  });

  it('hides custom ItemIndicator content when CheckboxItem is unchecked', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem checked={false} onCheckedChange={() => {}}>
            <DropdownMenu.ItemIndicator>
              <span data-testid="custom-indicator">★</span>
            </DropdownMenu.ItemIndicator>
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // Indicator content is not rendered when unchecked. The slot wrapper
    // stays in the DOM so labels stay aligned across mixed checked/unchecked
    // items when the consumer provides indicators throughout.
    expect(screen.queryByTestId('custom-indicator')).toBeNull();
  });

  it('renders the `icon` prop in a leading slot without polluting the accessible name', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.CheckboxItem
            checked={false}
            onCheckedChange={() => {}}
            icon={<span data-testid="check-icon" aria-hidden="true" />}
          >
            Show archived
          </DropdownMenu.CheckboxItem>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const item = screen.getByRole('menuitemcheckbox', { name: 'Show archived' });
    const icon = screen.getByTestId('check-icon');
    expect(item).toContainElement(icon);
    const children = Array.from(item.children) as HTMLElement[];
    const iconIdx = children.findIndex((c) => c.contains(icon));
    const labelIdx = children.findIndex((c) => c.textContent === 'Show archived');
    expect(iconIdx).toBeGreaterThanOrEqual(0);
    expect(iconIdx).toBeLessThan(labelIdx);
  });
});

describe('DropdownMenu — Sub (scaffolding)', () => {
  it('Sub renders its children inside a fresh context (depth > 0)', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <span data-testid="sub-child">child of sub</span>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByTestId('sub-child')).toBeInTheDocument();
  });
});

describe('DropdownMenu — SubTrigger (click only — hover/keyboard in later tasks)', () => {
  function renderSub() {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Regular</DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>More</DropdownMenu.SubTrigger>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('SubTrigger renders as a menuitem in the parent menu', async () => {
    const { user } = renderSub();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('menuitem', { name: /More/ })).toBeInTheDocument();
  });

  it('SubTrigger has aria-haspopup="menu" and aria-expanded=false initially', async () => {
    const { user } = renderSub();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const sub = screen.getByRole('menuitem', { name: /More/ });
    expect(sub).toHaveAttribute('aria-haspopup', 'menu');
    expect(sub).toHaveAttribute('aria-expanded', 'false');
  });

  it('clicking SubTrigger sets aria-expanded=true', async () => {
    const { user } = renderSub();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /More/ }));
    expect(screen.getByRole('menuitem', { name: /More/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('disabled SubTrigger does not open the sub on click', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger disabled>More</DropdownMenu.SubTrigger>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /More/ }));
    expect(screen.getByRole('menuitem', { name: /More/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});

describe('DropdownMenu — SubContent', () => {
  function renderNested() {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>JSON</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('SubContent renders the sub items when sub is open', async () => {
    const { user } = renderNested();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('menuitem', { name: 'CSV' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toBeInTheDocument();
  });

  it('selecting an Item inside SubContent closes the ENTIRE chain', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={onSelect}>CSV</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('menu')).toHaveLength(0);
  });

  it('Escape from inside SubContent closes only the sub (root stays open)', async () => {
    const { user } = renderNested();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    expect(screen.getAllByRole('menu')).toHaveLength(2);
    const subMenu = screen.getAllByRole('menu')[1];
    subMenu.focus();
    await user.keyboard('{Escape}');
    expect(screen.queryAllByRole('menu')).toHaveLength(1);
  });

  it('Escape closes exactly ONE level per press for sub-in-sub nesting (#279)', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>More</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  <DropdownMenu.Item onSelect={() => {}}>Deep</DropdownMenu.Item>
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ })); // opens depth-1
    await user.click(screen.getByRole('menuitem', { name: /More/ })); // opens depth-2
    expect(screen.getAllByRole('menu')).toHaveLength(3);
    // Before #279, a depth-1 listener would stopImmediatePropagation + close,
    // taking the depth-2 panel with it (two levels per press). Now each press
    // closes exactly the innermost level.
    screen.getAllByRole('menu')[2].focus();
    await user.keyboard('{Escape}'); // closes only depth-2
    expect(screen.getAllByRole('menu')).toHaveLength(2);
    await user.keyboard('{Escape}'); // closes depth-1
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    await user.keyboard('{Escape}'); // closes the root
    expect(screen.queryAllByRole('menu')).toHaveLength(0);
  });

  it('SubContent opens to the right of SubTrigger by default', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    // Two open menus: root (data-side="bottom"), sub (data-side="right").
    const menus = screen.getAllByRole('menu');
    const subMenu = menus[1];
    expect(subMenu).toHaveAttribute('data-side', 'right');
  });

  it('clicking far outside closes the entire chain', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          </DropdownMenu.Content>
        </DropdownMenu>
        <button type="button">Outside</button>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    expect(screen.getAllByRole('menu')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryAllByRole('menu')).toHaveLength(0);
  });
});

describe('DropdownMenu — SubTrigger and SubContent forwardRef', () => {
  it('forwards refs on SubTrigger and SubContent', async () => {
    const user = userEvent.setup();
    const triggerRef = createRef<HTMLDivElement>();
    const contentRef = createRef<HTMLDivElement>();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger ref={triggerRef}>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent ref={contentRef}>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(triggerRef.current).toBeInstanceOf(HTMLDivElement);
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    expect(contentRef.current).toBeInstanceOf(HTMLDivElement);
  });
});

describe('DropdownMenu — Submenu keyboard', () => {
  function renderNested() {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
              <DropdownMenu.Item onSelect={() => {}}>JSON</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('ArrowRight on SubTrigger opens the sub and focuses first item', async () => {
    const { user } = renderNested();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}'); // opens root, focuses Edit
    await user.keyboard('{ArrowDown}'); // focuses SubTrigger (Export)
    expect(screen.getByRole('menuitem', { name: /Export/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toHaveFocus();
  });

  it('ArrowLeft inside sub closes the sub and focuses the SubTrigger', async () => {
    const { user } = renderNested();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}'); // opens sub, focuses CSV
    await user.keyboard('{ArrowLeft}');
    expect(screen.queryByRole('menuitem', { name: 'CSV' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /Export/ })).toHaveFocus();
  });

  it('Enter on SubTrigger opens the sub (like ArrowRight)', async () => {
    const { user } = renderNested();
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{ArrowDown}{ArrowDown}'); // focuses SubTrigger
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toHaveFocus();
  });
});

describe('DropdownMenu — Submenu hover', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    configure({
      asyncWrapper: async (cb) => {
        const result = await cb();
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
          vi.advanceTimersByTime(0);
        });
        return result;
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    configure({ asyncWrapper: async (cb) => cb() });
  });

  function renderNested() {
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    return { user };
  }

  it('hovering SubTrigger opens the sub after 100ms', async () => {
    const { user } = renderNested();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const subTrigger = screen.getByRole('menuitem', { name: /Export/ });
    await user.hover(subTrigger);
    expect(screen.queryByRole('menuitem', { name: 'CSV' })).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toBeInTheDocument();
  });

  it('hovering away from SubTrigger cancels pending open', async () => {
    const { user } = renderNested();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const subTrigger = screen.getByRole('menuitem', { name: /Export/ });
    await user.hover(subTrigger);
    act(() => vi.advanceTimersByTime(50)); // before 100ms threshold
    await user.unhover(subTrigger);
    act(() => vi.advanceTimersByTime(100)); // past original threshold
    expect(screen.queryByRole('menuitem', { name: 'CSV' })).toBeNull();
  });

  it('hovering away from open sub closes it after 200ms', async () => {
    const { user } = renderNested();
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const subTrigger = screen.getByRole('menuitem', { name: /Export/ });
    await user.hover(subTrigger);
    act(() => vi.advanceTimersByTime(100)); // sub opens
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toBeInTheDocument();
    await user.unhover(subTrigger);
    act(() => vi.advanceTimersByTime(100)); // before 200ms close threshold
    expect(screen.getByRole('menuitem', { name: 'CSV' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100)); // past 200ms total
    expect(screen.queryByRole('menuitem', { name: 'CSV' })).toBeNull();
  });
});

describe('DropdownMenu — cross-feature integration', () => {
  it('CheckboxItem inside a Sub toggles without closing the chain (closeOnSelect=false default)', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Filters</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.CheckboxItem checked={false} onCheckedChange={onCheckedChange}>
                Show archived
              </DropdownMenu.CheckboxItem>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Filters/ }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: /Show archived/ }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(screen.getAllByRole('menu')).toHaveLength(2);
  });

  it('RadioItem inside a Sub closes the entire chain by default', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Sort</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.RadioGroup value="name" onValueChange={onValueChange}>
                <DropdownMenu.RadioItem value="name">Name</DropdownMenu.RadioItem>
                <DropdownMenu.RadioItem value="date">Date</DropdownMenu.RadioItem>
              </DropdownMenu.RadioGroup>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Sort/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Date' }));
    expect(onValueChange).toHaveBeenCalledWith('date');
    expect(screen.queryAllByRole('menu')).toHaveLength(0);
  });

  it('Group with Label wrapping a RadioGroup has correct aria wiring', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Group>
            <DropdownMenu.Label>Sort by</DropdownMenu.Label>
            <DropdownMenu.RadioGroup value="name" onValueChange={() => {}}>
              <DropdownMenu.RadioItem value="name">Name</DropdownMenu.RadioItem>
              <DropdownMenu.RadioItem value="date">Date</DropdownMenu.RadioItem>
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    const group = screen.getByRole('group');
    const radiogroup = screen.getByRole('radiogroup');
    const label = screen.getByText('Sort by');
    expect(group).toHaveAttribute('aria-labelledby', label.id);
    expect(radiogroup).toBeInTheDocument();
  });

  it('Two-level nested submenus close all on Item selection', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub>
            <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger>Format</DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  <DropdownMenu.Item onSelect={onSelect}>JSON</DropdownMenu.Item>
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: /Format/ }));
    expect(screen.getAllByRole('menu')).toHaveLength(3);
    await user.click(screen.getByRole('menuitem', { name: 'JSON' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('menu')).toHaveLength(0);
  });
});

describe('DropdownMenu — overlay elevation', () => {
  it('elevates the menu content (data-in-overlay) when opened inside an overlay', async () => {
    const user = userEvent.setup();
    render(
      <div data-drawer-portal-root="">
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Item onSelect={() => {}}>Item</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      </div>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(document.querySelector('[data-dropdown-menu-content]')).toHaveAttribute(
      'data-in-overlay',
      '',
    );
  });

  it('does not elevate the menu content at page level', async () => {
    const user = userEvent.setup();
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Item</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(document.querySelector('[data-dropdown-menu-content]')).not.toHaveAttribute(
      'data-in-overlay',
    );
  });

  it('elevates BOTH root and submenu content when opened inside an overlay', async () => {
    const user = userEvent.setup();
    render(
      <div data-drawer-portal-root="">
        <DropdownMenu>
          <DropdownMenu.Trigger>
            <button type="button">Open</button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content>
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger>Export</DropdownMenu.SubTrigger>
              <DropdownMenu.SubContent>
                <DropdownMenu.Item onSelect={() => {}}>CSV</DropdownMenu.Item>
              </DropdownMenu.SubContent>
            </DropdownMenu.Sub>
          </DropdownMenu.Content>
        </DropdownMenu>
      </div>,
    );
    // Open root menu.
    await user.click(screen.getByRole('button', { name: 'Open' }));
    // Open submenu via click on SubTrigger.
    await user.click(screen.getByRole('menuitem', { name: /Export/ }));
    // Both panels must be in the DOM.
    const panels = document.querySelectorAll('[data-dropdown-menu-content]');
    expect(panels).toHaveLength(2);
    // Every panel must carry data-in-overlay="" — including the submenu whose
    // trigger lives inside the body-portaled root menu (not inside the overlay
    // element directly).
    for (const panel of panels) {
      expect(panel).toHaveAttribute('data-in-overlay', '');
    }
  });
});

describe('DropdownMenu — a submenu opened by hover takes the focus from another one', () => {
  const settle = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
  const hover = async (name: string) => {
    await userEvent.hover(screen.getByRole('menuitem', { name }));
    await settle(150);
  };
  const panelOf = (item: string) =>
    screen.getByRole('menuitem', { name: item }).closest('[role="menu"]');
  const sub = (name: string, item: string, inner?: ReactNode) => (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger>{name}</DropdownMenu.SubTrigger>
      <DropdownMenu.SubContent>
        <DropdownMenu.Item onSelect={() => {}}>{item}</DropdownMenu.Item>
        {inner}
      </DropdownMenu.SubContent>
    </DropdownMenu.Sub>
  );
  const open = async (children: ReactNode) => {
    render(
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button>Actions</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>{children}</DropdownMenu.Content>
      </DropdownMenu>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
  };

  it('a sibling submenu', async () => {
    await open(
      <>
        {sub('Group A', 'In A')}
        {sub('Group B', 'In B')}
      </>,
    );
    await hover('Group A');
    expect(panelOf('In A')).toHaveFocus();
    await hover('Group B');
    expect(panelOf('In B')).toHaveFocus();
  });

  it('a submenu inside a submenu', async () => {
    await open(sub('More', 'In More', sub('Deep', 'In Deep')));
    await hover('More');
    expect(panelOf('In More')).toHaveFocus();
    await hover('Deep');
    expect(panelOf('In Deep')).toHaveFocus();
  });

  it.each(['the menu', 'a submenu'])(
    'but not from a popover opened from an item of %s',
    async (where) => {
      const picked = vi.fn();
      const popover = (
        <Popover>
          <Popover.Trigger>
            <DropdownMenu.Item closeOnSelect={false} onSelect={() => {}}>
              Rename
            </DropdownMenu.Item>
          </Popover.Trigger>
          <Popover.Content aria-label="Rename">
            <input aria-label="Name" />
          </Popover.Content>
        </Popover>
      );
      const more = (
        <DropdownMenu.Sub>
          <DropdownMenu.SubTrigger>Move</DropdownMenu.SubTrigger>
          <DropdownMenu.SubContent>
            <DropdownMenu.Item onSelect={picked}>Delete</DropdownMenu.Item>
          </DropdownMenu.SubContent>
        </DropdownMenu.Sub>
      );
      const both = (
        <>
          {popover}
          {more}
        </>
      );
      await open(where === 'the menu' ? both : sub('More', 'In More', both));
      if (where === 'a submenu') await hover('More');
      await userEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      const name = screen.getByRole('textbox', { name: 'Name' });
      await userEvent.click(name);
      await hover('Move');
      expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
      expect(name).toHaveFocus();
      await userEvent.keyboard('de{Enter}');
      expect(name).toHaveValue('de');
      expect(picked).not.toHaveBeenCalled();
    },
  );
});

describe('DropdownMenu — Sub stale hover-intent timer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function ControlledSub() {
    const [subOpen, setSubOpen] = useState(false);
    return (
      <DropdownMenu open onOpenChange={() => {}}>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Sub open={subOpen} onOpenChange={setSubOpen}>
            <DropdownMenu.SubTrigger>Colors</DropdownMenu.SubTrigger>
            <DropdownMenu.SubContent>
              {/* Mirrors RichTextColorMenu's pick: a plain button that closes
                  the controlled sub. */}
              <button type="button" onClick={() => setSubOpen(false)}>
                Pick
              </button>
            </DropdownMenu.SubContent>
          </DropdownMenu.Sub>
        </DropdownMenu.Content>
      </DropdownMenu>
    );
  }

  it('a click-opened sub closed by a pick stays closed past the hover window', () => {
    render(<ControlledSub />);
    const trigger = screen.getByRole('menuitem', { name: 'Colors' });
    // Hover starts the 100ms hover-intent open timer…
    fireEvent.pointerEnter(trigger);
    // …the click opens immediately (and must supersede the pending timer)…
    fireEvent.click(trigger);
    // …the pick closes the sub within the hover window.
    fireEvent.click(screen.getByRole('button', { name: 'Pick' }));
    expect(screen.queryByRole('button', { name: 'Pick' })).toBeNull();
    // Cross the hover window: a stale open timer would re-open the sub here —
    // the exact sequence that intermittently broke CI (and reproduces in real
    // browsers as hover → click → pick within 100ms).
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByRole('button', { name: 'Pick' })).toBeNull();
  });
});

describe('DropdownMenu — a popover opened from a menu item (#528)', () => {
  // The popover portals its panel to document.body but stays a REACT child of
  // Content, so React routes its key events through Content's onKeyDown.
  // Before #528 that handler closed the menu on Tab (taking the popover with
  // it) and preventDefault-ed Enter (cancelling the Confirm button's
  // activation), leaving the action keyboard-unreachable.
  function MenuWithConfirm({ onConfirm }: { onConfirm: () => void }) {
    return (
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Rename</DropdownMenu.Item>
          <ConfirmationPopover title="Delete record?" variant="danger" onConfirm={onConfirm}>
            <DropdownMenu.Item onSelect={() => {}} closeOnSelect={false} tone="danger">
              Delete
            </DropdownMenu.Item>
          </ConfirmationPopover>
        </DropdownMenu.Content>
      </DropdownMenu>
    );
  }

  async function openConfirm() {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<MenuWithConfirm onConfirm={onConfirm} />);
    screen.getByRole('button', { name: 'Open' }).focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{End}');
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
    return { user, onConfirm, dialog };
  }

  it('Tab inside the popover moves to Confirm instead of closing menu and popover', async () => {
    const { user } = await openConfirm();
    await user.tab();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
  });

  it('Enter on the focused Confirm button confirms and closes the popover', async () => {
    const { user, onConfirm } = await openConfirm();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Escape inside the popover closes only the popover, leaving the menu open', async () => {
    const { user } = await openConfirm();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});

describe('DropdownMenu — tour hold (#684)', () => {
  function renderMenus() {
    const user = userEvent.setup();
    render(
      <>
        {['A', 'B'].map((name) => (
          <DropdownMenu key={name}>
            <DropdownMenu.Trigger>
              <button type="button">{`Open ${name}`}</button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content aria-label={`Menu ${name}`}>
              <DropdownMenu.Item onSelect={() => {}}>{`Item ${name}`}</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        ))}
        <button type="button">Elsewhere</button>
      </>,
    );
    return user;
  }

  it('stays open on pointerdown in the tour layer while the tour points into it', async () => {
    const user = renderMenus();
    await user.click(screen.getByRole('button', { name: 'Open A' }));
    const tourButton = addTourLayer();
    markTourTarget(screen.getByRole('menuitem', { name: 'Item A' }));
    fireEvent.pointerDown(tourButton);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    // The trigger itself as the target holds too.
    markTourTarget(screen.getByRole('button', { name: 'Open A' }));
    fireEvent.pointerDown(tourButton);
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('closes as before once the tour points elsewhere', async () => {
    const user = renderMenus();
    await user.click(screen.getByRole('button', { name: 'Open A' }));
    const tourButton = addTourLayer();
    markTourTarget(screen.getByRole('button', { name: 'Elsewhere' }));
    fireEvent.pointerDown(tourButton);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('does not hold a surface the tour does not point into', async () => {
    const user = renderMenus();
    await user.click(screen.getByRole('button', { name: 'Open B' }));
    const tourButton = addTourLayer();
    markTourTarget(screen.getByRole('button', { name: 'Open A' }));
    fireEvent.pointerDown(tourButton);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('DropdownMenu — anchorPoint', () => {
  afterEach(() => vi.restoreAllMocks());
  it('opens at a viewport point instead of under the trigger', async () => {
    // jsdom has no layout: give Floating UI a viewport so shift/flip leave the point alone.
    const html = document.documentElement;
    vi.spyOn(html, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(html, 'clientHeight', 'get').mockReturnValue(800);
    render(
      <DropdownMenu open onOpenChange={() => {}} anchorPoint={{ x: 120, y: 240 }}>
        <DropdownMenu.Trigger>
          <button type="button">Open</button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>,
    );
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('244px'));
    expect(screen.getByRole('menu').style.left).toBe('120px');
  });

  it('follows the trigger when its scroll container scrolls, and re-anchors to the Trigger on null', async () => {
    const html = document.documentElement;
    vi.spyOn(html, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(html, 'clientHeight', 'get').mockReturnValue(800);
    let top = 100; // the trigger's viewport top; "scrolling" moves it
    const rect = () => new DOMRect(500, top, 40, 20);
    function Menu({
      point,
      open = true,
    }: {
      point: { x: number; y: number } | null;
      open?: boolean;
    }) {
      return (
        <DropdownMenu open={open} onOpenChange={() => {}} anchorPoint={point}>
          <DropdownMenu.Trigger>
            <button
              type="button"
              ref={(el) => {
                if (el) el.getBoundingClientRect = rect;
              }}
            >
              Open
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start" sideOffset={0}>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      );
    }
    // Opened after the trigger mounted, as a right-click on it would.
    const { rerender } = render(<Menu point={null} open={false} />);
    rerender(<Menu point={{ x: 120, y: 240 }} />);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('240px'));
    top = 50; // scrolled up by 50px
    fireEvent.scroll(window);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('190px'));
    expect(screen.getByRole('menu').style.left).toBe('120px');
    rerender(<Menu point={null} />);
    // Under the trigger again: its bottom edge (50 + 20) and its left edge.
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('70px'));
    expect(screen.getByRole('menu').style.left).toBe('500px');
  });

  it('retakes the offset on every open, and falls back to the point when the Trigger is hidden', async () => {
    const html = document.documentElement;
    vi.spyOn(html, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(html, 'clientHeight', 'get').mockReturnValue(800);
    let rect = new DOMRect(500, 100, 40, 20);
    function Menu({ open }: { open: boolean }) {
      return (
        <DropdownMenu open={open} onOpenChange={() => {}} anchorPoint={{ x: 120, y: 240 }}>
          <DropdownMenu.Trigger>
            <button
              type="button"
              ref={(el) => {
                if (el) el.getBoundingClientRect = () => rect;
              }}
            >
              Open
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start" sideOffset={0}>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      );
    }
    const { rerender } = render(<Menu open={false} />);
    rerender(<Menu open />);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('240px'));
    rerender(<Menu open={false} />);
    rect = new DOMRect(500, 50, 40, 20); // scrolled while closed
    rerender(<Menu open />); // right-click at the same pixel
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('240px'));
    rect = new DOMRect(500, 30, 40, 20); // scrolls 20px more while open: the menu follows
    fireEvent.scroll(window);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('220px'));
    rect = new DOMRect(0, 0, 0, 0); // Trigger display:none
    fireEvent.scroll(window);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('240px'));
    expect(screen.getByRole('menu').style.left).toBe('120px');
  });

  it('keeps the fixed point when the Trigger was 0×0 at open, even if it shows up later', async () => {
    const html = document.documentElement;
    vi.spyOn(html, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(html, 'clientHeight', 'get').mockReturnValue(800);
    let rect = new DOMRect(0, 0, 0, 0); // display:none at open
    function Menu({ open }: { open: boolean }) {
      return (
        <DropdownMenu open={open} onOpenChange={() => {}} anchorPoint={{ x: 120, y: 240 }}>
          <DropdownMenu.Trigger>
            <button
              type="button"
              ref={(el) => {
                if (el) el.getBoundingClientRect = () => rect;
              }}
            >
              Open
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start" sideOffset={0}>
            <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      );
    }
    const { rerender } = render(<Menu open={false} />);
    rerender(<Menu open />);
    await waitFor(() => expect(screen.getByRole('menu').style.top).toBe('240px'));
    rect = new DOMRect(500, 100, 40, 20); // the Trigger becomes visible while open
    // autoUpdate's scroll listener recomputes; computePosition settles in microtasks, so a macrotask
    // later the new position (if any) is in the DOM. Plain expects: waitFor would pass on its first try.
    await act(async () => {
      fireEvent.scroll(window);
      await new Promise((r) => setTimeout(r, 0));
    });
    // No jump to trigger + (ax, ay) = (620, 340).
    expect(screen.getByRole('menu').style.top).toBe('240px');
    expect(screen.getByRole('menu').style.left).toBe('120px');
  });

  it("does not leak a host's internal overrides into a DropdownMenu nested inside it", async () => {
    const elsewhere = createRef<HTMLButtonElement>();
    render(
      <>
        <button type="button" ref={elsewhere}>
          Elsewhere
        </button>
        <DropdownMenuInternalContext.Provider value={{ returnFocusRef: elsewhere }}>
          <DropdownMenu>
            <DropdownMenu.Trigger>
              <button type="button">Outer</button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
            </DropdownMenu.Content>
            <DropdownMenu>
              <DropdownMenu.Trigger>
                <button type="button">Inner</button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item onSelect={() => {}}>Copy</DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          </DropdownMenu>
        </DropdownMenuInternalContext.Provider>
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Inner' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Inner' })).toHaveFocus();
  });

  it('a context menu at the pointer returns focus to the Trigger on Escape', async () => {
    function ContextMenu() {
      const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
      return (
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            setPoint({ x: e.clientX, y: e.clientY });
          }}
        >
          Row
          <DropdownMenu
            open={point !== null}
            onOpenChange={(o) => !o && setPoint(null)}
            anchorPoint={point}
          >
            <DropdownMenu.Trigger>
              <button type="button">Actions</button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="start">
              <DropdownMenu.Item onSelect={() => {}}>Edit</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        </div>
      );
    }
    render(<ContextMenu />);
    fireEvent.contextMenu(screen.getByText('Row'), { clientX: 30, clientY: 40 });
    await waitFor(() => expect(screen.getByRole('menu')).toHaveFocus());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('button', { name: 'Actions' })).toHaveFocus();
  });
});
