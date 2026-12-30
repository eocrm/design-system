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
import { COLLAPSE_BREAKPOINT_PX, contentWidth } from '../_internal/collapse';
import { isTourHeld, overlayStack } from '../_internal/overlay';
import { FOCUSABLE_SELECTOR } from '../_internal/overlay/useFocusTrap';
import { mergeRefs } from '../_internal/refs';
import { useSize } from '../_internal/useSize';
import { useTranslation } from '../../i18n/useTranslation';
import {
  DEFAULT_SIZES,
  LIMITS,
  areaOf,
  fitSizes,
  motionMs,
  narrowVisible,
  normalizeOpen,
  stepMotion,
  type Motion,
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
  /**
   * A number shown on the strip button, such as open warnings, and read out after
   * its label ("Checks 3"). Above 99 it shows `99+`; `0` shows too, so leave it
   * out for no count. The panel, its Hide button and its splitter keep the plain `label`.
   */
  count?: number;
  /**
   * DOM id for the panel's title. Set it to move focus there when your app opens
   * the panel itself: the title then takes `.focus()` without being a Tab stop.
   */
  titleId?: string;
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
  /**
   * Fires on every user change with the full normalized open record: strip
   * buttons and Hide, and in narrow mode also Escape and a pointer-down outside
   * the sheet. Never for `open` / `tools` prop changes or crossing the breakpoint.
   */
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
   * Frame width (container, not viewport) at or below which the frame turns
   * narrow: `sm` 480px / `md` 640px / `lg` 768px, the same scale as `Split`.
   * Narrow shows only the most recently opened open tool, as a non-modal sheet
   * over main from its edge (stored size, capped to a share of the frame); main
   * stays interactive (Tab can reach main's controls under the sheet), and there
   * are no splitters. Escape, Hide, its strip button
   * or a pointer-down outside the sheet closes it. Opening a tool while narrow
   * closes every other area (one `onOpenChange`); crossing the breakpoint never
   * changes `open`, and widening shows the full layout again. The root carries
   * `data-collapsed="true" | "false"` when set. Default: never collapses.
   */
  collapseBelow?: 'sm' | 'md' | 'lg';
  /**
   * Grab area on EACH side of a splitter's 1px line. The area overlays the
   * neighbouring panels and takes no layout space.
   * - `sm` — 4px (`--space-1`): the default look; the line stays precise.
   * - `md` — 8px (`--space-2`): easier to grab with a mouse.
   * - `lg` — 12px (`--space-3`): for touch-heavy or accessibility-first screens.
   *
   * Sets `--tool-windows-splitter-hit` on the root, so it wins over a token
   * override on an ancestor. Leave it unset to keep a theme or consumer
   * override of `--tool-windows-splitter-hit`; with neither, the grab area is
   * `sm`.
   * @default 'sm'
   */
  splitterHitArea?: 'sm' | 'md' | 'lg';
  /**
   * Makes every panel title a heading of this level, so panels can be found by
   * heading with a screen reader. Pick the level below the heading of the page
   * or section around the frame. Default: plain text.
   */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** The main area. Never remounted when tools open or close. */
  children: ReactNode;
}

const encode = (id: string) => encodeURIComponent(id);

/** Fallback past the transition's own end, so transitionend normally wins. */
const FALLBACK_SLACK_MS = 50;

/** Open/close duration (+ delay) in ms from the root's --tool-windows-motion; 0 under reduced motion. */
function motionDuration(root: HTMLElement | null): number {
  if (!root) return 0;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
  }
  return motionMs(getComputedStyle(root).getPropertyValue('--tool-windows-motion'));
}

const HIT_CLASS = { sm: styles.hitSm, md: styles.hitMd, lg: styles.hitLg };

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
    collapseBelow,
    splitterHitArea,
    headingLevel,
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
  const [setFrameEl, frameSize, frameEl] = useSize<HTMLDivElement>(true);
  // Stable: a new callback ref each render would reset useSize's element state.
  const frameRef = useMemo(
    () => mergeRefs<HTMLDivElement>(ref, rootRef, setFrameEl),
    [ref, setFrameEl],
  );

  // Ids key the DOM ids, `open` and the mounted set, so a duplicate breaks them.
  const duplicateIds = [
    ...new Set(tools.map((tool) => tool.id).filter((id, i, all) => all.indexOf(id) !== i)),
  ].join(', ');
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || !duplicateIds) return;
    console.error(`<ToolWindows> tool ids must be unique; duplicated: ${duplicateIds}`);
  }, [duplicateIds]);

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
    [...mounted, ...openIds].filter((id) => tools.some((tool) => tool.id === id)),
  );
  if (nextMounted.size !== mounted.size || [...nextMounted].some((id) => !mounted.has(id))) {
    setMounted(nextMounted); // render-phase update: React re-renders before committing
  }

  const setOpen = (record: Partial<ToolWindowsOpen>) => {
    const next = normalizeOpen(record, tools);
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const setArea = (area: ToolWindowArea, id: string | null) => setOpen({ ...current, [area]: id });

  // ---- Narrow mode ----
  // Measured like Split: the frame's content width, inclusive at the threshold.
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!collapseBelow || !el) {
      setNarrow(false);
      return;
    }
    const measure = () => setNarrow(contentWidth(el) <= COLLAPSE_BREAKPOINT_PX[collapseBelow]);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [collapseBelow]);

  // Open order, for which tool narrow mode shows. Appended (in record order)
  // whenever an area's id changes to a new one, whether from a click or props.
  // Derived state (render-phase update, like `mounted`): a discarded render
  // discards its update too.
  const [order, setOrder] = useState<{ seen: Partial<ToolWindowsOpen>; ids: string[] }>({
    seen: {},
    ids: [],
  });
  const entries = Object.entries(current) as [ToolWindowArea, string | null][];
  let lastOpened = order.ids;
  if (entries.some(([area, id]) => (order.seen[area] ?? null) !== id)) {
    for (const [area, id] of entries) {
      if (id !== null && order.seen[area] !== id) {
        lastOpened = [...lastOpened.filter((x) => x !== id), id];
      }
    }
    setOrder({ seen: current, ids: lastOpened });
  }
  const visible = narrow ? narrowVisible(current, lastOpened) : null;
  /** Shown = open in wide mode; the one visible tool in narrow mode. */
  const isShown = (tool: ToolWindow) =>
    narrow ? visible === tool.id : current[areaOf(tool)] === tool.id;

  // ---- Motion (DS-122) ----
  // A panel track animates open / closed (wide), the sheet slides (narrow). Off
  // on mount, for a tool switch within an open area, across the breakpoint,
  // during a splitter drag, under reduced motion, and when the
  // --tool-windows-motion token has no duration (it is read from the root, so
  // a theme can turn motion off). A closing panel stays painted until its
  // transition ends (or the fallback timer), then hides; aria-expanded flips
  // at once. Derived like `order` (render-phase update).
  const [motion, setMotion] = useState<Motion>(() => ({
    seen: current,
    sheet: visible,
    narrow,
    closing: {},
    active: false,
    seq: 0,
  }));
  const nextMotion = stepMotion(
    motion,
    current,
    visible,
    narrow,
    () => motionDuration(rootRef.current) > 0,
  );
  if (nextMotion) setMotion(nextMotion);
  const closingOf = (tool: ToolWindow) => motion.closing[areaOf(tool)] === tool.id;
  useEffect(() => {
    const root = rootRef.current;
    if (!motion.active || !root) return;
    const done = () =>
      setMotion((m) => (m.seq === motion.seq ? { ...m, active: false, closing: {} } : m));
    // The root's grid tracks (wide) or this frame's own sheet (narrow); not a
    // transition inside a panel, nor a nested frame's.
    const onEnd = (e: TransitionEvent) => {
      const target = e.target as Element;
      if (target === root || target.id?.startsWith(`${baseId}panel-`)) done();
    };
    root.addEventListener('transitionend', onEnd);
    // transitionend may never come (display: none, an interrupted style): end
    // with the token's own duration.
    const timer = setTimeout(done, motionDuration(root) + FALLBACK_SLACK_MS);
    return () => {
      root.removeEventListener('transitionend', onEnd);
      clearTimeout(timer);
    };
  }, [motion.active, motion.seq, baseId]);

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
      // This frame's own strips only, not toolbars inside main or a nested frame.
      const stops = rootRef.current.querySelectorAll<HTMLElement>(
        ':scope > [role="toolbar"] button[tabindex="0"]',
      );
      const sameSide = Array.from(stops).find((b) => b.closest(`[data-side="${side}"]`));
      (sameSide ?? stops[0])?.focus();
    }
    // A panel hidden while holding focus (narrow mode now shows another tool, or
    // a prop change closed it): hand focus to its strip button, not to body.
    const active = document.activeElement;
    // A closing panel is inert at once (it stays painted for its transition):
    // a browser would drop its focus to body.
    const hiddenPanel = active?.closest('section[hidden], section[inert]');
    if (hiddenPanel && rootRef.current?.contains(hiddenPanel)) {
      const tool = tools.find((candidate) => ids(candidate.id).panel === hiddenPanel.id);
      if (tool) focusButton(tool);
    }
  });

  const toggle = (tool: ToolWindow) => {
    const area = areaOf(tool);
    if (isShown(tool)) {
      pendingFocus.current = null;
      dismiss(area);
    } else {
      const request = { id: tool.id };
      pendingFocus.current = request;
      clearTimeout(pendingTimer.current);
      pendingTimer.current = setTimeout(() => {
        if (pendingFocus.current === request) pendingFocus.current = null;
      }, 0);
      // Narrow shows one tool, so opening one closes every other area.
      if (narrow) setOpen({ [area]: tool.id });
      else setArea(area, tool.id);
    }
  };

  // Closing a shown tool. Narrow mode closes every area (one report), so
  // dismissing the sheet never reveals another open-but-hidden one.
  function dismiss(area: ToolWindowArea) {
    if (narrow) setOpen({});
    else setArea(area, null);
  }

  function focusButton(tool: ToolWindow) {
    document.getElementById(ids(tool.id).button)?.focus();
  }

  // Closing the sheet (Escape, outside pointer-down) returns focus to its strip
  // button only if focus was inside it; a hidden panel would otherwise drop it.
  const closeSheet = (tool: ToolWindow) => {
    pendingFocus.current = null;
    if (document.getElementById(ids(tool.id).panel)?.contains(document.activeElement)) {
      focusButton(tool);
    }
    dismiss(areaOf(tool));
  };

  // Outside pointer-down closes the sheet. The sheet marks its own pointer-downs
  // (React bubbles them from portals too, so an overlay opened from the sheet
  // counts as inside); this frame's own strip buttons are ignored, so their click
  // toggles once (a toolbar inside main or a nested frame is outside).
  // Outside the frame, an open overlay or floating surface takes the
  // pointer-down instead; inside the frame (e.g. a frame in a Modal) it closes.
  const visibleTool = tools.find((tool) => tool.id === visible);
  const sheetPointerDown = useRef<Event | null>(null);
  const closeSheetRef = useRef<() => void>(() => {});
  closeSheetRef.current = () => visibleTool && closeSheet(visibleTool);
  useEffect(() => {
    if (visible === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e === sheetPointerDown.current) return;
      const target = e.target instanceof Element ? e.target : null;
      const strip = target?.closest('[role="toolbar"]');
      if (strip && strip.parentElement === rootRef.current && target?.closest('button')) return;
      // A tour pointing into this frame doesn't dismiss it (#684).
      if (isTourHeld(target, rootRef.current, null)) return;
      const inFrame = target !== null && rootRef.current?.contains(target);
      if (!inFrame && (overlayStack.hasOpenFloating() || overlayStack.topDepth() > 0)) return;
      closeSheetRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [visible]);

  // Escape contract (#274): a host Modal / Drawer / Lightbox closes from a
  // document-capture listener, before the panel's bubble-phase handler runs. An
  // Escape aimed at one of this frame's panels is marked held at window capture
  // (before any document listener), so the host yields and the panel acts in its
  // own handler — after any inner control that handles Escape itself. An open
  // floating surface still wins: the host yields to it anyway, and the panel too.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const panel = e.target instanceof Element ? e.target.closest(`.${styles.panel}`) : null;
      // The innermost panel must be this frame's (a nested frame's handles its own).
      if (panel?.id.startsWith(`${baseId}panel-`)) overlayStack.holdEscape(e);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [baseId]);

  const panelsOf = (area: ToolWindowArea) =>
    tools
      .filter((tool) => areaOf(tool) === area && nextMounted.has(tool.id))
      .map((tool) => (
        <ToolPanel
          key={tool.id}
          tool={tool}
          headingLevel={headingLevel}
          open={isShown(tool) || closingOf(tool)}
          closing={closingOf(tool)}
          ids={ids(tool.id)}
          onHide={() => {
            pendingFocus.current = null;
            focusButton(tool);
            dismiss(areaOf(tool));
          }}
          // Wide: back to the strip, the panel stays. Narrow: the sheet covers main, so close it.
          onEscape={() => (narrow ? closeSheet(tool) : focusButton(tool))}
          onPointerDown={(e) => {
            sheetPointerDown.current = e.nativeEvent;
          }}
          onUnmountWithFocus={() => {
            lostFocus.current = tool.side;
          }}
        />
      ));

  const strip = (side: 'start' | 'end') => {
    const sideTools = tools.filter((tool) => tool.side === side);
    if (sideTools.length === 0) return null;
    return (
      <ToolStrip
        side={side}
        tools={sideTools}
        isOpen={isShown}
        controls={(tool) => (nextMounted.has(tool.id) ? ids(tool.id).panel : undefined)}
        buttonId={(tool) => ids(tool.id).button}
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
        // Layout sizes, like the frame: unaffected by a transformed ancestor.
        if (el.getAttribute('role') === 'toolbar') next.stripsW += el.offsetWidth;
        else if (el.getAttribute('aria-orientation') === 'vertical')
          next.splittersW += el.offsetWidth;
        else next.splittersH += el.offsetHeight;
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
    narrow,
  ]);

  const frame = {
    ...frameSize,
    chromeW: chrome.stripsW + chrome.splittersW,
    chromeH: chrome.splittersH,
  };
  // Narrow: the sheet takes the stored size (minimums only); CSS caps it to a share of the frame.
  const fit = fitSizes(
    narrow ? { width: 0, height: 0, chromeW: 0, chromeH: 0 } : frame,
    current,
    raw,
  );
  const shown = fit.sizes;

  const resize = (key: keyof ToolWindowSizes) => ({
    onChange: (value: number) => {
      // A drag or keyboard step ends any open/close motion: sizes follow at once.
      setMotion((m) => (m.active ? { ...m, active: false, closing: {} } : m));
      setDrag({ [key]: value });
    },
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

  // No splitters while narrow.
  const toolOf = (area: ToolWindowArea) =>
    narrow ? undefined : tools.find((tool) => tool.id === current[area]);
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
        narrow && styles.narrow,
        !narrow && current.start !== null && styles.startOpen,
        !narrow && current.end !== null && styles.endOpen,
        !narrow && bottomOpen && styles.bottomOpen,
        motion.active && styles.animating,
        splitterHitArea && HIT_CLASS[splitterHitArea],
        className,
      )}
      style={{ ...style, ...vars }}
      data-collapsed={collapseBelow ? String(narrow) : undefined}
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
          hidden={!bottomOpen && !motion.closing.bottomStart && !motion.closing.bottomEnd}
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
