// RichTextTable.tsx — table chrome: a horizontally scrolling wrapper (a wide
// table never widens the page) around a semantic <table>, rows × columns from
// the block's `rowIds` / `colIds`.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Block } from './engine/model';
import { colPercents, columnFractions, columnMinWidth, gridIds } from './engine/containers';
import { VisuallyHidden } from '../VisuallyHidden';
import { useTranslation } from '../../i18n';

/** INTERNAL. A rendered cell body; `empty` = no text content (an empty header still needs a name). */
export interface RichTextTableCell {
  body: ReactNode;
  empty: boolean;
}

/**
 * INTERNAL. A table block; `cell(key)` renders cell `'<rowId>:<colId>'`'s body,
 * placed in a `[data-cell-body]` wrapper (a flex column, so every block after
 * the first gets the same gap). A header cell with no text is named "Empty
 * column" so it is never an unnamed header: visually hidden text read-only, an
 * `aria-label` in the editor.
 * Read-only: while the table overflows sideways the wrapper is a labelled,
 * focusable `role="region"` (so a keyboard user can scroll it), else a plain
 * box with no Tab stop; nothing for an empty grid. Editable: the
 * `data-container-id` / `data-table` box the editor maps selection through, with
 * `data-cell` on every cell; `resizable` (an editable, not read-only editor)
 * adds a column-resize separator on each inner column border (the table's own
 * edge has none), beside the <table> in the scroll wrapper —
 * `contentEditable={false}`, no text, so caret mapping never sees it; Tab stops
 * only when `focusable` (the table holding the caret). The editor handles its
 * keys and drags.
 */
export function RichTextTable({
  table,
  cell,
  editable,
  resizable = false,
  focusable = false,
}: {
  table: Block;
  cell: (key: string) => RichTextTableCell;
  editable: boolean;
  resizable?: boolean;
  focusable?: boolean;
}) {
  const t = useTranslation();
  // gridIds is capped (MAX_TABLE_*), so a hostile grid can't explode the DOM.
  const { rows, cols } = gridIds(table);
  const widths = colPercents(table.colWidths, cols);
  const head = table.headerRow === true ? rows.slice(0, 1) : [];
  // Separator values, in percent of the table: the column's share (equal
  // shares when none is stored), within the range `resizeColumn` allows for it
  // and its next neighbour (widened to hold a stored width already outside it).
  const fr = resizable ? columnFractions(table) : [];
  // One decimal, so a step on a very wide table still changes what is announced.
  const pct = (f: number) => Math.round(f * 1000) / 10;
  const bounds = (k: number) => {
    const pair = fr[k] + fr[k + 1];
    const lo = Math.min(columnMinWidth(fr.length), pair / 2); // as resizeColumn
    const now = pct(fr[k]);
    return { now, min: Math.min(now, pct(lo)), max: Math.max(now, pct(pair - lo)) };
  };
  const handlesOn = resizable && editable && rows.length > 0 && cols.length > 1;
  const handles = handlesOn
    ? cols.slice(0, -1).map((c, k) => {
        const b = bounds(k);
        return (
          <span
            key={c}
            data-col-resize={c}
            role="separator"
            aria-orientation="vertical"
            aria-label={t('richTextEditor.tableResizeColumn', { n: k + 1 })}
            aria-valuenow={b.now}
            aria-valuemin={b.min}
            aria-valuemax={b.max}
            tabIndex={focusable ? 0 : -1}
            contentEditable={false}
          />
        );
      })
    : null;
  // Separators sit beside the <table> (never in a cell: they would join a
  // header's name), each placed on its column's inline-end border, measured
  // from the first row — physical `left` in the scroll wrapper's coordinates,
  // so they scroll with the table. Re-measured every render and on reflow.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const place = useRef(() => {});
  place.current = () => {
    const box = scrollRef.current;
    const tbl = box?.querySelector<HTMLElement>(':scope > table');
    const row = tbl?.querySelector(':scope > * > tr');
    if (!box || !tbl || !row) return;
    const rtl = getComputedStyle(box).direction === 'rtl';
    box.querySelectorAll<HTMLElement>(':scope > [data-col-resize]').forEach((h, k) => {
      const c = row.children[k] as HTMLElement | undefined;
      if (c) h.style.left = `${tbl.offsetLeft + c.offsetLeft + (rtl ? 0 : c.offsetWidth)}px`;
    });
  };
  useLayoutEffect(() => place.current());
  useLayoutEffect(() => {
    const tbl = scrollRef.current?.querySelector(':scope > table');
    if (!handlesOn || !tbl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => place.current());
    ro.observe(tbl);
    return () => ro.disconnect();
  }, [handlesOn]);
  // Read-only: a region + Tab stop only while there is something to scroll (a
  // named generic div is prohibited, so the label goes with the role). Kept
  // while it holds focus, so un-overflowing never drops focus to <body>.
  const [overflows, setOverflows] = useState(false);
  const hasGrid = rows.length > 0 && cols.length > 0;
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (editable || !box) return;
    const measure = () =>
      setOverflows(
        (prev) =>
          box.scrollWidth > box.clientWidth || (prev && box.ownerDocument.activeElement === box),
      );
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    if (box.firstElementChild) ro.observe(box.firstElementChild);
    box.addEventListener('blur', measure);
    return () => {
      ro.disconnect();
      box.removeEventListener('blur', measure);
    };
  }, [editable, hasGrid]);
  const row = (r: string, th: boolean) => (
    <tr key={r}>
      {cols.map((c) => {
        const key = `${r}:${c}`;
        const Cell = th ? 'th' : 'td';
        const { body, empty } = cell(key);
        return (
          <Cell
            key={c}
            scope={th ? 'col' : undefined}
            data-cell={editable ? key : undefined}
            // Editable: the same name as an attribute (no text in the editing surface).
            aria-label={th && empty && editable ? t('richText.tableEmptyHeader') : undefined}
          >
            <div data-cell-body="">
              {body}
              {th && empty && !editable && (
                <VisuallyHidden data-rich-text-chrome="">
                  {t('richText.tableEmptyHeader')}
                </VisuallyHidden>
              )}
            </div>
          </Cell>
        );
      })}
    </tr>
  );
  const grid = hasGrid ? (
    <table>
      {widths.length > 0 && (
        <colgroup>
          {widths.map((w, k) => (
            <col key={cols[k]} style={{ width: w }} />
          ))}
        </colgroup>
      )}
      {head.length > 0 && <thead>{row(head[0], true)}</thead>}
      {rows.length > head.length && (
        <tbody>{rows.slice(head.length).map((r) => row(r, false))}</tbody>
      )}
    </table>
  ) : null;
  if (editable)
    return (
      <div data-container-id={table.id} data-table="">
        <div data-table-scroll="" ref={scrollRef}>
          {grid}
          {handles}
        </div>
      </div>
    );
  return (
    grid && (
      <div
        ref={scrollRef}
        role={overflows ? 'region' : undefined}
        aria-label={overflows ? t('richText.table') : undefined}
        tabIndex={overflows ? 0 : undefined}
        data-table-scroll=""
      >
        {grid}
      </div>
    )
  );
}
