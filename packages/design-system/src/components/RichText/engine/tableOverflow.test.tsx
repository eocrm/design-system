import { render } from '@testing-library/react';
import { renderDoc } from './renderDoc';
import { createBlock } from './model';
import { MAX_TABLE_ROWS } from './containers';
import type { Block, RichDoc } from './model';

// Over-cap content (its row exists, past MAX_TABLE_ROWS) shows as blocks after
// the table, row-major; stale content (its row is gone) is hidden.
const rows = Array.from({ length: 3000 }, (_, k) => `r${k}`);
const doc: RichDoc = {
  blocks: [
    { ...createBlock('table', '', { id: 't' }), rowIds: rows, colIds: ['c'] } as Block,
    createBlock('paragraph', 'first', { id: 'a', parent: 't', cell: 'r0:c' }),
    createBlock('paragraph', 'late', { id: 'z', parent: 't', cell: 'r2500:c' }),
    createBlock('paragraph', 'gone', { id: 'g', parent: 't', cell: 'deleted:c' }),
    createBlock('paragraph', 'early', { id: 'y', parent: 't', cell: 'r2100:c' }),
    createBlock('paragraph', 'after', { id: 'p' }),
  ],
};

describe.each([false, true])('table overflow rendering (editable: %s)', (editable) => {
  it('shows over-cap content after the table in row-major order and hides stale content', () => {
    const { container } = render(<>{renderDoc(doc, { editable })}</>);
    const table = container.querySelector('table')!;
    expect(table.querySelectorAll('tr')).toHaveLength(MAX_TABLE_ROWS);
    expect(table.textContent).toContain('first');
    expect(table.textContent).not.toMatch(/late|early/);
    expect(container.textContent).not.toContain('gone');
    const ps = Array.from(container.querySelectorAll('p'))
      .filter((p) => !table.contains(p))
      .map((p) => p.textContent);
    expect(ps).toEqual(['early', 'late', 'after']);
    if (editable) {
      const early = Array.from(container.querySelectorAll('p')).find(
        (p) => p.textContent === 'early',
      )!;
      expect(early.getAttribute('data-block-id')).toBe('y');
    }
  });
});
