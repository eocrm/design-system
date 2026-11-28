// RichTextTable.tsx — table chrome: a horizontally scrolling wrapper (a wide
// table never widens the page) around a semantic <table>, rows × columns from
// the block's `rowIds` / `colIds`.
import type { ReactNode } from 'react';
import type { Block } from './engine/model';
import { colPercents, gridIds } from './engine/containers';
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
 * `data-cell` on every cell and no extra Tab stop.
 */
export function RichTextTable({
  table,
  cell,
  editable,
}: {
  table: Block;
  cell: (key: string) => RichTextTableCell;
  editable: boolean;
}) {
  const t = useTranslation();
  // gridIds is capped (MAX_TABLE_*), so a hostile grid can't explode the DOM.
  const { rows, cols } = gridIds(table);
  const widths = colPercents(table.colWidths, cols);
  const head = table.headerRow === true ? rows.slice(0, 1) : [];
  const row = (r: string, th: boolean) => (
    <tr key={r}>
      {cols.map((c) => {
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
