// containers.fuzz.test.ts — seeded property test over the engine / editor commands
// on random well-formed docs with nested callouts, toggles and tables. After EVERY
// op: stored `parent` = `resolveTree`'s effective parent, each container's
// descendants are contiguous, no callout / table holds text, the caret points at
// a real block, text is only lost by ops that delete (cut loses exactly its
// copy), every table child's `cell` names a live cell (and nothing else carries
// one), every table's row / column ids are unique and no child sits in a stale
// cell, no table sits inside a table, and no block gains text from another
// table cell (each generated cell's text uses its own tag character).
import type { Block, BlockType, Point, Range, RichDoc } from '../RichText/engine/model';
import { createBlock } from '../RichText/engine/model';
import {
  deleteRange,
  insertFragment,
  insertText,
  mergeBlockBackward,
  setBlockType,
  splitBlock,
} from '../RichText/engine/transforms';
import { insertAttachmentBlock } from '../RichText/engine/attachment';
import {
  degradeContainers,
  gridCells,
  isContainer,
  outermostTable,
  resolveTree,
} from '../RichText/engine/containers';
import {
  addColumn,
  addRow,
  createTable,
  deleteColumn,
  deleteRow,
  deleteTable,
  toggleHeaderRow,
} from '../RichText/engine/table';
import { moveBlockUnit, moveBlockUnitToIndex } from '../RichText/engine/blockUnit';
import { blockLength } from '../RichText/engine/position';
import { runsText } from '../RichText/engine/inlines';
import { applyInput } from './input';
import {
  cutSlice,
  runContainerBackspace,
  runExitContainer,
  runInsertDivider,
  runUnwrap,
  runWrap,
  selectionSlice,
} from './commands';

const SEQUENCES = 500;
const OPS = 30;

// mulberry32: tiny deterministic PRNG.
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = ReturnType<typeof prng>;
const int = (r: Rand, n: number) => Math.floor(r() * n);
const pick = <T>(r: Rand, xs: readonly T[]): T => xs[int(r, xs.length)];

let gen = 0;
const word = (r: Rand) => 'abcdefgh'.slice(0, int(r, 6));

// Cell tag characters: every generated table cell's text is made of its own tag,
// so a block gaining another cell's tag means text merged across cells.
let tags = 0;
const TAG0 = 0x4e00;
const isTag = (c: string) => c.charCodeAt(0) >= TAG0;

/**
 * A random well-formed run of blocks at `parent` (in table cell `cell`),
 * `depth` containers deep; `tag` (inside a cell) is that cell's text character.
 */
function randomBlocks(
  r: Rand,
  parent: string | undefined,
  depth: number,
  n: number,
  cell?: string,
  tag?: string,
): Block[] {
  const out: Block[] = [];
  const text = () => (tag ? tag.repeat(1 + int(r, 3)) : word(r));
  for (let i = 0; i < n; i += 1) {
    // Tables only outside any cell (`tag` set = somewhere inside a cell).
    const kind = int(r, depth >= 4 ? 7 : tag ? 10 : 11);
    const id = `g${(gen += 1)}`;
    const at = { id, parent, cell };
    if (kind === 0) out.push(createBlock('heading', text(), { ...at, level: 2 }));
    else if (kind === 1) out.push(createBlock('bullet_item', text(), { ...at, depth: int(r, 2) }));
    else if (kind === 2) out.push(createBlock('code_block', text(), at));
    else if (kind === 3) out.push(createBlock(pick(r, ['divider', 'attachment'] as const), '', at));
    else if (kind === 7 || kind === 8) {
      out.push(createBlock('callout', '', at));
      out.push(...randomBlocks(r, id, depth + 1, 1 + int(r, 3), undefined, tag));
    } else if (kind === 9) {
      out.push(createBlock('toggle', text(), at));
      out.push(...randomBlocks(r, id, depth + 1, int(r, 3), undefined, tag));
    } else if (kind === 10) {
      const rowIds = Array.from({ length: 2 + int(r, 2) }, (_, k) => `${id}r${k}`);
      const colIds = Array.from({ length: 2 + int(r, 2) }, (_, k) => `${id}c${k}`);
      out.push({ ...createBlock('table', '', at), rowIds, colIds });
      for (const c of gridCells({ ...createBlock('table'), rowIds, colIds })) {
        const t = String.fromCharCode(TAG0 + (tags += 1));
        out.push(...randomBlocks(r, id, depth + 1, 1 + int(r, 2), c, t));
      }
    } else out.push(createBlock('paragraph', text(), at));
  }
  return out;
}

const randomDoc = (r: Rand): RichDoc => ({ blocks: randomBlocks(r, undefined, 0, 2 + int(r, 6)) });

function randomPoint(r: Rand, doc: RichDoc): Point {
  const b = pick(r, doc.blocks);
  return { blockId: b.id, offset: int(r, blockLength(b) + 1) };
}
const caretAt = (p: Point): Range => ({ anchor: p, focus: p });

/** Character counts of all text in the doc (order-free: moves reorder). */
function chars(doc: RichDoc | string): Map<string, number> {
  const s =
    typeof doc === 'string' ? doc : doc.blocks.map((b) => runsText(b.inlines ?? [])).join('');
  const m = new Map<string, number>();
  for (const c of s) m.set(c, (m.get(c) ?? 0) + 1);
  return m;
}
const sameChars = (a: Map<string, number>, b: Map<string, number>) =>
  a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

/** Every violated invariant, as text (empty = fine). */
function violations(doc: RichDoc, selection: Range): string[] {
  const out: string[] = [];
  const { parent } = resolveTree(doc.blocks);
  const ids = new Set<string>();
  const tree = resolveTree(doc.blocks);
  doc.blocks.forEach((b, i) => {
    if (ids.has(b.id)) out.push(`duplicate id ${b.id}`);
    ids.add(b.id);
    if (b.parent !== parent[i])
      out.push(`#${i} ${b.id} stored parent ${b.parent} ≠ effective ${parent[i]}`);
    if ((b.type === 'callout' || b.type === 'table') && runsText(b.inlines ?? []) !== '')
      out.push(`${b.type} ${b.id} holds text`);
    // Only a table's direct child carries a cell, and it names a live one.
    if (b.cell !== tree.cell[i])
      out.push(`#${i} ${b.id} cell ${b.cell} ≠ effective ${tree.cell[i]}`);
    if (tree.hidden[i]) out.push(`#${i} ${b.id} hidden`);
    if (b.type === 'table' && outermostTable(doc.blocks, i) !== -1)
      out.push(`table ${b.id} inside a table`);
    // The rendered grid: stored ids unique (so every cell key is), and no child
    // names a cell outside it.
    if (b.type === 'table') {
      for (const ids of [b.rowIds ?? [], b.colIds ?? []])
        if (new Set(ids).size !== ids.length) out.push(`table ${b.id} repeats a row / column id`);
      const live = new Set(gridCells(b));
      doc.blocks.forEach((x, k) => {
        if (tree.parent[k] === b.id && x.cell !== undefined && !live.has(x.cell))
          out.push(`table ${b.id} child ${x.id} in stale cell ${x.cell}`);
      });
    }
  });
  // Contiguity by stored parents alone (independent of resolveTree).
  const parentOf = new Map(doc.blocks.map((b) => [b.id, b.parent]));
  doc.blocks.forEach((c, i) => {
    if (!isContainer(c)) return;
    const inside = (b: Block) => {
      for (let p = b.parent, n = 0; p !== undefined && n < 64; p = parentOf.get(p), n += 1)
        if (p === c.id) return true;
      return false;
    };
    let j = i + 1;
    while (j < doc.blocks.length && inside(doc.blocks[j])) j += 1;
    if (doc.blocks.slice(j).some(inside))
      out.push(`container ${c.id}'s descendants not contiguous`);
  });
  for (const p of [selection.anchor, selection.focus])
    if (!ids.has(p.blockId)) out.push(`selection on missing block ${p.blockId}`);
  return out;
}

type Step = {
  name: string;
  doc: RichDoc;
  selection: Range;
  text: 'keep' | 'any' | string;
  /** Text the op brings in from outside the doc (a pasted fragment). */
  pasted?: string;
};

/**
 * Blocks that gained a cell tag that was not in their own body before the op
 * (nor in their children's — a toggle summary absorbs its first body line):
 * text merged across table cells.
 */
function crossCellGains(before: RichDoc, after: RichDoc, pasted = ''): string[] {
  const tree = resolveTree(before.blocks);
  const out: string[] = [];
  const index = new Map(before.blocks.map((b, i) => [b.id, i]));
  for (const b of after.blocks) {
    const i = index.get(b.id);
    if (i === undefined) continue;
    const had = chars(runsText(before.blocks[i].inlines ?? []));
    const gained = [...chars(runsText(b.inlines ?? []))].filter(
      ([c, n]) => isTag(c) && n > (had.get(c) ?? 0),
    );
    if (!gained.length) continue;
    const pool = new Set<string>(pasted);
    before.blocks.forEach((x, k) => {
      if (tree.body[k] === tree.body[i] || tree.parent[k] === b.id)
        for (const c of runsText(x.inlines ?? [])) pool.add(c);
    });
    for (const [c] of gained) if (!pool.has(c)) out.push(`${b.id} gained ${c} from another cell`);
  }
  return out;
}

const TYPES: BlockType[] = [
  'paragraph',
  'heading',
  'bullet_item',
  'checklist_item',
  'code_block',
  'blockquote',
];

/** One random op on `doc`. `text`: 'keep' = no text lost or gained, 'any' = may delete, else = the text added. */
function randomOp(r: Rand, doc: RichDoc, hidden: Set<string>): Step | null {
  const p = randomPoint(r, doc);
  const q = randomPoint(r, doc);
  const range: Range = { anchor: p, focus: q };
  const box = doc.blocks.filter(isContainer);
  const tables = doc.blocks.filter((b) => b.type === 'table');
  const t = tables.length ? pick(r, tables) : undefined;
  const row = () => pick(r, [...(t?.rowIds ?? []), 'nope']);
  const col = () => pick(r, [...(t?.colIds ?? []), 'nope']);
  const step = (name: string, res: { doc: RichDoc; selection: Range } | null, text: Step['text']) =>
    res && { name, doc: res.doc, selection: res.selection, text };
  switch (int(r, 27)) {
    case 0:
      return step(`split ${JSON.stringify(p)}`, splitBlock(doc, p), 'keep');
    case 1:
      return step(
        `enter ${JSON.stringify(p)}`,
        applyInput(doc, caretAt(p), 'insertParagraph', null),
        'keep',
      );
    case 2:
      return step(`merge ${p.blockId}`, mergeBlockBackward(doc, p.blockId), 'keep');
    case 3:
      return step(
        `backspace ${JSON.stringify(p)}`,
        applyInput(doc, caretAt(p), 'deleteContentBackward', null),
        'any',
      );
    case 4:
      return step(`deleteRange ${JSON.stringify(range)}`, deleteRange(doc, range), 'any');
    case 5:
      return step(`insertText ${JSON.stringify(p)}`, insertText(doc, p, 'xy'), 'xy');
    case 6: {
      // Half the time over a selection: deleteRange first, then calloutCaret.
      const over = r() < 0.5;
      const frag = randomDoc(r);
      const ft = frag.blocks.map((b) => runsText(b.inlines ?? [])).join('');
      const res = step(
        `insertFragment ${JSON.stringify(over ? range : p)} ${JSON.stringify(frag)}`,
        insertFragment(doc, over ? range : caretAt(p), frag),
        over ? 'any' : ft,
      );
      return res && { ...res, pasted: ft };
    }
    case 7: {
      const over = r() < 0.5;
      return step(
        `divider ${JSON.stringify(over ? range : p)}`,
        runInsertDivider(doc, over ? range : caretAt(p)),
        over ? 'any' : 'keep',
      );
    }
    case 8: {
      const res = insertAttachmentBlock(doc, p, { name: 'f' });
      return step(`attachment ${JSON.stringify(p)}`, res, 'keep');
    }
    case 9: {
      const type = pick(r, ['callout', 'toggle'] as const);
      return step(`wrap ${type} ${JSON.stringify(range)}`, runWrap(doc, range, type), 'keep');
    }
    case 10:
      return box.length ? step(`unwrap`, runUnwrap(doc, pick(r, box).id), 'keep') : null;
    case 11:
      return box.length ? step(`exit`, runExitContainer(doc, pick(r, box).id), 'keep') : null;
    case 12: {
      const c = caretAt({ blockId: p.blockId, offset: 0 });
      return step(`containerBackspace ${p.blockId}`, runContainerBackspace(doc, c), 'keep');
    }
    case 13:
      return step(
        `move ${p.blockId}`,
        moveBlockUnit(doc, p.blockId, pick(r, [-1, 1] as const)),
        'keep',
      );
    case 14: {
      const target = int(r, doc.blocks.length + 1);
      const into = r() < 0.5 || !box.length ? undefined : pick(r, box);
      // Into a table: a random cell of it (sometimes a missing one, which must be refused).
      const cell = into?.type === 'table' ? pick(r, [...gridCells(into), 'gone:gone']) : undefined;
      return step(
        `moveTo ${p.blockId} ${target} ${into?.id} ${cell}`,
        moveBlockUnitToIndex(doc, p.blockId, target, into?.id, cell),
        'keep',
      );
    }
    case 15: {
      const type = pick(r, TYPES);
      return step(
        `setBlockType ${p.blockId} ${type}`,
        setBlockType(doc, p.blockId, { type, level: 1 }),
        'keep',
      );
    }
    case 16: {
      // The editor leaves a collapsed copy / cut to the browser.
      if (p.blockId === q.blockId && p.offset === q.offset) return null;
      const slice = selectionSlice(doc, range, (id) => hidden.has(id));
      const res = cutSlice(doc, range, slice.whole);
      // Cut loses exactly what it copied.
      return step(`cut ${JSON.stringify(range)}`, res, `-${slice.text.replace(/\n/g, '')}`);
    }
    case 17: {
      const flags = { callout: r() < 0.5, toggle: r() < 0.5, table: r() < 0.5 };
      const d = degradeContainers(doc, flags);
      const selection = caretAt({ blockId: d.blocks[0].id, offset: 0 });
      return { name: `degrade ${JSON.stringify(flags)}`, doc: d, selection, text: 'keep' };
    }
    case 19:
      return step(
        `createTable ${JSON.stringify(p)}`,
        createTable(doc, p, 1 + int(r, 3), 1 + int(r, 3)),
        'keep',
      );
    case 20:
      return t
        ? step(
            `addRow ${t.id}`,
            addRow(doc, t.id, row(), pick(r, ['above', 'below'] as const)),
            'keep',
          )
        : null;
    case 21:
      return t
        ? step(
            `addColumn ${t.id}`,
            addColumn(doc, t.id, col(), pick(r, ['left', 'right'] as const)),
            'keep',
          )
        : null;
    case 22:
      return t ? step(`deleteRow ${t.id}`, deleteRow(doc, t.id, row()), 'any') : null;
    case 23:
      return t ? step(`deleteColumn ${t.id}`, deleteColumn(doc, t.id, col()), 'any') : null;
    case 24:
      return t
        ? step(`toggleHeaderRow ${t.id}`, toggleHeaderRow(doc, t.id, caretAt(p)), 'keep')
        : null;
    case 25:
      return t && r() < 0.3 ? step(`deleteTable ${t.id}`, deleteTable(doc, t.id), 'any') : null;
    default: {
      const res = applyInput(doc, range, 'insertText', 'z');
      return step(`type over ${JSON.stringify(range)}`, res, 'any');
    }
  }
}

describe('container engine — seeded property test', () => {
  it(`${SEQUENCES} random sequences × ${OPS} ops keep every invariant`, () => {
    for (let seed = 1; seed <= SEQUENCES; seed += 1) {
      const r = prng(seed);
      let doc = randomDoc(r);
      expect(violations(doc, caretAt({ blockId: doc.blocks[0].id, offset: 0 }))).toEqual([]);
      const log: string[] = [];
      const hidden = new Set(
        doc.blocks.filter((b) => b.type === 'toggle' && r() < 0.5).map((b) => b.id),
      );
      for (let k = 0; k < OPS; k += 1) {
        const s = randomOp(r, doc, hidden);
        if (!s) continue;
        log.push(s.name);
        const bad = [...violations(s.doc, s.selection), ...crossCellGains(doc, s.doc, s.pasted)];
        const before = chars(doc);
        if (s.text === 'keep' && !sameChars(before, chars(s.doc))) bad.push('text changed');
        if (s.text !== 'keep' && s.text !== 'any') {
          if (s.text.startsWith('-')) {
            const after = chars(s.doc);
            for (const [c, n] of chars(s.text.slice(1))) after.set(c, (after.get(c) ?? 0) + n);
            if (!sameChars(before, after)) bad.push('cut lost other text than it copied');
          } else {
            for (const [c, n] of chars(s.text)) before.set(c, (before.get(c) ?? 0) + n);
            if (!sameChars(before, chars(s.doc))) bad.push('inserted text not exactly added');
          }
        }
        if (bad.length)
          throw new Error(
            `seed ${seed}, op ${k}: ${bad.join('; ')}\nops: ${log.join('\n')}\nbefore: ${JSON.stringify(doc)}\nafter: ${JSON.stringify(s.doc)}`,
          );
        doc = s.doc;
        if (doc.blocks.length > 80) break; // keep each sequence small and fast
      }
    }
  }, 20_000);
});
