// RichTextBlockControls.tsx — the per-block gutter overlay. Absolutely positioned
// inside the editor shell (position: relative), aligned to the active block's box.
// Lives OUTSIDE the contentEditable so it is never editable content.
import { memo, useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Button } from '../Button';
import { useTranslation } from '../../i18n';
import {
  RichTextBlockMenu,
  type BlockAction,
  type RichTextBlockContainerMenu,
} from './RichTextBlockMenu';
import type { BlockChoice } from './RichTextToolbar';
import type { BlockType, RichDoc } from '../RichText/engine/model';
import { blockUnitRange } from '../RichText/engine/blockUnit';
import { isContainer, parentIndexes, resolveTree } from '../RichText/engine/containers';
import { PlusIcon } from './icons';
import { preventSelectionLoss } from './preventSelectionLoss';
import { computeReflow, type UnitRange } from './blockReflow';
import { cellTarget, gapTarget, type DropCell, type DropRow, type DropTarget } from './blockDrop';
import { useShellRelativeRect, useDraggingReporter } from './useOverlayRect';
import { tidy } from '../_internal/dragAnnouncements';
import styles from './RichTextEditor.module.scss';

export interface RichTextBlockControlsProps {
  /** The editor shell element ref — used to locate block boxes + anchor overlays. */
  rootRef: RefObject<HTMLElement | null>;
  /**
   * The current doc (read at drag start / drop, so a stable getter keeps this
   * memoized overlay from re-rendering per keystroke). Drives the dragged unit
   * and the drop's nesting level.
   */
  getDoc: () => RichDoc;
  /**
   * Block currently hovered or holding the caret; null hides the gutter. A
   * callout id targets its `[data-container-id]` wrapper (it has no block element).
   */
  activeBlockId: string | null;
  /**
   * A signature of the current block order (e.g. the ids joined). The gutter's
   * vertical position is measured from the active block's DOM box; the active
   * block keeps its id across a reorder, so without an order-derived dependency
   * the measurement would go stale and the controls would linger at the block's
   * OLD row after a drop / insert / delete. Pass an order-derived string so the
   * gutter re-measures whenever the block layout shifts.
   */
  blockOrderKey?: string;
  /** Type of the active block (gates the menu's "Turn into" — hidden for voids). */
  activeBlockType?: BlockType;
  /** Controlled open state of the block menu. */
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onInsertBelow: (blockId: string) => void;
  onAction: (blockId: string, action: BlockAction) => void;
  onTurnInto: (blockId: string, choice: BlockChoice) => void;
  /** Insert a divider below the block (the ⠿ menu's "Insert divider below"). */
  onInsertDivider: (blockId: string) => void;
  /** Insert a table below the block (the ⠿ menu's "Insert table below", with `containerMenu.containers.table`). */
  onInsertTable?: (blockId: string) => void;
  /**
   * Open the block's configuration affordance (e.g. attachment settings). When
   * set, a "Configure" item is added to the ⠿ block menu and fires with the
   * active block id. Omit for blocks that have nothing to configure.
   */
  onConfigure?: (blockId: string) => void;
  /**
   * Set a whole-block color from the ⠿ menu's Color submenu. When set, a Color
   * submenu is added to the menu and fires with the active block id, the color
   * type (`textColor`/`bgColor`), and the palette key (`null` clears). Omit to
   * hide the submenu.
   */
  onColor?: (blockId: string, type: 'textColor' | 'bgColor', key: string | null) => void;
  /** Container entries for the ⠿ menu (Turn into ▸ Callout/Toggle, Unwrap, Tone, Icon), bound by the editor. */
  containerMenu?: RichTextBlockContainerMenu;
  /**
   * Reorder the active block to land at `targetIndex` — a "gap" (0..N) in the
   * CURRENT block array — as a child of container `parentId` (undefined = top
   * level), in table cell `cell` when `parentId` is a table. Fired when a block
   * drag is dropped. Wired by the editor to the subtree-aware
   * `moveBlockUnitToIndex` engine transform.
   */
  onReorder: (
    blockId: string,
    targetIndex: number,
    parentId: string | undefined,
    cell: string | undefined,
  ) => void;
  /**
   * Reports block-drag lifecycle so the editor can suppress hover-driven active-block
   * changes while a drag is in progress (mirrors how `menuOpen` is mirrored into a
   * ref). Called `true` on drag start, `false` on drag end/cancel.
   */
  onDraggingChange?: (dragging: boolean) => void;
}

const BOX_SELECTOR = '[data-block-id], [data-container-id]';

// Stable draggable id — there is only ever one active gutter handle at a time.
const GUTTER_DRAGGABLE_ID = 'rte-block-gutter';

/** Strip all transient drag styles a reflow applied. */
function clearReflow(
  snap: {
    els: HTMLElement[];
    unit: UnitRange;
    boxes: Map<string, HTMLElement>;
    cellEls: Map<string, HTMLElement>;
  } | null,
  shell: HTMLElement | null,
): void {
  if (snap) {
    for (const el of snap.els) el.style.transform = '';
    for (let i = snap.unit.u0; i <= snap.unit.u1; i += 1) {
      snap.els[i]?.classList.remove(styles.blockLifted);
    }
    for (const el of snap.boxes.values()) el.classList.remove(styles.dropTarget);
    for (const el of snap.cellEls.values()) el.classList.remove(styles.dropTarget);
  }
  shell?.classList.remove(styles.reflowing);
}

/**
 * The gutter strip, wired as the dnd-kit drag handle (the WHOLE strip — ＋ / ⠿
 * and the space around them). A sub-4px press still reaches the buttons (insert /
 * open menu); a press-drag past the 4px activation lifts the row.
 * Spreads only `listeners` — never dnd-kit's `attributes` — so the gutter stays out
 * of the tab order (keyboard reorder is the editor's ⌘/Ctrl+⇧↑/↓ shortcuts).
 */
function DraggableGutter({
  top,
  height,
  innerRef,
  children,
}: {
  top: number;
  height: number | null;
  /** Captures the gutter DOM node so the drag can translate it with the lifted row. */
  innerRef: RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const { setNodeRef, listeners } = useDraggable({ id: GUTTER_DRAGGABLE_ID });
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      setNodeRef(node);
      innerRef.current = node;
    },
    [setNodeRef, innerRef],
  );
  return (
    <div
      ref={setRefs}
      className={styles.gutter}
      style={{ top, height: height ?? undefined }}
      contentEditable={false}
      {...listeners}
    >
      {children}
    </div>
  );
}

/**
 * Internal: the gutter overlay for the active block. Measures the block element's
 * vertical offset within the shell and renders the `＋` insert button + the block
 * menu there. Renders nothing when there is no active block. The whole gutter is
 * the drag handle: dragging it reorders the active block via an in-place reflow,
 * while a plain click on ＋/⠿ still triggers that button. Block configuration
 * (e.g. attachment settings) lives in the ⠿ menu's "Configure" item, not a
 * separate gutter button.
 */
export const RichTextBlockControls = memo(function RichTextBlockControls({
  rootRef,
  getDoc,
  activeBlockId,
  blockOrderKey,
  activeBlockType,
  menuOpen,
  onMenuOpenChange,
  onInsertBelow,
  onAction,
  onTurnInto,
  onInsertDivider,
  onInsertTable,
  onConfigure,
  onColor,
  containerMenu,
  onReorder,
  onDraggingChange,
}: RichTextBlockControlsProps) {
  const t = useTranslation();
  // Drag snapshot, captured once at drag start (measuring transformed DOM would feed
  // back on itself). null when not dragging.
  const dragRef = useRef<{
    doc: RichDoc;
    /** Rows the reflow slides: everything outside tables (a table is one row) + the dragged unit. */
    rows: DropRow[];
    els: HTMLElement[];
    /** Rows a gap-by-Y drop picks from: everything outside tables. */
    dropRows: DropRow[];
    /** Table cells (2-D drop targets) and their elements, keyed `tableId|cell`. */
    cells: DropCell[];
    cellEls: Map<string, HTMLElement>;
    unit: UnitRange;
    /** The unit's half-open range in the model. */
    span: { start: number; end: number };
    parentIdx: number[];
    /** Open containers' body inline-start edge (shell-relative) → the drop's nesting level. */
    bodyStart: Map<string, number>;
    /** Container wrappers by id (drop-target highlight). */
    boxes: Map<string, HTMLElement>;
    /** The dragged head's inline-start edge: the pointer's X travel is measured from it. */
    startX: number;
    /** Right-to-left editor: inline start is the right edge. */
    rtl: boolean;
    /**
     * The shell's viewport box at drag start. dnd-kit's `delta` already adds
     * any scroll since then (auto-scroll), so the pointer's shell-relative
     * position is `activator + delta - start box`; the LIVE box would count
     * the scroll twice.
     */
    shell: { top: number; left: number };
  } | null>(null);
  // Block id captured at drag start — reorder by this, not the live activeBlockId.
  const draggedIdRef = useRef<string | null>(null);
  // The gutter DOM node, so the drag can translate it in lockstep with the lifted row.
  const gutterElRef = useRef<HTMLDivElement | null>(null);
  // The dragged block's own text, captured at drag start so the announcement can
  // name it after the reflow has been cleared.
  const dragLabelRef = useRef('');

  // Reports block-drag lifecycle + fires (false) on a mid-drag unmount so nothing
  // leaks (dnd-kit fires neither end nor cancel when the controls unmount).
  const reportDragging = useDraggingReporter(onDraggingChange);

  // If the controls unmount mid-drag (blockControls turned off, or the editor
  // unmounts), clear any applied reflow transforms. The dragging-state report is
  // handled by useDraggingReporter; this effect owns the DOM-style cleanup. Order:
  // this effect is registered AFTER the reporter, so its cleanup runs FIRST —
  // clearReflow then onDraggingChange(false), matching the original order.
  useEffect(() => {
    return () => {
      // eslint-disable-next-line react-hooks/exhaustive-deps -- clears the reflow on the root as it is at unmount
      clearReflow(dragRef.current, rootRef.current);
      dragRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount-only cleanup
  }, []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  // Measure the active block's box relative to the shell. getEl folds in
  // activeBlockId (null → no target); blockOrderKey + menuOpen drive re-measure via
  // `key` — a reorder/insert/delete keeps the active block's id but moves its row, so
  // an order-derived key re-measures rather than leaving the gutter stranded.
  const blockEl = useCallback(() => {
    if (!activeBlockId) return null;
    const id = CSS.escape(activeBlockId);
    const root = rootRef.current;
    return (
      root?.querySelector<HTMLElement>(`[data-block-id="${id}"]`) ??
      root?.querySelector<HTMLElement>(`[data-container-id="${id}"]`) ??
      null
    );
  }, [rootRef, activeBlockId]);
  const rect = useShellRelativeRect(rootRef, blockEl, `${blockOrderKey ?? ''}|${menuOpen}`);
  const top = rect?.top ?? null;
  const height = rect?.height ?? null;

  const handleDragStart = (_event: DragStartEvent) => {
    const root = rootRef.current;
    if (!activeBlockId || !root) return;
    const doc = getDoc();
    const head = doc.blocks.findIndex((b) => b.id === activeBlockId);
    if (head === -1) return;

    // One row per visible block, in model order. Geometry comes from the block's
    // own element (a toggle's summary); a callout has none, so its row is its
    // wrapper's head strip (down to its first visible child). The element a row
    // MOVES is the container wrapper when there is one, so a dragged container
    // carries its body.
    const shell = root.getBoundingClientRect();
    // Nesting indents at the inline start (`padding-inline-start`): the right edge in RTL.
    const rtl = getComputedStyle(root).direction === 'rtl';
    const startEdge = (r: DOMRect) => (rtl ? r.right : r.left) - shell.left;
    const own = new Map<string, HTMLElement>();
    const boxes = new Map<string, HTMLElement>();
    root.querySelectorAll<HTMLElement>(BOX_SELECTOR).forEach((el) => {
      const id = el.getAttribute('data-block-id');
      const box = el.getAttribute('data-container-id');
      if (id && !own.has(id)) own.set(id, el);
      if (box && !boxes.has(box)) boxes.set(box, el);
    });
    // The dragged unit (a list item's deeper run, a container's subtree).
    const span = blockUnitRange(doc.blocks, head);
    // Blocks inside a table: they lay out in 2-D, so a gap-by-Y never picks them
    // (the table is one row); a drop into a cell goes through `cellTarget`.
    const up = parentIndexes(doc.blocks);
    const inTable: boolean[] = [];
    doc.blocks.forEach((_, i) => {
      const p = up[i];
      inTable.push(p !== -1 && (doc.blocks[p].type === 'table' || inTable[p]));
    });
    const inUnit = (i: number) => i >= span.start && i < span.end;
    const allRows: DropRow[] = [];
    const rows: DropRow[] = [];
    const els: HTMLElement[] = [];
    let startX = 0;
    doc.blocks.forEach((b, i) => {
      const geom = own.get(b.id) ?? boxes.get(b.id);
      if (!geom || geom.closest('[hidden]')) return; // in a closed toggle body
      const r = geom.getBoundingClientRect();
      if (i === head) startX = startEdge(r);
      const row = { index: i, top: r.top - shell.top, height: r.height };
      allRows.push(row);
      if (inTable[i] && !inUnit(i)) return;
      rows.push(row);
      els.push(boxes.get(b.id) ?? geom);
    });
    rows.forEach((row, k) => {
      const b = doc.blocks[row.index];
      const nextRow = rows[k + 1];
      // A callout's row is its head strip; a table's is its whole box.
      if (
        !own.has(b.id) &&
        b.type !== 'table' &&
        nextRow &&
        nextRow.index < blockUnitRange(doc.blocks, row.index).end
      )
        row.height = nextRow.top - row.top;
    });
    const dropRows = rows.filter((r) => !inTable[r.index]);
    const tree = resolveTree(doc.blocks);
    const cells: DropCell[] = [];
    const cellEls = new Map<string, HTMLElement>();
    // Each cell's own block rows (minus the dragged unit), keyed `tableId|cell`.
    const cellRows = new Map<string, DropRow[]>();
    for (const row of allRows) {
      const c = tree.cell[row.index];
      if (c === undefined || inUnit(row.index)) continue;
      const key = `${tree.parent[row.index]}|${c}`;
      const list = cellRows.get(key);
      if (list) list.push(row);
      else cellRows.set(key, [row]);
    }
    doc.blocks.forEach((b, i) => {
      const box = b.type === 'table' ? boxes.get(b.id) : undefined;
      if (!box || box.closest('[hidden]')) return;
      const end = blockUnitRange(doc.blocks, i).end;
      // A wide table scrolls sideways in its region: only the visible part of a
      // cell is a target (a scrolled-out cell may sit over the gutter).
      const view = (box.querySelector('[data-table-scroll]') ?? box).getBoundingClientRect();
      box.querySelectorAll<HTMLElement>('[data-cell]').forEach((td) => {
        if (td.closest('[data-table]') !== box) return;
        const key = td.getAttribute('data-cell')!;
        const r = td.getBoundingClientRect();
        const left = Math.max(r.left, view.left);
        const right = Math.min(r.right, view.right);
        const top = Math.max(r.top, view.top);
        const bottom = Math.min(r.bottom, view.bottom);
        if (left >= right || top >= bottom) return;
        cellEls.set(`${b.id}|${key}`, td);
        cells.push({
          tableId: b.id,
          cell: key,
          left: left - shell.left,
          right: right - shell.left,
          top: top - shell.top,
          bottom: bottom - shell.top,
          rows: cellRows.get(`${b.id}|${key}`) ?? [],
          end,
        });
      });
    });
    const bodyStart = new Map<string, number>();
    for (const [i, b] of doc.blocks.entries()) {
      // Tables and anything inside one are no gap-by-Y level (cells are 2-D targets).
      if (b.type === 'table' || inTable[i]) continue;
      const box = isContainer(b) ? boxes.get(b.id) : undefined;
      // A container's body is its wrapper's last child (after a callout's icon, a toggle's summary).
      const body = box?.lastElementChild;
      const first = body && !body.closest('[hidden]') ? body.firstElementChild : null;
      if (first) bodyStart.set(b.id, startEdge(first.getBoundingClientRect()));
    }
    // The dragged unit, in rows.
    const ks = rows.flatMap((r, k) => (r.index >= span.start && r.index < span.end ? [k] : []));
    if (ks.length === 0) return;
    const unit: UnitRange = { u0: ks[0], u1: ks[ks.length - 1] };

    // For each moved element, the index of its nearest moved ANCESTOR (or -1). CSS
    // transforms inherit, so a nested box's own translate is offset against its
    // ancestor's in handleDragMove to land at exactly the desired shift.
    const indexOf = new Map<HTMLElement, number>(els.map((el, i) => [el, i]));
    const parentIdx = els.map((el) => {
      let anc = el.parentElement?.closest<HTMLElement>(BOX_SELECTOR) ?? null;
      while (anc && !indexOf.has(anc))
        anc = anc.parentElement?.closest<HTMLElement>(BOX_SELECTOR) ?? null;
      return anc ? (indexOf.get(anc) as number) : -1;
    });

    draggedIdRef.current = activeBlockId;
    dragLabelRef.current = tidy(els[unit.u0].textContent ?? '');
    onMenuOpenChange(false); // a drag should never leave the block menu open
    reportDragging(true);
    dragRef.current = {
      doc,
      rows,
      els,
      dropRows,
      cells,
      cellEls,
      unit,
      span,
      parentIdx,
      bodyStart,
      boxes,
      startX,
      rtl,
      shell: { top: shell.top, left: shell.left },
    };
    root.classList.add(styles.reflowing);
    els[unit.u0].classList.add(styles.blockLifted);
  };

  /** The drop target for a drag event, or null when the pointer origin is unknown. */
  const targetAt = (event: DragMoveEvent | DragEndEvent): DropTarget | null => {
    const snap = dragRef.current;
    const root = rootRef.current;
    if (!snap || !root) return null;
    const activator = event.activatorEvent as PointerEvent;
    if (typeof activator?.clientY !== 'number') return null;
    const pointerY = activator.clientY + event.delta.y - snap.shell.top;
    // Over a table cell, the cell under the pointer is the target.
    if (typeof activator.clientX === 'number') {
      const pointerX = activator.clientX + event.delta.x - snap.shell.left;
      const inCell = cellTarget(snap.doc.blocks, snap.cells, snap.span, pointerX, pointerY);
      if (inCell) return inCell;
    }
    // The pointer grabs the gutter, beside the content: its X TRAVEL, applied to
    // the dragged block's own inline-start edge, picks the nesting level.
    const x = snap.startX + event.delta.x;
    return gapTarget(
      snap.doc.blocks,
      snap.dropRows,
      snap.bodyStart,
      snap.span,
      pointerY,
      x,
      snap.rtl,
    );
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const snap = dragRef.current;
    const root = rootRef.current;
    if (!snap || !root) return;
    const activator = event.activatorEvent as PointerEvent;
    const initialY = typeof activator?.clientY === 'number' ? activator.clientY : null;
    if (initialY == null) return;
    const pointerY = initialY + event.delta.y - snap.shell.top;
    const reflow = computeReflow(snap.rows, snap.unit, event.delta.y, pointerY);
    const target = targetAt(event);
    // A drop into a cell opens no slot in the flow: only the unit lifts.
    if (target?.cell !== undefined)
      reflow.shifts = reflow.shifts.map((s, i) => (i >= snap.unit.u0 && i <= snap.unit.u1 ? s : 0));
    // Transforms inherit: set each box's OWN transform to the desired shift minus its
    // ancestor's desired shift, so inheritance composes to exactly shifts[i].
    for (let i = 0; i < snap.els.length; i += 1) {
      const pid = snap.parentIdx[i];
      const own = reflow.shifts[i] - (pid >= 0 ? reflow.shifts[pid] : 0);
      snap.els[i].style.transform = own ? `translateY(${own}px)` : '';
    }
    // Outline the container the drop would land in (the level is otherwise
    // invisible at a container's end, where inside and outside share a row gap).
    // A cell target outlines the cell, not its table.
    const into = target?.cell === undefined ? target?.parentId : undefined;
    const intoCell = target?.cell === undefined ? undefined : `${target.parentId}|${target.cell}`;
    for (const [id, el] of snap.boxes) el.classList.toggle(styles.dropTarget, id === into);
    for (const [id, el] of snap.cellEls) el.classList.toggle(styles.dropTarget, id === intoCell);
    // Carry the gutter (＋ / ⠿) along with the lifted row by the same clamped
    // travel, so the controls feel attached to the row being dragged. The gutter is
    // not nested, so it shifts by the unit's net movement (liftDy) directly.
    if (gutterElRef.current) {
      gutterElRef.current.style.transform = reflow.liftDy ? `translateY(${reflow.liftDy}px)` : '';
    }
  };

  const endDrag = () => {
    clearReflow(dragRef.current, rootRef.current);
    if (gutterElRef.current) gutterElRef.current.style.transform = '';
    dragRef.current = null;
    draggedIdRef.current = null;
    reportDragging(false);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const id = draggedIdRef.current;
    const target = targetAt(event);
    endDrag(); // clear transforms BEFORE the reorder re-render so no inline styles linger
    if (id != null && target) onReorder(id, target.index, target.parentId, target.cell);
  };

  const handleDragCancel = () => {
    endDrag();
  };

  // Localized announcements (Hard rule 9, #390). This context deliberately does
  // NOT go through `useDragAccessibility`: it registers no droppables (the drop
  // slot is computed from the pointer against the document flow), so `over` is
  // always null and the shared over-driven messages would all be wrong here.
  // Same `drag.*` copy, three of the five callbacks.
  const accessibility = useMemo(() => {
    const item = () => dragLabelRef.current || t('drag.unnamed');
    return {
      announcements: {
        onDragStart: () => t('drag.pickedUp', { item: item() }),
        // Silent: with no droppables, dnd-kit's per-move announcement would be
        // a permanent, false "not over a drop target".
        onDragOver: () => undefined,
        onDragEnd: () => t('drag.moved', { item: item() }),
        onDragCancel: () => t('drag.cancelled', { item: item() }),
      },
      screenReaderInstructions: { draggable: t('drag.instructions') },
    };
  }, [t]);

  if (!activeBlockId || top == null) return null;

  return (
    <DndContext
      accessibility={accessibility}
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <DraggableGutter top={top} height={height} innerRef={gutterElRef}>
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          tabIndex={-1}
          aria-label={t('richTextEditor.blockInsert')}
          className={styles.gutterButton}
          onMouseDown={preventSelectionLoss}
          onClick={() => onInsertBelow(activeBlockId)}
        >
          <PlusIcon />
        </Button>
        <RichTextBlockMenu
          open={menuOpen}
          onOpenChange={onMenuOpenChange}
          onAction={(a) => onAction(activeBlockId, a)}
          onTurnInto={(c) => onTurnInto(activeBlockId, c)}
          onInsertDivider={() => onInsertDivider(activeBlockId)}
          onInsertTable={onInsertTable ? () => onInsertTable(activeBlockId) : undefined}
          blockType={activeBlockType}
          onConfigure={onConfigure ? () => onConfigure(activeBlockId) : undefined}
          onColor={onColor ? (type, key) => onColor(activeBlockId, type, key) : undefined}
          {...containerMenu}
        />
      </DraggableGutter>
    </DndContext>
  );
});
