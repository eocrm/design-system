import {
  forwardRef,
  useId,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { FOCUSABLE_SELECTOR } from '../_internal/overlay/useFocusTrap';
import { mergeRefs } from '../_internal/refs';
import {
  DEFAULT_SIZES,
  areaOf,
  normalizeOpen,
  type ToolWindowArea,
  type ToolWindowSizes,
  type ToolWindowsOpen,
} from './layout';
import { ToolStrip } from './ToolStrip';
import { ToolPanel } from './ToolPanel';
import styles from './ToolWindows.module.scss';

export type { ToolWindowArea, ToolWindowSizes, ToolWindowsOpen } from './layout';

/** One tool: a strip button plus the panel it opens. */
export interface ToolWindow {
  /** Unique id; the value stored in `open`. */
  id: string;
  /** Button label (written along the strip) and panel title. Caller-translated. */
  label: string;
  /** Decorative icon shown above the label; hidden from assistive tech (the label names the button). */
  icon: ReactNode;
  /** Strip edge the button sits on (logical: `start` is the left in LTR, the right in RTL). */
  side: 'start' | 'end';
  /**
   * Strip group. `top` (default) opens a side panel beside main; `bottom` opens
   * in the bottom area under main (`bottomStart` / `bottomEnd`).
   */
  group?: 'top' | 'bottom';
  /** Panel body. Mounted on first open and kept mounted (hidden) after closing, so its state survives. */
  content: ReactNode;
  /** Extra controls in the panel header, before the Hide button. */
  actions?: ReactNode;
}

export interface ToolWindowsProps extends HTMLAttributes<HTMLDivElement> {
  /** The tools, in strip order per side and group. */
  tools: ToolWindow[];
  /**
   * Open tool per area. Each key is controlled independently: a key you pass
   * (including `null`) is controlled, a key you leave out is uncontrolled. An id
   * that is unknown or belongs to another area counts as `null`.
   */
  open?: Partial<ToolWindowsOpen>;
  /** Initially open tools for uncontrolled keys. Default: all closed. */
  defaultOpen?: Partial<ToolWindowsOpen>;
  /** Fires on every user toggle (strip button, Hide) with the full normalized open record. */
  onOpenChange?: (open: ToolWindowsOpen) => void;
  /** Panel sizes in px (`bottomSplit` 0..1). Each key independently controlled. */
  sizes?: Partial<ToolWindowSizes>;
  /** Initial sizes for uncontrolled keys. Default: 280 / 280 / 240 / 0.5. */
  defaultSizes?: Partial<ToolWindowSizes>;
  /** Fires with the full sizes record on each committed resize (keyboard step, pointer release). */
  onSizeChange?: (sizes: ToolWindowSizes) => void;
  /**
   * Frame width (container, not viewport) below which the open panel becomes a
   * non-modal sheet over main. `sm` / `md` / `lg` on the same scale as `Split`.
   * Default: never collapses.
   */
  collapseBelow?: 'sm' | 'md' | 'lg';
  /** The main area. Never remounted when tools open or close. */
  children: ReactNode;
}

const encode = (id: string) => encodeURIComponent(id);

/**
 * JetBrains-style tool window frame: tool strips on both edges, side and bottom panels around a main area.
 * @see docs/components/ToolWindows.md
 */
export const ToolWindows = forwardRef<HTMLDivElement, ToolWindowsProps>(function ToolWindows(
  {
    tools,
    open,
    defaultOpen,
    onOpenChange,
    // Resizing (sizes / onSizeChange) and narrow mode (collapseBelow) land in
    // follow-up tasks; stripped here so they never reach the DOM.
    sizes: _sizes,
    defaultSizes: _defaultSizes,
    onSizeChange: _onSizeChange,
    collapseBelow: _collapseBelow,
    className,
    style,
    children,
    ...rest
  },
  ref,
) {
  const baseId = useId();
  const ids = (id: string) => ({
    button: `${baseId}tool-${encode(id)}`,
    panel: `${baseId}panel-${encode(id)}`,
    title: `${baseId}title-${encode(id)}`,
  });
  const rootRef = useRef<HTMLDivElement>(null);

  // Per-key control: keys passed in `open` override internal state.
  const [internalOpen, setInternalOpen] = useState<Partial<ToolWindowsOpen>>(defaultOpen ?? {});
  const passed = Object.fromEntries(
    Object.entries(open ?? {}).filter(([, v]) => v !== undefined),
  ) as Partial<ToolWindowsOpen>;
  const current = normalizeOpen({ ...internalOpen, ...passed }, tools);
  const openIds = Object.values(current).filter((id): id is string => id !== null);

  // Panels mount on first open and stay mounted while their tool exists.
  const [mounted, setMounted] = useState<ReadonlySet<string>>(() => new Set(openIds));
  const nextMounted = new Set(
    [...mounted, ...openIds].filter((id) => tools.some((t) => t.id === id)),
  );
  if (nextMounted.size !== mounted.size || [...nextMounted].some((id) => !mounted.has(id))) {
    setMounted(nextMounted); // render-phase update: React re-renders before committing
  }

  const setArea = (area: ToolWindowArea, id: string | null) => {
    const next = normalizeOpen({ ...current, [area]: id }, tools);
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  // Only the component's own interactions move focus; prop-driven changes never do.
  // Kept until that tool is open (a controlled parent may commit `open` a render
  // later, e.g. from an effect), until another toggle / Hide replaces it, or until
  // the current task ends — so a stale request never lets a later prop-driven
  // open take focus.
  const pendingFocus = useRef<{ id: string } | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pendingTimer.current), []);
  // Side of a removed panel that held focus (set from ToolPanel's unmount).
  const lostFocus = useRef<'start' | 'end' | null>(null);

  useLayoutEffect(() => {
    const id = pendingFocus.current?.id;
    if (id !== undefined && openIds.includes(id)) {
      pendingFocus.current = null;
      const section = document.getElementById(ids(id).panel);
      const body = section?.querySelector(`.${styles.body}`);
      const first = body
        ? Array.from(body.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).find(
            (el) => el.getAttribute('tabindex') !== '-1',
          )
        : undefined;
      (first ?? section)?.focus();
    }
    const side = lostFocus.current;
    lostFocus.current = null;
    if (side !== null && rootRef.current) {
      const stops = rootRef.current.querySelectorAll<HTMLElement>(
        '[role="toolbar"] button[tabindex="0"]',
      );
      const sameSide = Array.from(stops).find((b) => b.closest(`[data-side="${side}"]`));
      (sameSide ?? stops[0])?.focus();
    }
  });

  const toggle = (tool: ToolWindow) => {
    const area = areaOf(tool);
    if (current[area] === tool.id) {
      pendingFocus.current = null;
      setArea(area, null);
    } else {
      const request = { id: tool.id };
      pendingFocus.current = request;
      clearTimeout(pendingTimer.current);
      pendingTimer.current = setTimeout(() => {
        if (pendingFocus.current === request) pendingFocus.current = null;
      }, 0);
      setArea(area, tool.id);
    }
  };

  const focusButton = (tool: ToolWindow) => document.getElementById(ids(tool.id).button)?.focus();

  const panelsOf = (area: ToolWindowArea) =>
    tools
      .filter((t) => areaOf(t) === area && nextMounted.has(t.id))
      .map((tool) => (
        <ToolPanel
          key={tool.id}
          tool={tool}
          open={current[areaOf(tool)] === tool.id}
          ids={ids(tool.id)}
          onHide={() => {
            pendingFocus.current = null;
            focusButton(tool);
            setArea(areaOf(tool), null);
          }}
          onEscape={() => focusButton(tool)}
          onUnmountWithFocus={() => {
            lostFocus.current = tool.side;
          }}
        />
      ));

  const strip = (side: 'start' | 'end') => {
    const sideTools = tools.filter((t) => t.side === side);
    if (sideTools.length === 0) return null;
    return (
      <ToolStrip
        side={side}
        tools={sideTools}
        isOpen={(t) => current[areaOf(t)] === t.id}
        controls={(t) => (nextMounted.has(t.id) ? ids(t.id).panel : undefined)}
        buttonId={(t) => ids(t.id).button}
        onToggle={toggle}
      />
    );
  };

  const vars = {
    '--tool-windows-start': `${DEFAULT_SIZES.start}px`,
    '--tool-windows-end': `${DEFAULT_SIZES.end}px`,
    '--tool-windows-bottom': `${DEFAULT_SIZES.bottom}px`,
    '--tool-windows-bottom-split': DEFAULT_SIZES.bottomSplit,
  } as CSSProperties;

  // bottomStart first: the bottom area's grid places them in DOM order.
  const bottomPanels = [...panelsOf('bottomStart'), ...panelsOf('bottomEnd')];

  // Every slot below keeps its position in every state, so `main` is never re-parented.
  return (
    // {...rest} first so the frame's className composition wins; size variables are
    // spread after `style` so they always win (splitters report them as aria-valuenow).
    <div
      {...rest}
      ref={mergeRefs(ref, rootRef)}
      className={clsx(
        styles.root,
        current.start !== null && styles.startOpen,
        current.end !== null && styles.endOpen,
        (current.bottomStart !== null || current.bottomEnd !== null) && styles.bottomOpen,
        className,
      )}
      style={{ ...style, ...vars }}
    >
      {strip('start')}
      {panelsOf('start')}
      <div className={styles.main}>{children}</div>
      {panelsOf('end')}
      {bottomPanels.length > 0 ? (
        <div
          className={clsx(
            styles.bottom,
            current.bottomStart !== null && current.bottomEnd !== null && styles.bottomSplit,
          )}
          hidden={current.bottomStart === null && current.bottomEnd === null}
        >
          {bottomPanels}
        </div>
      ) : null}
      {strip('end')}
    </div>
  );
});
