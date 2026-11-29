// RichTextBlockControls.test.tsx
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { I18nProvider } from '../../i18n';
import { ru } from '../../i18n/ru';
import { RichTextBlockControls } from './RichTextBlockControls';
import { createBlock, type RichDoc } from '../RichText/engine/model';

const oneBlock: RichDoc = { blocks: [createBlock('paragraph', 'hello', { id: 'b1' })] };

function Harness({
  locale = 'en',
  ...props
}: Partial<React.ComponentProps<typeof RichTextBlockControls>> & { locale?: 'en' | 'ru' }) {
  const rootRef = useRef<HTMLDivElement>(null);
  return (
    <I18nProvider locale={locale} messages={locale === 'ru' ? ru : undefined}>
      <div ref={rootRef} style={{ position: 'relative' }}>
        <p data-block-id="b1">hello</p>
        <RichTextBlockControls
          rootRef={rootRef}
          getDoc={() => oneBlock}
          activeBlockId="b1"
          menuOpen={false}
          onMenuOpenChange={() => {}}
          onInsertBelow={() => {}}
          onAction={() => {}}
          onTurnInto={() => {}}
          onInsertDivider={() => {}}
          onReorder={() => {}}
          {...props}
        />
      </div>
    </I18nProvider>
  );
}

it('renders insert + actions buttons for the active block', () => {
  render(<Harness />);
  expect(screen.getByRole('button', { name: 'Insert block below' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
});

it('fires onInsertBelow with the active block id', async () => {
  const onInsertBelow = vi.fn();
  render(<Harness onInsertBelow={onInsertBelow} />);
  await userEvent.click(screen.getByRole('button', { name: 'Insert block below' }));
  expect(onInsertBelow).toHaveBeenCalledWith('b1');
});

it('binds the active block id into the menu onAction callback', async () => {
  const onAction = vi.fn();
  render(<Harness menuOpen onAction={onAction} />);
  await userEvent.click(screen.getByRole('menuitem', { name: /duplicate/i }));
  expect(onAction).toHaveBeenCalledWith('b1', 'duplicate');
});

it('binds the active block id into the menu onTurnInto callback', async () => {
  const onTurnInto = vi.fn();
  render(<Harness menuOpen onTurnInto={onTurnInto} />);
  await userEvent.click(screen.getByRole('menuitem', { name: /turn into/i }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Heading 1' }));
  expect(onTurnInto).toHaveBeenCalledWith('b1', { type: 'heading', level: 1 });
});

it('hides "Turn into" for an attachment block but keeps the other actions', async () => {
  render(<Harness menuOpen activeBlockType="attachment" />);
  await userEvent.click(screen.getByRole('button', { name: 'Block actions' }));
  expect(screen.queryByRole('menuitem', { name: /turn into/i })).toBeNull();
  expect(screen.getByRole('menuitem', { name: /duplicate/i })).toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: /delete/i })).toBeInTheDocument();
});

it('shows "Turn into" for a normal (paragraph) block', async () => {
  render(<Harness menuOpen activeBlockType="paragraph" />);
  await userEvent.click(screen.getByRole('button', { name: 'Block actions' }));
  expect(screen.getByRole('menuitem', { name: /turn into/i })).toBeInTheDocument();
});

it('renders nothing when activeBlockId is null', () => {
  function NullHarness() {
    const rootRef = useRef<HTMLDivElement>(null);
    return (
      <I18nProvider locale="en">
        <div ref={rootRef}>
          <RichTextBlockControls
            rootRef={rootRef}
            getDoc={() => oneBlock}
            activeBlockId={null}
            menuOpen={false}
            onMenuOpenChange={() => {}}
            onInsertBelow={() => {}}
            onAction={() => {}}
            onTurnInto={() => {}}
            onInsertDivider={() => {}}
            onReorder={() => {}}
          />
        </div>
      </I18nProvider>
    );
  }
  render(<NullHarness />);
  expect(screen.queryByRole('button', { name: 'Insert block below' })).toBeNull();
});

it('offers Configure only via the block menu, not a standalone gutter button', () => {
  render(<Harness activeBlockType="attachment" onConfigure={vi.fn()} />);
  // No gear in the gutter — only Insert + Block actions (Configure lives in the menu).
  expect(screen.queryByRole('button', { name: 'Configure' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Insert block below' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Block actions' })).toBeInTheDocument();
});

it('block menu shows a Configure item that fires onConfigure', async () => {
  const onConfigure = vi.fn();
  render(<Harness activeBlockType="attachment" menuOpen onConfigure={onConfigure} />);
  await userEvent.click(screen.getByRole('menuitem', { name: 'Configure' }));
  expect(onConfigure).toHaveBeenCalledWith('b1');
});

it('no Configure menu item when onConfigure is omitted', () => {
  render(<Harness activeBlockType="attachment" menuOpen />);
  expect(screen.queryByRole('menuitem', { name: 'Configure' })).toBeNull();
});

it('a plain grip click (no drag) opens the block menu', async () => {
  const onMenuOpenChange = vi.fn();
  render(<Harness onMenuOpenChange={onMenuOpenChange} />);
  await userEvent.click(screen.getByRole('button', { name: 'Block actions' }));
  expect(onMenuOpenChange).toHaveBeenCalledWith(true);
});

// The live drag lifecycle (reflow transforms, drop gap, cleanup) can't be driven in
// jsdom — dnd-kit's PointerSensor needs real layout/pointer-capture (the Sortable
// component has the same limitation). The drop-gap math is the pure, tested
// gapIndexFromY (blockDrop.test.ts) + computeReflow (blockReflow.test.ts); the live
// behaviour is verified manually in the playground. No in-repo e2e harness yet.
it('applies no transform or lifted style at rest', () => {
  const { container } = render(<Harness />);
  const block = container.querySelector('[data-block-id="b1"]') as HTMLElement;
  expect(block.style.transform).toBe('');
  expect(block.className).not.toContain('blockLifted');
  // The gutter only translates while dragging (it follows the lifted row); at rest
  // it carries no transform.
  const gutter = container.querySelector('[contenteditable="false"]') as HTMLElement;
  expect(gutter.style.transform).toBe('');
});

it('re-measures the gutter position when blockOrderKey changes (post-drop / insert / delete)', () => {
  // The active block keeps its id across a reorder, so without an order-derived
  // dependency the gutter's measured `top` would go stale and the controls would
  // linger at the block's OLD row. Changing only blockOrderKey must re-measure.
  function OrderHarness({ orderKey }: { orderKey: string }) {
    const rootRef = useRef<HTMLDivElement>(null);
    return (
      <I18nProvider locale="en">
        <div ref={rootRef} style={{ position: 'relative' }}>
          <p data-block-id="b1">hello</p>
          <RichTextBlockControls
            rootRef={rootRef}
            getDoc={() => oneBlock}
            activeBlockId="b1"
            blockOrderKey={orderKey}
            menuOpen={false}
            onMenuOpenChange={() => {}}
            onInsertBelow={() => {}}
            onAction={() => {}}
            onTurnInto={() => {}}
            onInsertDivider={() => {}}
            onReorder={() => {}}
          />
        </div>
      </I18nProvider>
    );
  }
  const { container, rerender } = render(<OrderHarness orderKey="b1" />);
  const block = container.querySelector('[data-block-id="b1"]') as HTMLElement;
  // jsdom has no layout (rect is all-zero); stand in a moved row position.
  block.getBoundingClientRect = () =>
    ({ top: 40, left: 0, width: 200, height: 18, right: 200, bottom: 58, x: 0, y: 40 }) as DOMRect;
  // Same activeBlockId/menuOpen — only the order key changes (as after a drop).
  rerender(<OrderHarness orderKey="b1|b0" />);
  const gutter = screen
    .getByRole('button', { name: 'Insert block below' })
    .closest('[contenteditable="false"]') as HTMLElement;
  expect(gutter.style.top).toBe('40px');
});

// --- drag announcements (#390) ----------------------------------------------
// This DndContext registers no droppables — the drop slot is computed from the
// pointer against the document flow — so `over` is always null and dnd-kit's
// English defaults would announce "was dropped" with a raw gutter id. It is
// also the ONE drag surface where the pick-up announcement survives: nothing
// overwrites it, because the per-move announcement is deliberately silent.

/** Grab the gutter and clear the sensor's 4px activation constraint. */
function dragGutter(container: HTMLElement) {
  const gutter = container.querySelector('[contenteditable="false"]') as HTMLElement;
  fireEvent.pointerDown(gutter, { clientX: 0, clientY: 0, button: 0, isPrimary: true });
  fireEvent.pointerMove(document, { clientX: 0, clientY: 10 });
}
const live = () => screen.getByRole('status').textContent;

it('announces the block drag by the block’s own text, in English', () => {
  const { container } = render(<Harness />);
  dragGutter(container);
  expect(live()).toBe('Picked up hello.');
  fireEvent.pointerMove(document, { clientX: 0, clientY: 30 });
  expect(live()).toBe('Picked up hello.'); // no droppables → no false "not over a target"
  fireEvent.pointerUp(document, { clientX: 0, clientY: 30 });
  expect(live()).toBe('Moved hello.');
});

it('announces the block drag in Russian under locale="ru"', () => {
  const { container } = render(<Harness locale="ru" />);
  dragGutter(container);
  expect(live()).toBe('Взято: «hello».');
  fireEvent.pointerUp(document, { clientX: 0, clientY: 10 });
  expect(live()).toBe('Перемещено: «hello».');
});

// --- containers (DS-100/102) ------------------------------------------------
// jsdom has no layout: each box gets a stand-in rect. The pure drop math is
// gapTarget (blockDrop.test.ts); these prove the DOM measuring + wiring.
describe('containers', () => {
  const containerDoc: RichDoc = {
    blocks: [
      createBlock('paragraph', 'y', { id: 'y' }),
      createBlock('callout', '', { id: 'c' }),
      createBlock('paragraph', 'a', { id: 'a', parent: 'c' }),
      createBlock('paragraph', 'b', { id: 'b', parent: 'c' }),
      createBlock('paragraph', 'x', { id: 'x' }),
    ],
  };
  function place(el: Element, top: number, height: number, left = 0) {
    (el as HTMLElement).getBoundingClientRect = () =>
      ({
        top,
        height,
        left,
        width: 200,
        bottom: top + height,
        right: left + 200,
        x: left,
        y: top,
      }) as DOMRect;
  }
  function ContainerHarness({
    rtl,
    ...props
  }: Partial<React.ComponentProps<typeof RichTextBlockControls>> & { rtl?: boolean }) {
    const rootRef = useRef<HTMLDivElement>(null);
    return (
      <I18nProvider locale="en">
        <div ref={rootRef} style={rtl ? { direction: 'rtl' } : undefined}>
          <p data-block-id="y">y</p>
          <aside data-container-id="c">
            <span data-callout-icon="" />
            <div data-callout-body="">
              <p data-block-id="a">a</p>
              <p data-block-id="b">b</p>
            </div>
          </aside>
          <p data-block-id="x">x</p>
          <RichTextBlockControls
            rootRef={rootRef}
            getDoc={() => containerDoc}
            activeBlockId="x"
            menuOpen={false}
            onMenuOpenChange={() => {}}
            onInsertBelow={() => {}}
            onAction={() => {}}
            onTurnInto={() => {}}
            onInsertDivider={() => {}}
            onReorder={() => {}}
            {...props}
          />
        </div>
      </I18nProvider>
    );
  }
  /** `inset` = the callout children's inline-start indent (negative mirrors it to the right). */
  function layout(container: HTMLElement, inset = 16) {
    const q = (s: string) => container.querySelector(s)!;
    place(q('[data-block-id="y"]'), 0, 20);
    place(q('[data-container-id="c"]'), 20, 56);
    place(q('[data-block-id="a"]'), 28, 20, inset);
    place(q('[data-block-id="b"]'), 48, 20, inset);
    place(q('[data-block-id="x"]'), 76, 20);
  }
  function drag(container: HTMLElement, fromY: number, toY: number, dx = 0) {
    const gutter = container.querySelector('[contenteditable="false"]') as HTMLElement;
    fireEvent.pointerDown(gutter, { clientX: 0, clientY: fromY, button: 0, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 0, clientY: fromY + 10 });
    fireEvent.pointerMove(document, { clientX: dx, clientY: toY });
  }

  it('shows the gutter for a callout (no data-block-id) at its wrapper', () => {
    const { container, rerender } = render(<ContainerHarness activeBlockId={null} />);
    layout(container);
    rerender(<ContainerHarness activeBlockId="c" />);
    const gutter = screen
      .getByRole('button', { name: 'Insert block below' })
      .closest('[contenteditable="false"]') as HTMLElement;
    expect(gutter.style.top).toBe('20px');
  });

  it('drops a top-level block between two callout children into the callout', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness onReorder={onReorder} />);
    layout(container);
    drag(container, 86, 45);
    expect(container.querySelector('aside')!.className).toContain('dropTarget');
    fireEvent.pointerUp(document, { clientX: 0, clientY: 45 });
    expect(onReorder).toHaveBeenCalledWith('x', 3, 'c', undefined);
    expect(container.querySelector('aside')!.className).not.toContain('dropTarget');
  });

  it('measures the pointer against the shell box from drag start (dnd-kit deltas include scroll)', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness onReorder={onReorder} />);
    layout(container);
    const root = container.firstElementChild as HTMLElement;
    place(root, 0, 200);
    const gutter = container.querySelector('[contenteditable="false"]') as HTMLElement;
    fireEvent.pointerDown(gutter, { clientX: 0, clientY: 86, button: 0, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 0, clientY: 76 });
    // The page auto-scrolls: the shell moves up, the scroll already in the delta.
    place(root, -100, 200);
    fireEvent.pointerMove(document, { clientX: 0, clientY: 45 });
    fireEvent.pointerUp(document, { clientX: 0, clientY: 45 });
    expect(onReorder).toHaveBeenCalledWith('x', 3, 'c', undefined);
  });

  it('drags a child out of the callout to top level', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness activeBlockId="a" onReorder={onReorder} />);
    layout(container);
    drag(container, 38, 200);
    fireEvent.pointerUp(document, { clientX: 0, clientY: 200 });
    expect(onReorder).toHaveBeenCalledWith('a', 5, undefined, undefined);
  });

  it('at the callout end, the horizontal travel picks inside vs outside', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness activeBlockId="y" onReorder={onReorder} />);
    layout(container);
    drag(container, 10, 70); // no horizontal travel: stays at the block's own (top) level
    fireEvent.pointerUp(document, { clientX: 0, clientY: 70 });
    expect(onReorder).toHaveBeenLastCalledWith('y', 4, undefined, undefined);
    drag(container, 10, 70, 20); // moved right past the callout's body edge
    fireEvent.pointerUp(document, { clientX: 20, clientY: 70 });
    expect(onReorder).toHaveBeenLastCalledWith('y', 4, 'c', undefined);
  });

  it('in RTL the nesting gesture mirrors: travel toward the inline end (left) goes inside', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness rtl activeBlockId="y" onReorder={onReorder} />);
    layout(container, -16); // children's right edge sits 16px in from the callout's
    drag(container, 10, 70);
    fireEvent.pointerUp(document, { clientX: 0, clientY: 70 });
    expect(onReorder).toHaveBeenLastCalledWith('y', 4, undefined, undefined);
    drag(container, 10, 70, -20);
    fireEvent.pointerUp(document, { clientX: -20, clientY: 70 });
    expect(onReorder).toHaveBeenLastCalledWith('y', 4, 'c', undefined);
  });

  it('drags a callout as one unit (its children travel with it)', () => {
    const onReorder = vi.fn();
    const { container } = render(<ContainerHarness activeBlockId="c" onReorder={onReorder} />);
    layout(container);
    drag(container, 24, 200);
    const box = container.querySelector('aside') as HTMLElement;
    expect(box.className).toContain('blockLifted');
    expect(box.style.transform).not.toBe('');
    // Children inherit the wrapper's travel: no extra translate of their own.
    expect((container.querySelector('[data-block-id="a"]') as HTMLElement).style.transform).toBe(
      '',
    );
    fireEvent.pointerUp(document, { clientX: 0, clientY: 200 });
    expect(onReorder).toHaveBeenCalledWith('c', 5, undefined, undefined);
  });
});

describe('tables', () => {
  const table = {
    ...createBlock('table', '', { id: 't' }),
    rowIds: ['r1', 'r2'],
    colIds: ['c1', 'c2'],
  };
  const tableDoc: RichDoc = {
    blocks: [
      createBlock('paragraph', 'y', { id: 'y' }),
      table,
      createBlock('paragraph', 'a', { id: 'a', parent: 't', cell: 'r1:c1' }),
      createBlock('paragraph', 'b1', { id: 'b1', parent: 't', cell: 'r2:c2' }),
      createBlock('paragraph', 'b2', { id: 'b2', parent: 't', cell: 'r2:c2' }),
      createBlock('paragraph', 'x', { id: 'x' }),
    ],
  };
  function place(el: Element, top: number, height: number, left = 0, width = 200) {
    (el as HTMLElement).getBoundingClientRect = () =>
      ({
        top,
        height,
        left,
        width,
        bottom: top + height,
        right: left + width,
        x: left,
        y: top,
      }) as DOMRect;
  }
  function TableHarness(props: Partial<React.ComponentProps<typeof RichTextBlockControls>>) {
    const rootRef = useRef<HTMLDivElement>(null);
    return (
      <I18nProvider locale="en">
        <div ref={rootRef}>
          <p data-block-id="y">y</p>
          <div data-container-id="t" data-table="">
            <div data-table-scroll="">
              <table>
                <tbody>
                  <tr>
                    <td data-cell="r1:c1">
                      <div data-cell-body="">
                        <p data-block-id="a">a</p>
                      </div>
                    </td>
                    <td data-cell="r1:c2">
                      <div data-cell-body="">
                        <p />
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td data-cell="r2:c1">
                      <div data-cell-body="">
                        <p />
                      </div>
                    </td>
                    <td data-cell="r2:c2">
                      <div data-cell-body="">
                        <p data-block-id="b1">b1</p>
                        <p data-block-id="b2">b2</p>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <p data-block-id="x">x</p>
          <RichTextBlockControls
            rootRef={rootRef}
            getDoc={() => tableDoc}
            activeBlockId="x"
            menuOpen={false}
            onMenuOpenChange={() => {}}
            onInsertBelow={() => {}}
            onAction={() => {}}
            onTurnInto={() => {}}
            onInsertDivider={() => {}}
            onReorder={() => {}}
            {...props}
          />
        </div>
      </I18nProvider>
    );
  }
  // y 0..20; table 20..120 (rows 20..70 / 70..120, columns 0..100 / 100..200); x 120..140.
  function layout(container: HTMLElement) {
    const q = (s: string) => container.querySelector(s)!;
    place(q('[data-block-id="y"]'), 0, 20);
    place(q('[data-container-id="t"]'), 20, 100);
    place(q('[data-table-scroll]'), 20, 100);
    place(q('[data-cell="r1:c1"]'), 20, 50, 0, 100);
    place(q('[data-cell="r1:c2"]'), 20, 50, 100, 100);
    place(q('[data-cell="r2:c1"]'), 70, 50, 0, 100);
    place(q('[data-cell="r2:c2"]'), 70, 50, 100, 100);
    place(q('[data-block-id="a"]'), 25, 20, 4, 92);
    place(q('[data-block-id="b1"]'), 75, 20, 104, 92);
    place(q('[data-block-id="b2"]'), 95, 20, 104, 92);
    place(q('[data-block-id="x"]'), 120, 20);
  }
  const cellEl = (container: HTMLElement, key: string) =>
    container.querySelector(`[data-cell="${key}"]`)!;
  function drag(container: HTMLElement, fromY: number, toY: number, toX = 0) {
    const gutter = container.querySelector('[contenteditable="false"]') as HTMLElement;
    fireEvent.pointerDown(gutter, { clientX: 0, clientY: fromY, button: 0, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 0, clientY: fromY + 10 });
    fireEvent.pointerMove(document, { clientX: toX, clientY: toY });
  }

  it('drops a paragraph into cell B2 (before its first block), outlining the cell', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness onReorder={onReorder} />);
    layout(container);
    drag(container, 130, 78, 150);
    expect(cellEl(container, 'r2:c2').className).toContain('dropTarget');
    expect(container.querySelector('[data-table]')!.className).not.toContain('dropTarget');
    fireEvent.pointerUp(document, { clientX: 150, clientY: 78 });
    expect(onReorder).toHaveBeenCalledWith('x', 3, 't', 'r2:c2');
    expect(cellEl(container, 'r2:c2').className).not.toContain('dropTarget');
  });

  it('drops between two blocks inside a cell', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness onReorder={onReorder} />);
    layout(container);
    drag(container, 130, 100, 150);
    fireEvent.pointerUp(document, { clientX: 150, clientY: 100 });
    expect(onReorder).toHaveBeenCalledWith('x', 4, 't', 'r2:c2');
  });

  it('drops into an empty cell (at the table end, in that cell)', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness activeBlockId="y" onReorder={onReorder} />);
    layout(container);
    drag(container, 10, 40, 150);
    fireEvent.pointerUp(document, { clientX: 150, clientY: 40 });
    expect(onReorder).toHaveBeenCalledWith('y', 5, 't', 'r1:c2');
  });

  it('drags a block out of a cell to top level, the table being one row', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness activeBlockId="b1" onReorder={onReorder} />);
    layout(container);
    // Pointer travels down the gutter (left of the cells), past the table.
    drag(container, 85, 135, -150);
    fireEvent.pointerUp(document, { clientX: -150, clientY: 135 });
    expect(onReorder).toHaveBeenCalledWith('b1', 6, undefined, undefined);
    drag(container, 85, 5, -150); // above the table: before y
    fireEvent.pointerUp(document, { clientX: -150, clientY: 5 });
    expect(onReorder).toHaveBeenLastCalledWith('b1', 0, undefined, undefined);
  });

  it('cells scrolled out of the table region are no drop target', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness onReorder={onReorder} />);
    layout(container);
    // Scrolled sideways: the region shows x 100..200 only; column 1 sits out of view.
    place(container.querySelector('[data-table-scroll]')!, 20, 100, 100, 100);
    place(cellEl(container, 'r1:c1'), 20, 50, -100, 100);
    place(cellEl(container, 'r2:c1'), 70, 50, -100, 100);
    drag(container, 130, 40, -50); // over the hidden A1, left of the region
    for (const td of container.querySelectorAll('[data-cell]'))
      expect(td.className).not.toContain('dropTarget');
    fireEvent.pointerUp(document, { clientX: -50, clientY: 40 });
    expect(onReorder).toHaveBeenCalledWith('x', 1, undefined, undefined);
  });

  it('a table dragged over a cell is refused (own slot, no cell outline)', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness activeBlockId="t" onReorder={onReorder} />);
    layout(container);
    drag(container, 30, 100, 150);
    for (const td of container.querySelectorAll('[data-cell]'))
      expect(td.className).not.toContain('dropTarget');
    fireEvent.pointerUp(document, { clientX: 150, clientY: 100 });
    expect(onReorder).toHaveBeenCalledWith('t', 1, undefined, undefined);
  });

  it('drags a whole table below the next block as one unit', () => {
    const onReorder = vi.fn();
    const { container } = render(<TableHarness activeBlockId="t" onReorder={onReorder} />);
    layout(container);
    drag(container, 30, 200);
    expect(container.querySelector('[data-table]')!.className).toContain('blockLifted');
    fireEvent.pointerUp(document, { clientX: 0, clientY: 200 });
    expect(onReorder).toHaveBeenCalledWith('t', 6, undefined, undefined);
  });
});
