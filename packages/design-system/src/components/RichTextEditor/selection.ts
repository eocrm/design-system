// selection.ts — map between the contentEditable DOM and model positions. All
// functions take the editable root element; block elements carry `data-block-id`.
import type { Point, Range } from '../RichText/engine/model';

/** Selector + predicate for atomic inline widgets (renderLink / renderMention
 *  substitutions): contentEditable=false nodes whose display text may differ from
 *  the `data-len` MODEL length they represent. */
const ATOMIC_WIDGET_SELECTOR = '[data-rich-link],[data-rich-mention]';
function isAtomicWidget(el: HTMLElement): boolean {
  return el.hasAttribute('data-rich-link') || el.hasAttribute('data-rich-mention');
}

/** The MODEL length an atomic widget (`[data-rich-link]` / `[data-rich-mention]`)
 *  represents. Falls back to its display-text length if `data-len` is
 *  missing/non-numeric (so a malformed widget degrades gracefully instead of
 *  poisoning the offset math with NaN). */
function widgetLen(w: HTMLElement): number {
  const n = Number(w.dataset.len);
  return Number.isFinite(n) ? n : (w.textContent?.length ?? 0);
}

function blockElementFor(root: HTMLElement, node: Node): HTMLElement | null {
  let el: Node | null = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
  while (el && el !== root) {
    if (el instanceof HTMLElement && el.hasAttribute('data-block-id')) return el;
    el = el.parentNode;
  }
  return null;
}

/**
 * A void block element (`<figure data-block-id>`), or null. The `data-block-id`
 * guard is load-bearing: callers rely on it to safely read the id. In editable
 * mode renderDoc emits `<figure>` ONLY for void blocks — `attachment`, `linkCard`,
 * `embed` and `divider` (`<figure><hr/></figure>`) — and always stamps `data-block-id`, so
 * every `data-block-id` figure in the editor is a void. Callers here only do
 * caret/void mapping, which is type-agnostic; attachment-only UI (resize,
 * Configure, upload state) gates on the MODEL block's `type === 'attachment'`.
 */
function figureBlock(node: Node | null | undefined): HTMLElement | null {
  return node instanceof HTMLElement &&
    node.tagName === 'FIGURE' &&
    node.hasAttribute('data-block-id')
    ? node
    : null;
}

/** The first/last VISIBLE block element at or inside a non-block child node — the
 *  node itself when it IS a block, else its first/last `[data-block-id]`
 *  descendant (a `<ul>`/`<ol>` wrapper holds `<li>` items; a callout/toggle
 *  wrapper holds its children). Blocks in a closed toggle body (`[hidden]`) are
 *  skipped, so a caret never lands in hidden content. Null for text/absent nodes. */
export function blockWithin(node: Node | undefined, which: 'first' | 'last'): HTMLElement | null {
  if (!(node instanceof HTMLElement) || node.closest('[hidden]')) return null;
  if (node.hasAttribute('data-block-id')) return node;
  const all = Array.from(node.querySelectorAll<HTMLElement>('[data-block-id]')).filter(
    (b) => !b.closest('[hidden]'),
  );
  return all.length > 0 ? all[which === 'first' ? 0 : all.length - 1] : null;
}

/** True when `el` is a block element nested inside `blockEl` (a list item's
 *  sublist item) rather than `blockEl`'s own content. */
const isNestedBlock = (blockEl: HTMLElement, el: HTMLElement) =>
  el !== blockEl && el.hasAttribute('data-block-id');

/** The innermost block element containing `el` (itself included), or null. */
const ownerBlock = (el: Element) => el.closest('[data-block-id]');

/** An empty container element's virtual paragraph (a callout's own `<p>`, one
 *  in a toggle's body, or one in a table cell's `[data-cell-body]`) — a `<p>`
 *  with no `data-block-id` — or null. */
export function virtualParagraphOf(box: Element): Element | null {
  return box.querySelector(
    ':scope > p:not([data-block-id]), :scope > div > p:not([data-block-id])',
  );
}

/** An empty container (or, `cell` set, an empty cell of table `id`) holding a virtual paragraph. */
export interface EmptyBox {
  id: string;
  cell?: string;
}

/**
 * The empty container — or empty table cell — whose virtual paragraph (`<p>`
 * with no `data-block-id`, rendered only in the editor) holds the DOM point
 * `node`, or null. Such a point has no model position — `pointFromDom` returns
 * null for it — so the editor materialises the first child (of the container,
 * or in the cell) when the user types there.
 */
export function emptyContainerAt(root: HTMLElement, node: Node): EmptyBox | null {
  const el = node instanceof Element ? node : node.parentElement;
  if (!el || blockElementFor(root, node)) return null;
  // The nearest container or cell: a callout inside a cell is its own box.
  const near = el.closest<HTMLElement>('[data-container-id], [data-cell]');
  if (!near || !root.contains(near)) return null;
  const virtual = virtualParagraphOf(near);
  if (!virtual || !virtual.parentNode!.contains(node)) return null;
  const cell = near.getAttribute('data-cell');
  if (cell === null) return { id: near.getAttribute('data-container-id')! };
  const table = near.closest('[data-container-id]')?.getAttribute('data-container-id');
  return table ? { id: table, cell } : null;
}

/** The table cell element (`[data-cell]`) holding DOM `node`, or null (over-cap blocks are in none). */
export function cellElementAt(root: HTMLElement, node: Node | null): HTMLElement | null {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  const cell = el?.closest<HTMLElement>('[data-cell]') ?? null;
  return cell && root.contains(cell) ? cell : null;
}

/**
 * Whether a collapsed caret at DOM `(node, offset)` sits on the first (`up`) /
 * last (`down`) visual line of `blockEl`, measured from its client rects; when
 * they can't be measured (no layout, an empty line), the block's text edge
 * decides: offset 0 for `up`, its end for `down`.
 */
export function caretOnEdgeLine(
  blockEl: HTMLElement,
  node: Node,
  offset: number,
  dir: 'up' | 'down',
): boolean {
  const r = blockEl.ownerDocument.createRange();
  let rect: DOMRect | undefined;
  try {
    r.setStart(node, offset);
    r.collapse(true);
    rect = r.getClientRects()[0];
  } catch {
    // jsdom has no Range layout — fall back to the text edge.
  }
  if (!rect || !rect.height) {
    const at = offsetWithinBlock(blockEl, node, offset);
    return dir === 'up'
      ? at === 0
      : at === offsetWithinBlock(blockEl, blockEl, blockEl.childNodes.length);
  }
  const box = blockEl.getBoundingClientRect();
  return dir === 'up' ? rect.top - box.top < rect.height : box.bottom - rect.bottom < rect.height;
}

/**
 * Character offset within `blockEl` of the DOM position `(node, offset)`. Works
 * for both text-node boundaries (offset = char index) and element-node
 * boundaries (offset = child index, e.g. a caret at an inline-element edge,
 * after a `<br>`, or a word/line selection) — the browser Selection API
 * produces both. Measured as the length of the text between the block start and
 * the point via a DOM Range, which counts only character data (so `<br>`,
 * empty blocks, and nested mark spans are all handled correctly).
 *
 * Atomic widgets (`[data-rich-link]` / `[data-rich-mention]`) are corrected for:
 * such a widget renders DISPLAY text (e.g. "#1 Task") but represents `data-len`
 * MODEL chars (e.g. the URL it links). `range.toString()` counts the display
 * text, so for every widget that lies fully before the range end we add
 * `data-len - displayLength`. When a block contains no atomic widget the
 * correction loop runs zero times, so this is an exact no-op for ordinary content.
 */
function offsetWithinBlock(blockEl: HTMLElement, node: Node, offset: number): number {
  const doc = blockEl.ownerDocument;
  const range = doc.createRange();
  range.setStart(blockEl, 0);
  try {
    range.setEnd(node, offset);
  } catch {
    return 0; // node not inside blockEl (shouldn't happen) → block start
  }
  let len = range.toString().length;
  // Fully passed iff the range end is at/after the point just past `el`.
  const passed = (el: HTMLElement) => {
    const after = doc.createRange();
    after.setStartAfter(el);
    after.collapse(true);
    return range.compareBoundaryPoints(Range.END_TO_END, after) >= 0;
  };
  // Own text only: a nested block (a list item's sublist) the range passes over
  // is not part of this block's model text.
  for (const nb of blockEl.querySelectorAll<HTMLElement>('[data-block-id]')) {
    if (ownerBlock(nb.parentElement!) === blockEl && passed(nb)) len -= nb.textContent?.length ?? 0;
  }
  for (const w of blockEl.querySelectorAll<HTMLElement>(ATOMIC_WIDGET_SELECTOR)) {
    if (ownerBlock(w) !== blockEl) continue; // a nested block's widget — subtracted above
    // The widget's display text is included in `len` iff our range end is at or
    // past the point immediately AFTER the widget. Compare our range's END
    // boundary against a collapsed range positioned just after the widget:
    // compareBoundaryPoints(END_TO_END, afterW) returns where our END sits
    // relative to afterW's (collapsed) boundary — >= 0 means our end is at/after
    // the point just past the widget, so the whole widget falls within
    // [blockStart, (node,offset)] and we replace its display length with data-len.
    // (END_TO_END, not END_TO_START: the latter compares against afterW's START
    // and mis-classifies the exact-boundary case in jsdom.)
    if (passed(w)) {
      const declared = widgetLen(w);
      const shown = w.textContent?.length ?? 0;
      len += declared - shown;
    }
  }
  return len;
}

/**
 * Map a DOM `(node, offset)` to a model `Point`, or `null` if outside any block.
 *
 * @param root - The contentEditable root element.
 * @param node - The DOM node from a `Selection` or `Range` boundary.
 * @param offset - Character offset within `node` (for text nodes) or child index
 *   (for element nodes, as the browser Selection API may return).
 * @returns The model `Point`, or `null` when `node` is not inside a block
 *   element with a `data-block-id` attribute.
 */
export function pointFromDom(root: HTMLElement, node: Node, offset: number): Point | null {
  const blockEl = blockElementFor(root, node);
  // Container-level caret (between blocks — on the root, a list wrapper or a
  // callout/toggle wrapper): if it sits at the boundary of a void figure, resolve
  // to that void's {id, 0}. (A void can't host an interior caret, so the browser
  // anchors the selection on the element around it.)
  if (!blockEl && node instanceof HTMLElement) {
    const kids = node.childNodes; // element Selection offsets count ALL child nodes
    // Prefer the figure just AFTER the caret (caret-before-next-node), else the
    // one just before it. `kids[-1]` (offset 0) is undefined → figureBlock null.
    const fig = figureBlock(kids[offset]) ?? figureBlock(kids[offset - 1]);
    if (fig) return { blockId: fig.getAttribute('data-block-id')!, offset: 0 };
  }
  if (blockEl) {
    // A void figure block has no text — its only position is offset 0. (A caret on a
    // figure descendant ascends to the figure via blockElementFor.)
    if (blockEl.tagName === 'FIGURE') {
      return { blockId: blockEl.getAttribute('data-block-id')!, offset: 0 };
    }
    return {
      blockId: blockEl.getAttribute('data-block-id')!,
      offset: offsetWithinBlock(blockEl, node, offset),
    };
  }
  // Container-level caret: an element inside the editor with no block ancestor —
  // the root, a <ul>/<ol> list wrapper, a callout/toggle wrapper or toggle body,
  // or a toggle's chevron wrapper. Clicks on a wrapper's padding and arrow keys
  // past a container edge land here; the point maps to the nearest child block
  // edge, never to the container (a callout has no text). It also happens when
  // the block the selection lived in is removed from the DOM — e.g. a controlled
  // external value replacement (parent setDoc(emptyDoc())) swaps the block
  // elements, and the DOM collapses the live selection boundary to (container,
  // childIndex). Resolve to the start of the next block, else the end of the
  // previous one. Returning null here would make readSelection null, and the
  // beforeinput handler would cede the keystroke to the browser — which then
  // mutates the contentEditable DOM outside the model (raw text over the
  // re-rendered content, onChange stalled). See #321. An empty container's
  // virtual paragraph has no model position (see emptyContainerAt) — the editor
  // handles typing there itself.
  if (node instanceof HTMLElement && (node === root || root.contains(node))) {
    if (emptyContainerAt(root, node)) return null;
    const kids = node.childNodes;
    for (let i = offset; i < kids.length; i += 1) {
      const next = blockWithin(kids[i], 'first');
      if (next) return { blockId: next.getAttribute('data-block-id')!, offset: 0 };
    }
    for (let i = offset - 1; i >= 0; i -= 1) {
      const prev = blockWithin(kids[i], 'last');
      if (prev) {
        return {
          blockId: prev.getAttribute('data-block-id')!,
          // A figure's only position is 0; else the widget-corrected own length.
          offset: figureBlock(prev) ? 0 : offsetWithinBlock(prev, prev, prev.childNodes.length),
        };
      }
    }
  }
  return null;
}

/**
 * Map a model `Point` to a DOM `{ node, offset }` inside the editable root.
 *
 * @param root - The contentEditable root element.
 * @param point - The model position to locate in the DOM.
 * @returns `{ node, offset }` suitable for `Range.setStart`/`setEnd`, or `null`
 *   when the block is not found in the DOM (e.g. after an async re-render).
 */
export function pointToDom(root: HTMLElement, point: Point): { node: Node; offset: number } | null {
  const blockEl = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(point.blockId)}"]`);
  if (!blockEl) return null;
  // Void figure: the caret can't go inside — return a position just before it in
  // its parent (the editable root), so the browser shows an edge caret.
  if (blockEl.tagName === 'FIGURE') {
    const parent = blockEl.parentNode!;
    const index = Array.prototype.indexOf.call(parent.childNodes, blockEl);
    return { node: parent, offset: index };
  }
  // Walk TEXT nodes and atomic widgets (`[data-rich-link]` / `[data-rich-mention]`),
  // accumulating model length: text → its char length, widget → `data-len` (NOT its
  // display text; we never descend into a widget). A widget is contenteditable=false,
  // so the caret can only sit adjacent to it — when `remaining` lands at a widget we
  // return a point in the widget's PARENT at the widget's child index (before)
  // or +1 (after), never inside it. With no widgets present this behaves exactly
  // like the previous text-only TreeWalker (FILTER_SKIP descends into mark spans).
  const walker = blockEl.ownerDocument.createTreeWalker(
    blockEl,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    {
      acceptNode(n) {
        // A nested child block (a list item's sublist) isn't this block's text.
        if (n instanceof HTMLElement && isNestedBlock(blockEl, n)) return NodeFilter.FILTER_REJECT;
        if (n instanceof HTMLElement && isAtomicWidget(n)) return NodeFilter.FILTER_ACCEPT; // the widget itself, atomic
        // Reject the widget's contents so the walk treats it as one opaque unit
        // (a TreeWalker descends into an ACCEPTED element, so we must REJECT its
        // descendants — REJECT skips the node AND its subtree, unlike SKIP).
        let p: Node | null = n.parentNode;
        while (p && p !== blockEl) {
          if (p instanceof HTMLElement && isAtomicWidget(p)) return NodeFilter.FILTER_REJECT;
          p = p.parentNode;
        }
        if (n.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_SKIP; // descend into ordinary inline elements
      },
    },
  );
  let remaining = point.offset;
  let last: Text | null = null;
  let n = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n as Text;
      const len = t.textContent?.length ?? 0;
      if (remaining <= len) return { node: t, offset: remaining };
      remaining -= len;
      last = t;
    } else {
      const w = n as HTMLElement;
      const parent = w.parentNode!;
      const index = Array.prototype.indexOf.call(parent.childNodes, w);
      const declared = widgetLen(w);
      // At the widget's leading edge → caret just before it.
      if (remaining <= 0) return { node: parent, offset: index };
      // Inside the widget's model span (incl. its trailing edge) → caret after it.
      if (remaining <= declared) return { node: parent, offset: index + 1 };
      remaining -= declared;
      last = null; // can't anchor a leftover offset to a non-text widget
    }
    n = walker.nextNode();
  }
  if (last) return { node: last, offset: last.textContent?.length ?? 0 };
  return { node: blockEl, offset: 0 }; // empty block (only a <br>)
}

/**
 * Read the current DOM selection as a model `Range`, or `null` if not inside `root`.
 *
 * @param root - The contentEditable root element.
 * @returns The model `Range`, or `null` when the selection is outside the root
 *   or the document has no selection.
 */
export function readSelection(root: HTMLElement): Range | null {
  const sel = root.ownerDocument.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !sel.focusNode) return null;
  if (!root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return null;
  const anchor = pointFromDom(root, sel.anchorNode, sel.anchorOffset);
  const focus = pointFromDom(root, sel.focusNode, sel.focusOffset);
  return anchor && focus ? { anchor, focus } : null;
}

/**
 * Set the DOM selection from a model `Range`.
 *
 * @param root - The contentEditable root element.
 * @param range - The model range to restore. When anchor === focus, sets a
 *   collapsed caret; otherwise extends the selection directionally.
 */
export function writeSelection(root: HTMLElement, range: Range): void {
  const sel = root.ownerDocument.getSelection();
  if (!sel) return;
  const a = pointToDom(root, range.anchor);
  const f = pointToDom(root, range.focus);
  if (!a || !f) return;
  const domRange = root.ownerDocument.createRange();
  domRange.setStart(a.node, a.offset);
  domRange.setEnd(a.node, a.offset);
  sel.removeAllRanges();
  sel.addRange(domRange);
  try {
    sel.extend(f.node, f.offset);
  } catch {
    // some environments (jsdom) have a partial Selection — collapsed caret is fine
  }
}

/** A viewport rect (subset of DOMRect) used to anchor floating UI to a selection. */
export type Rect = { top: number; left: number; height: number; width: number };

/**
 * The viewport rect to anchor floating UI (the link editor) to the current DOM
 * selection. Prefers the selection's own rect; when that's degenerate — a collapsed
 * caret in an EMPTY block returns an all-zero rect — it falls back to the caret's
 * BLOCK element (the active line), so an anchored popover opens beside that line.
 * Only if there's no block (caret directly in root) does it fall back to `root`.
 * (The old root fallback used the editor's full height, which dropped the link
 * popover below the whole document — visible via `toolbar="auto"` + Link on an
 * empty composer.)
 */
export function selectionRect(root: HTMLElement): Rect {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null;
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    let r: DOMRect | null = null;
    try {
      r = range.getBoundingClientRect();
    } catch {
      // jsdom does not implement Range.getBoundingClientRect — fall through.
    }
    if (r && (r.width || r.height || r.top || r.left)) {
      return { top: r.top, left: r.left, width: r.width, height: r.height };
    }
    // Degenerate selection rect (e.g. collapsed caret in an empty block). Anchor to
    // the caret's block element (the active line), not the whole editor.
    const blockEl = blockElementFor(root, range.startContainer);
    if (blockEl) {
      const b = blockEl.getBoundingClientRect();
      return { top: b.top, left: b.left, width: b.width, height: b.height };
    }
  }
  const rr = root.getBoundingClientRect();
  return { top: rr.top, left: rr.left, width: 0, height: rr.height };
}

/**
 * The viewport rect of a MODEL range, re-derived from the DOM live. Unlike
 * `selectionRect` (which reads the window selection), this is independent of the
 * current selection — so a popover that has stolen focus (the link editor) can
 * still track its original anchor line on scroll by re-measuring on each
 * reposition. Returns null when the range can't be mapped to the DOM. Falls back
 * to the anchor's block element (the active line) when the range rect is
 * degenerate (a collapsed caret in an empty block).
 */
export function rangeRect(root: HTMLElement, range: Range): Rect | null {
  const a = pointToDom(root, range.anchor);
  const f = pointToDom(root, range.focus);
  if (!a || !f) return null;
  // Order the two boundary points by document position before building the DOM
  // range. A backward (right-to-left) model selection has its anchor AFTER its
  // focus; feeding setStart(anchor)/setEnd(focus) straight through would not throw —
  // the DOM clamps end-before-start to a COLLAPSED range, which measures as a zero
  // rect and would wrongly degrade to the block fallback below. Pick start = the
  // earlier point so the span rect is correct regardless of selection direction.
  const startFirst =
    a.node === f.node
      ? a.offset <= f.offset
      : !!(a.node.compareDocumentPosition(f.node) & Node.DOCUMENT_POSITION_FOLLOWING);
  const [s, e] = startFirst ? [a, f] : [f, a];
  const domRange = root.ownerDocument.createRange();
  try {
    domRange.setStart(s.node, s.offset);
    domRange.setEnd(e.node, e.offset);
  } catch {
    return null;
  }
  let r: DOMRect | null = null;
  try {
    r = domRange.getBoundingClientRect();
  } catch {
    // jsdom does not implement Range.getBoundingClientRect — fall through.
  }
  if (r && (r.width || r.height || r.top || r.left)) {
    return { top: r.top, left: r.left, width: r.width, height: r.height };
  }
  const blockEl = blockElementFor(root, a.node);
  if (blockEl) {
    const b = blockEl.getBoundingClientRect();
    return { top: b.top, left: b.left, width: b.width, height: b.height };
  }
  return null;
}

/**
 * Which side of a void block's figure the native caret sits on, or null when it
 * isn't beside/inside that figure. `inside` = the caret is WITHIN the
 * `contentEditable=false` figure, where browsers fire no `beforeinput` (the
 * editor must handle keys itself); otherwise it's a container-level caret next
 * to the figure (e.g. where writeSelection parks it), which edits normally.
 */
export function voidCaretSide(
  root: HTMLElement,
  blockId: string,
): { side: 'before' | 'after'; inside: boolean } | null {
  const sel = root.ownerDocument.getSelection();
  const fig = figureBlock(
    root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`),
  );
  const node = sel?.anchorNode;
  if (!sel || !node || !fig) return null;
  if (fig.contains(node)) {
    // "Before" only at the very start of the figure: offset 0 on a node that is
    // the first descendant chain of the figure (no content precedes it).
    let before = sel.anchorOffset === 0;
    for (let n: Node | null = node; before && n && n !== fig; n = n.parentNode) {
      if (n.previousSibling) before = false;
    }
    return { side: before ? 'before' : 'after', inside: true };
  }
  const kids = node.childNodes;
  if (kids[sel.anchorOffset] === fig) return { side: 'before', inside: false };
  if (kids[sel.anchorOffset - 1] === fig) return { side: 'after', inside: false };
  return null;
}

/**
 * A block's OWN text as rendered in the DOM, in MODEL offsets: nested child
 * blocks (a list item's sublist) are skipped and each atomic widget counts as
 * `data-len` placeholder chars. Null when the block isn't rendered. Diffing two
 * snapshots of it locates what an IME composition changed.
 */
export function blockOwnText(root: HTMLElement, blockId: string): string | null {
  const el = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
  if (!el) return null;
  const walk = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent ?? '';
    if (!(n instanceof HTMLElement)) return '';
    if (isNestedBlock(el, n)) return '';
    if (isAtomicWidget(n)) return '\uFFFC'.repeat(widgetLen(n));
    return Array.from(n.childNodes, walk).join('');
  };
  return walk(el);
}
