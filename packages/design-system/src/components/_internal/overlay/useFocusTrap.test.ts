// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { useRef, type RefObject } from 'react';
import { useFocusTrap } from './useFocusTrap';

function makeContainer(html: string): HTMLDivElement {
  const div = document.createElement('div');
  div.innerHTML = html;
  document.body.appendChild(div);
  return div;
}

function trapHook(container: HTMLElement | null, options?: { active?: boolean }) {
  return renderHook(() => {
    const ref = useRef<HTMLElement | null>(container);
    useFocusTrap(ref as RefObject<HTMLElement | null>, options?.active ?? true);
    return ref;
  });
}

function trapWithExtra(container: HTMLElement, extra: HTMLElement | null) {
  return renderHook(() => {
    const ref = useRef<HTMLElement | null>(container);
    useFocusTrap(ref as RefObject<HTMLElement | null>, true, extra);
  });
}

describe('useFocusTrap', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('Tab from the last focusable wraps to the first', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <button id="b">B</button>
      <button id="c">C</button>
    `);
    trapHook(container);
    const c = container.querySelector<HTMLButtonElement>('#c')!;
    c.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    c.dispatchEvent(event);
    expect(document.activeElement?.id).toBe('a');
    expect(event.defaultPrevented).toBe(true);
  });

  it('Shift+Tab from the first focusable wraps to the last', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <button id="b">B</button>
      <button id="c">C</button>
    `);
    trapHook(container);
    const a = container.querySelector<HTMLButtonElement>('#a')!;
    a.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    a.dispatchEvent(event);
    expect(document.activeElement?.id).toBe('c');
    expect(event.defaultPrevented).toBe(true);
  });

  it('Tab in the middle of the focusables is left to the browser', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <button id="b">B</button>
      <button id="c">C</button>
    `);
    trapHook(container);
    const b = container.querySelector<HTMLButtonElement>('#b')!;
    b.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    b.dispatchEvent(event);
    // Hook does not intercept the middle of the cycle.
    expect(event.defaultPrevented).toBe(false);
  });

  it('redirects focus back to the container when focus escapes', () => {
    const container = makeContainer(`<button id="a">A</button>`);
    container.tabIndex = -1;
    const outside = document.createElement('button');
    outside.id = 'outside';
    document.body.appendChild(outside);
    trapHook(container);

    outside.focus();
    // focusin is async via the listener; trigger a dispatch.
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.activeElement).toBe(container);
  });

  it('does nothing when container ref is null', () => {
    expect(() => trapHook(null)).not.toThrow();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.activeElement).toBe(outside);
  });

  it('does nothing when active is false', () => {
    const container = makeContainer(`<button id="a">A</button>`);
    container.tabIndex = -1;
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    trapHook(container, { active: false });
    outside.focus();
    outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.activeElement).toBe(outside);
  });

  it('does NOT recapture focus when target is inside a popover portal', () => {
    const container = makeContainer(`<button id="a">A</button>`);
    container.tabIndex = -1;
    // Simulate Popover content portaled to body.
    const popover = document.createElement('div');
    popover.setAttribute('data-popover-content', '');
    const popoverInput = document.createElement('input');
    popover.appendChild(popoverInput);
    document.body.appendChild(popover);
    trapHook(container);

    popoverInput.focus();
    popoverInput.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.activeElement).toBe(popoverInput);
  });

  it('does NOT recapture focus when target is inside a dropdown menu portal', () => {
    const container = makeContainer(`<button id="a">A</button>`);
    container.tabIndex = -1;
    const menu = document.createElement('div');
    menu.setAttribute('data-dropdown-menu-content', '');
    menu.setAttribute('role', 'menu');
    const item = document.createElement('button');
    menu.appendChild(item);
    document.body.appendChild(menu);
    trapHook(container);

    item.focus();
    item.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(document.activeElement).toBe(item);
  });

  it('zero focusables: focus stays on container, Tab is preventDefault-ed without movement', () => {
    const container = makeContainer(`<p>read-only</p>`);
    container.tabIndex = -1;
    trapHook(container);
    container.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    container.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(container);
  });

  const tab = (el: HTMLElement, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    el.dispatchEvent(event);
    return event;
  };

  it('a contenteditable host without a tabindex is a stop: Tab from it, as the last, wraps', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <div id="ed" contenteditable="true"></div>
    `);
    trapHook(container);
    const ed = container.querySelector<HTMLElement>('#ed')!;
    ed.focus();
    expect(tab(ed).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('an explicit tabindex="-1" is never the wrap point: Tab from the real last stop wraps', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <button id="b">B</button>
      <button id="c" tabindex="-1">C</button>
    `);
    trapHook(container);
    const b = container.querySelector<HTMLButtonElement>('#b')!;
    b.focus();
    expect(tab(b).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe('a');
  });

  it('skips a Tab a child already handled (defaultPrevented): no wrap', () => {
    const container = makeContainer(`
      <button id="a">A</button>
      <button id="c">C</button>
    `);
    trapHook(container);
    const c = container.querySelector<HTMLButtonElement>('#c')!;
    c.addEventListener('keydown', (e) => e.preventDefault());
    c.focus();
    tab(c);
    expect(document.activeElement).toBe(c);
  });

  it('ignores Tab whose target is outside the container', () => {
    const container = makeContainer(`<button id="a">A</button>`);
    const outside = makeContainer(`<button id="o">O</button>`);
    trapHook(container);
    const o = outside.querySelector<HTMLButtonElement>('#o')!;
    o.focus();
    expect(tab(o).defaultPrevented).toBe(false);
  });

  it("works in the container's own document (an iframe): wrap and focus redirect", () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const doc = frame.contentDocument!;
    const container = doc.body.appendChild(doc.createElement('div'));
    container.tabIndex = -1;
    container.innerHTML = '<button id="a">A</button><button id="c">C</button>';
    const outside = doc.body.appendChild(doc.createElement('button'));
    trapHook(container);
    const c = container.querySelector<HTMLButtonElement>('#c')!;
    c.focus();
    const event = new (frame.contentWindow as unknown as typeof globalThis).KeyboardEvent(
      'keydown',
      {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
      },
    );
    c.dispatchEvent(event);
    expect(doc.activeElement?.id).toBe('a');
    outside.focus();
    expect(doc.activeElement).toBe(container);
  });

  describe('extra element', () => {
    function setup() {
      const container = makeContainer(`<button id="a">A</button><button id="b">B</button>`);
      const outside = makeContainer(`<button id="t">Target</button><button id="o">Other</button>`);
      const target = outside.querySelector<HTMLButtonElement>('#t')!;
      trapWithExtra(container, target);
      return { container, target, other: outside.querySelector<HTMLButtonElement>('#o')! };
    }
    const tab = (el: Element, shiftKey = false) => {
      const e = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(e);
      return e;
    };

    it('Tab from the last container focusable moves to the extra element', () => {
      const { container, target } = setup();
      const b = container.querySelector<HTMLButtonElement>('#b')!;
      b.focus();
      expect(tab(b).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(target);
    });

    it('Tab from the extra element wraps to the first container focusable', () => {
      const { target } = setup();
      target.focus();
      tab(target);
      expect(document.activeElement?.id).toBe('a');
    });

    it('Shift+Tab from the first container focusable moves to the extra element', () => {
      const { container, target } = setup();
      const a = container.querySelector<HTMLButtonElement>('#a')!;
      a.focus();
      tab(a, true);
      expect(document.activeElement).toBe(target);
    });

    it('focus landing on the extra element is not redirected; other outside focus is', () => {
      const { container, target, other } = setup();
      container.tabIndex = -1;
      target.focus();
      expect(document.activeElement).toBe(target);
      other.focus();
      expect(document.activeElement).toBe(container);
    });
  });
});
