import {
  forwardRef,
  useId,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { FOCUSABLE_SELECTOR } from '../_internal/overlay/useFocusTrap';
import { mergeRefs } from '../_internal/refs';
import { useSize } from '../_internal/useSize';
import { useTranslation } from '../../i18n/useTranslation';
import {
  DEFAULT_SIZES,
  LIMITS,
  areaOf,
  fitSizes,
  normalizeOpen,
  type ToolWindowArea,
  type ToolWindowSizes,
  type ToolWindowsOpen,
} from './layout';
import { ToolStrip } from './ToolStrip';
import { ToolPanel } from './ToolPanel';
import { Splitter } from './Splitter';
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
  /**
   * Panel sizes in px (`bottomSplit` 0..1). Each key independently controlled.
   * Rendered clamped to the frame (side min 160px, bottom min 120px, main keeps
   * 240px × 160px, split 0.2–0.8; when both sides don't fit, `start` wins); the
   * clamped value is not reported back until the next committed resize, whose
   * `onSizeChange` record holds every key's rendered value. A non-finite value falls back to the
   * default. While the user drags, the panel follows the pointer even for a
   * controlled key; after release your value applies again, so update it from
   * `onSizeChange`.
   */
  sizes?: Partial<ToolWindowSizes>;
  /** Initial sizes for uncontrolled keys. Default: 280 / 280 / 240 / 0.5. */
  defaultSizes?: Partial<ToolWindowSizes>;
  /**
   * Fires on each committed resize (keyboard step, pointer release) with the
   * full record: the rendered (clamped) value of every key, not only the one
   * resized. Not during a drag, and not when incoming `sizes` are clamped.
   */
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

const SIZE_KEYS = Object.keys(DEFAULT_SIZES) as (keyof ToolWindowSizes)[];

/** Passed keys only; a non-finite or non-number value falls back to its default. */
function sanitizeSizes(sizes: Partial<ToolWindowSizes> | undefined): Partial<ToolWindowSizes> {
  const result: Partial<ToolWindowSizes> = {};
  for (const key of SIZE_KEYS) {
    const v: unknown = sizes?.[key];
    if (v !== undefined)
      result[key] = typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_SIZES[key];
  }
  return result;
}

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
    sizes,
    defaultSizes,
    onSizeChange,
    // Narrow mode (collapseBelow) lands in a follow-up task; stripped so it never reaches the DOM.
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
  const t = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const [setFrameEl, frameSize, frameEl] = useSize<HTMLDivElement>();
  // Stable: a new callback ref each render would reset useSize's element state.
  const frameRef = useMemo(
    () => mergeRefs<HTMLDivElement>(ref, rootRef, setFrameEl),
    [ref, setFrameEl],
  );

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

  // ---- Sizes ----
  // Per-key control like `open`; `drag` shows the live value during a pointer drag,
  // even for a controlled key, until release.
  const [internalSizes, setInternalSizes] = useState(() => sanitizeSizes(defaultSizes));
  const [drag, setDrag] = useState<Partial<ToolWindowSizes> | null>(null);
  const raw: ToolWindowSizes = {
    ...DEFAULT_SIZES,
    ...internalSizes,
    ...sanitizeSizes(sizes),
    ...drag,
  };

  // Chrome = the frame's non-panel, non-main space: the strips and the open
  // splitters (direct children of the root; the split splitter sits inside the
  // bottom area). Re-measured when the frame resizes or a splitter comes or goes.
  const hasStrip = (side: 'start' | 'end') => tools.some((tool) => tool.side === side);
  const hasStartStrip = hasStrip('start');
  const hasEndStrip = hasStrip('end');
  const startOpen = current.start !== null;
  const endOpen = current.end !== null;
  const bottomOpen = current.bottomStart !== null || current.bottomEnd !== null;
  const [chrome, setChrome] = useState({ stripsW: 0, splittersW: 0, splittersH: 0 });
  useLayoutEffect(() => {
    if (!frameEl) return;
    const next = { stripsW: 0, splittersW: 0, splittersH: 0 };
    frameEl
      .querySelectorAll<HTMLElement>(':scope > [role="toolbar"], :scope > [role="separator"]')
      .forEach((el) => {
        const { width, height } = el.getBoundingClientRect();
        if (el.getAttribute('role') === 'toolbar') next.stripsW += width;
        else if (el.getAttribute('aria-orientation') === 'vertical') next.splittersW += width;
        else next.splittersH += height;
      });
    setChrome((prev) =>
      prev.stripsW === next.stripsW &&
      prev.splittersW === next.splittersW &&
      prev.splittersH === next.splittersH
        ? prev
        : next,
    );
  }, [
    frameEl,
    frameSize.width,
    frameSize.height,
    hasStartStrip,
    hasEndStrip,
    startOpen,
    endOpen,
    bottomOpen,
  ]);

  const frame = {
    ...frameSize,
    chromeW: chrome.stripsW + chrome.splittersW,
    chromeH: chrome.splittersH,
  };
  const fit = fitSizes(frame, current, raw);
  const shown = fit.sizes;

  const resize = (key: keyof ToolWindowSizes) => ({
    onChange: (value: number) => setDrag({ [key]: value }),
    onCommit: (value: number) => {
      setDrag(null);
      setInternalSizes((prev) => ({ ...prev, [key]: value }));
      const next = fitSizes(frame, current, { ...raw, [key]: value }).sizes;
      // A fraction from a percent / pixel drag: trim float noise from the report.
      next.bottomSplit = Math.round(next.bottomSplit * 1e4) / 1e4;
      onSizeChange?.(next);
    },
    onEnd: () => setDrag(null),
  });

  const toolOf = (area: ToolWindowArea) => tools.find((tool) => tool.id === current[area]);
  const sideSplitter = (area: 'start' | 'end') => {
    const tool = toolOf(area);
    if (!tool) return null;
    return (
      <Splitter
        className={area === 'start' ? styles.splitStart : styles.splitEnd}
        orientation="vertical"
        value={shown[area]}
        min={fit.ranges[area].min}
        max={fit.ranges[area].max}
        step={16}
        bigStep={64}
        direction={area === 'start' ? 1 : -1}
        pxPerUnit={1}
        label={`${t('toolWindows.resize')} ${tool.label}`}
        controls={ids(tool.id).panel}
        {...resize(area)}
      />
    );
  };

  const bottomTools = [toolOf('bottomStart'), toolOf('bottomEnd')].filter(
    (tool): tool is ToolWindow => tool !== undefined,
  );
  const bottomControls = bottomTools.map((tool) => ids(tool.id).panel).join(' ');
  const bottomSplitter =
    bottomTools.length > 0 ? (
      <Splitter
        className={styles.splitBottom}
        orientation="horizontal"
        value={shown.bottom}
        min={fit.ranges.bottom.min}
        max={fit.ranges.bottom.max}
        step={16}
        bigStep={64}
        direction={-1}
        pxPerUnit={1}
        label={`${t('toolWindows.resize')} ${bottomTools.map((tool) => tool.label).join(', ')}`}
        controls={bottomControls}
        {...resize('bottom')}
      />
    ) : null;

  // The split works in percent (aria-valuenow is rounded); state stays a fraction.
  const split = resize('bottomSplit');
  const splitSplitter =
    bottomTools.length === 2 ? (
      <Splitter
        orientation="vertical"
        value={shown.bottomSplit * 100}
        min={LIMITS.splitMin * 100}
        max={LIMITS.splitMax * 100}
        step={5}
        bigStep={20}
        direction={1}
        pxPerUnit={Math.max(1, frameSize.width - chrome.stripsW) / 100}
        label={t('toolWindows.resizeSplit')}
        valueText={`${Math.round(shown.bottomSplit * 100)}%`}
        controls={bottomControls}
        onChange={(v) => split.onChange(v / 100)}
        onCommit={(v) => split.onCommit(v / 100)}
        onEnd={split.onEnd}
      />
    ) : null;

  const vars = {
    '--tool-windows-start': `${shown.start}px`,
    '--tool-windows-end': `${shown.end}px`,
    '--tool-windows-bottom': `${shown.bottom}px`,
    '--tool-windows-bottom-split': shown.bottomSplit,
  } as CSSProperties;

  // bottomStart first: the bottom area's grid places them in DOM order.
  const bottomStartPanels = panelsOf('bottomStart');
  const bottomEndPanels = panelsOf('bottomEnd');

  // Every slot below keeps its position in every state, so `main` is never re-parented.
  return (
    // {...rest} first so the frame's className composition wins; size variables are
    // spread after `style` so they always win (splitters report them as aria-valuenow).
    <div
      {...rest}
      ref={frameRef}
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
      {sideSplitter('start')}
      <div className={styles.main}>{children}</div>
      {sideSplitter('end')}
      {panelsOf('end')}
      {bottomSplitter}
      {bottomStartPanels.length + bottomEndPanels.length > 0 ? (
        <div
          className={clsx(
            styles.bottom,
            current.bottomStart !== null && current.bottomEnd !== null && styles.bottomSplit,
          )}
          hidden={current.bottomStart === null && current.bottomEnd === null}
        >
          {bottomStartPanels}
          {splitSplitter}
          {bottomEndPanels}
        </div>
      ) : null}
      {strip('end')}
    </div>
  );
});
