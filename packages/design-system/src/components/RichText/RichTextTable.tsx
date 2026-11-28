// RichTextTable.tsx — table chrome: a horizontally scrolling wrapper (a wide
// table never widens the page) around a semantic <table>, rows × columns from
// the block's `rowIds` / `colIds`.
import type { ReactNode } from 'react';
import type { Block } from './engine/model';
import { MIN_COLUMN_WIDTH, colPercents, columnFractions, gridIds } from './engine/containers';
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
 * the first gets the same gap). A read-only header cell with no text gets a
 * visually hidden "Empty column" so it is never an unnamed header.
 * Read-only: the wrapper is a labelled, focusable `role="region"` (so a keyboard
 * user can scroll it); nothing for an empty grid. Editable: the
 * `data-container-id` / `data-table` box the editor maps selection through, with
 * `data-cell` on every cell; `resizable` (an editable, not read-only editor)
 * adds a column-resize separator on each inner column border (the first row's
 * cell holds it; the table's own edge has none) — `contentEditable={false}`,
 * no text, so caret mapping never sees it. The editor handles its keys and drags.
 */
export function RichTextTable({
  table,
  cell,
  editable,
  resizable = false,
}: {
  table: Block;
  cell: (key: string) => RichTextTableCell;
  editable: boolean;
  resizable?: boolean;
}) {
  const t = useTranslation();
  // gridIds is capped (MAX_TABLE_*), so a hostile grid can't explode the DOM.
  const { rows, cols } = gridIds(table);
  const widths = colPercents(table.colWidths, cols);
  const head = table.headerRow === true ? rows.slice(0, 1) : [];
  // Separator values: the column's share in whole percent (equal shares when
  // none is stored), within [10, 100 − 10 per other column].
  const now = resizable ? columnFractions(table).map((f) => Math.round(f * 100)) : [];
  const handle = (k: number) =>
    resizable && editable && k + 1 < cols.length ? (
      <span
        data-col-resize={cols[k]}
        role="separator"
        aria-orientation="vertical"
        aria-label={t('richTextEditor.tableResizeColumn')}
        aria-valuenow={now[k]}
        aria-valuemin={MIN_COLUMN_WIDTH * 100}
        aria-valuemax={100 - MIN_COLUMN_WIDTH * 100 * (cols.length - 1)}
        tabIndex={0}
        contentEditable={false}
      />
    ) : null;
  const row = (r: string, th: boolean) => (
    <tr key={r}>
      {cols.map((c, k) => {
        const key = `${r}:${c}`;
        const Cell = th ? 'th' : 'td';
        const { body, empty } = cell(key);
        return (
          <Cell key={c} scope={th ? 'col' : undefined} data-cell={editable ? key : undefined}>
            <div data-cell-body="">
              {body}
              {th && empty && !editable && (
                <VisuallyHidden data-rich-text-chrome="">
                  {t('richText.tableEmptyHeader')}
                </VisuallyHidden>
              )}
            </div>
            {r === rows[0] && handle(k)}
          </Cell>
        );
      })}
    </tr>
  );
  const grid =
    rows.length > 0 && cols.length > 0 ? (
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
        <div data-table-scroll="">{grid}</div>
      </div>
    );
  return (
    grid && (
      <div role="region" aria-label={t('richText.table')} tabIndex={0} data-table-scroll="">
        {grid}
      </div>
    )
  );
}
