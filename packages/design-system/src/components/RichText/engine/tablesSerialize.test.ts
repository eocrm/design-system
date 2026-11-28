// @vitest-environment jsdom
import { toHtml } from './toHtml';
import { toMarkdown } from './toMarkdown';
import { fromHtml } from './fromHtml';
import { fromMarkdown } from './fromMarkdown';
import { mdToHtml } from './mdToHtml';
import { createBlock } from './model';
import {
  MAX_TABLE_CELLS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  degradeContainers,
  gridIds,
  resolveTree,
} from './containers';
import { addColumn, addRow } from './table';
import type { Block, BlockType, RichDoc } from './model';

const b = (type: BlockType, id: string, parent?: string, cell?: string, text = id): Block =>
  createBlock(type, text, { id, parent, cell });
const p = (id: string, cell: string, text = id, parent = 't') =>
  b('paragraph', id, parent, cell, text);
const table = (id: string, rows: string[], cols: string[], extra: Partial<Block> = {}): Block => ({
  ...createBlock('table', '', { id }),
  rowIds: rows,
  colIds: cols,
  ...extra,
});
const doc = (...blocks: Block[]): RichDoc => ({ blocks });
const text = (x: Block) => x.inlines.map((r) => r.text).join('');

// Parsers mint fresh ids: compare structure with parents mapped to the parent's
// index and cells to [row, column] indexes in their table.
const shape = (d: RichDoc) => {
  const at = new Map(d.blocks.map((x, i) => [x.id, i]));
  const byId = new Map(d.blocks.map((x) => [x.id, x]));
  return d.blocks.map((x) => {
    const t = x.parent !== undefined ? byId.get(x.parent) : undefined;
    const [r, c] = x.cell?.split(':') ?? [];
    return {
      type: x.type,
      text: x.type === 'table' ? '' : text(x),
      ...(x.parent !== undefined ? { parent: at.get(x.parent) } : {}),
      ...(t?.type === 'table' ? { cell: [t.rowIds!.indexOf(r), t.colIds!.indexOf(c)] } : {}),
      ...(x.type === 'table'
        ? { rows: x.rowIds!.length, cols: x.colIds!.length, headerRow: x.headerRow === true }
        : {}),
      ...(x.depth ? { depth: x.depth } : {}),
    };
  });
};
/** Cell texts of the first table, row-major: each cell's blocks' texts joined by '/'. */
const grid = (d: RichDoc): string[][] => {
  const t = d.blocks.find((x) => x.type === 'table')!;
  return t.rowIds!.map((r) =>
    t.colIds!.map((c) =>
      d.blocks
        .filter((x) => x.parent === t.id && x.cell === `${r}:${c}`)
        .map(text)
        .join('/'),
    ),
  );
};

const T22 = doc(
  table('t', ['r1', 'r2'], ['c1', 'c2'], { headerRow: true }),
  p('a', 'r1:c1', 'Name'),
  p('b', 'r1:c2', 'Qty'),
  p('c', 'r2:c1', 'Apples'),
  p('d', 'r2:c2', '3'),
);

describe('toHtml — tables', () => {
  it('emits thead with scoped th for the header row and inline-only plain cells', () => {
    expect(toHtml(T22)).toBe(
      '<table data-table><thead><tr><th scope="col">Name</th><th scope="col">Qty</th></tr></thead>' +
        '<tbody><tr><td>Apples</td><td>3</td></tr></tbody></table>',
    );
  });
  it('emits a colgroup from valid colWidths only', () => {
    const d = doc(
      table('t', ['r'], ['c1', 'c2', 'c3'], {
        colWidths: { c1: 0.25, c2: Number.NaN, c3: 'x' as unknown as number },
      }),
    );
    expect(toHtml(d)).toBe(
      // Missing / invalid widths share the remainder equally.
      '<table data-table><colgroup><col style="width:25%"><col style="width:37.5%"><col style="width:37.5%"></colgroup>' +
        '<tbody><tr><td></td><td></td><td></td></tr></tbody></table>',
    );
    const none = doc(table('t', ['r'], ['c'], { colWidths: { c: -1 } }));
    expect(toHtml(none)).not.toContain('colgroup');
  });
  it('keeps rich cell content as block HTML and groups cells row-major whatever the flat order', () => {
    const d = doc(
      table('t', ['r1', 'r2'], ['c1']),
      p('z', 'r2:c1', 'second'),
      b('bullet_item', 'l1', 't', 'r1:c1', 'one'),
      b('bullet_item', 'l2', 't', 'r1:c1', 'two'),
    );
    expect(toHtml(d)).toBe(
      '<table data-table><tbody><tr><td><ul><li>one</li><li>two</li></ul></td></tr>' +
        '<tr><td>second</td></tr></tbody></table>',
    );
  });
  it('reads malformed grids tolerantly: stale cells hidden, duplicate ids once, no cell = first cell', () => {
    const d = doc(
      table('t', ['r', 'r'], ['c', 'c', 'd']),
      p('gone', 'x:c'),
      b('paragraph', 'nocell', 't', undefined, 'first'),
      p('e', 'r:d'),
    );
    // A stale cell (its row / column was deleted) is hidden, as rendered.
    expect(toHtml(d)).toBe(
      '<table data-table><tbody><tr><td>first</td><td>e</td></tr></tbody></table>',
    );
  });
  it('a table with no rows or columns emits nothing (its content is stale, as rendered)', () => {
    const d = doc(b('paragraph', 'x'), table('t', [], ['c']), p('a', ':c'), b('paragraph', 'y'));
    expect(toHtml(d)).toBe('<p>x</p><p>y</p>');
    expect(toMarkdown(d)).toBe('x\n\ny');
    expect(toHtml(doc({ ...table('t', [], []), rowIds: 'bad' as unknown as string[] }))).toBe('');
  });
  it('escapes cell text and drops unsafe links', () => {
    const d = doc(table('t', ['r'], ['c']), {
      ...p('a', 'r:c'),
      inlines: [{ text: '<b>', marks: [{ type: 'link', href: 'javascript:alert(1)' }] }],
    });
    expect(toHtml(d)).toBe('<table data-table><tbody><tr><td>&lt;b&gt;</td></tr></tbody></table>');
  });
});

describe('fromHtml — table import', () => {
  it('round-trips toHtml output (header row, widths, rich cells)', () => {
    const d = doc(
      table('t', ['r1', 'r2'], ['c1', 'c2'], {
        headerRow: true,
        colWidths: { c1: 0.25, c2: 0.75 },
      }),
      p('a', 'r1:c1', 'H1'),
      p('b', 'r1:c2', 'H2'),
      b('bullet_item', 'l1', 't', 'r2:c1', 'one'),
      b('paragraph', 'l2', 't', 'r2:c1', 'after'),
      p('d', 'r2:c2', ''),
      b('paragraph', 'x'),
    );
    const back = fromHtml(toHtml(d));
    expect(shape(back)).toEqual(shape(d));
    const t = back.blocks[0];
    expect(Object.values(t.colWidths!)).toEqual([0.25, 0.75]);
  });
  it('drops nothing of the old table-tag drop list besides colgroup', () => {
    const d = fromHtml('<p>a</p><table><tr><td>t</td></tr></table><p>b</p>');
    expect(d.blocks.map((x) => x.type)).toEqual(['paragraph', 'table', 'paragraph', 'paragraph']);
    expect(grid(d)).toEqual([['t']]);
  });
  it('imports a Google Sheets clipboard table (wrapper element, colgroup px widths, no header)', () => {
    const html =
      '<meta charset="utf-8"><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}--></style>' +
      '<table xmlns="http://www.w3.org/1999/xhtml" cellspacing="0" cellpadding="0" dir="ltr" border="1" style="table-layout:fixed;font-size:10pt">' +
      '<colgroup><col width="100"/><col width="300"/></colgroup><tbody>' +
      '<tr style="height:21px;"><td style="overflow:hidden;padding:2px 3px" data-sheets-value="{&quot;1&quot;:2,&quot;2&quot;:&quot;Name&quot;}">Name</td>' +
      '<td style="font-weight:bold;">Qty</td></tr>' +
      '<tr style="height:21px;"><td>Apples</td><td data-sheets-value="{&quot;1&quot;:3,&quot;3&quot;:3}">3</td></tr>' +
      '</tbody></table></google-sheets-html-origin>';
    const d = fromHtml(html);
    expect(d.blocks[0].type).toBe('table');
    expect(d.blocks[0].headerRow).toBeUndefined();
    expect(Object.values(d.blocks[0].colWidths!)).toEqual([0.25, 0.75]);
    expect(grid(d)).toEqual([
      ['Name', 'Qty'],
      ['Apples', '3'],
    ]);
    const qty = d.blocks.find((x) => text(x) === 'Qty')!;
    expect(qty.inlines[0].marks).toEqual([{ type: 'bold' }]);
  });
  it('imports a Google Docs clipboard table (font-weight:normal <b> wrapper, cell paragraphs)', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1a2b"><div dir="ltr" style="margin-left:0pt;" align="left">' +
      '<table style="border:none;border-collapse:collapse;"><colgroup><col width="301" /><col width="301" /></colgroup><tbody>' +
      '<tr style="height:0pt"><td style="border-left:solid #000000 1pt;padding:5pt"><p dir="ltr" style="line-height:1.2"><span style="font-weight:700;">Head</span></p></td>' +
      '<td><p dir="ltr"><span style="font-weight:400;">Two</span></p></td></tr>' +
      '<tr><td><p dir="ltr"><a href="https://example.com"><span>link</span></a></p><p dir="ltr"><span>more</span></p></td><td><br></td></tr>' +
      '</tbody></table></div></b>';
    const d = fromHtml(html);
    expect(d.blocks[0].type).toBe('table');
    expect(grid(d)).toEqual([
      ['Head', 'Two'],
      ['link/more', ''],
    ]);
    const head = d.blocks.find((x) => text(x) === 'Head')!;
    expect(head.inlines[0].marks).toEqual([{ type: 'bold' }]);
    const two = d.blocks.find((x) => text(x) === 'Two')!;
    expect(two.inlines[0].marks).toEqual([]); // the wrapper <b> is not bold
    const link = d.blocks.find((x) => text(x) === 'link')!;
    expect(link.inlines[0].marks).toEqual([{ type: 'link', href: 'https://example.com' }]);
    expect(Object.values(d.blocks[0].colWidths!)).toEqual([0.5, 0.5]);
  });
  it('imports a Word clipboard table (td width + pt style, MsoNormal paragraphs, o:p)', () => {
    const html =
      '<table class=MsoTableGrid border=1 cellspacing=0 cellpadding=0 style="border-collapse:collapse;border:none">' +
      '<tr><td width=200 valign=top style="width:150pt;border:solid windowtext 1.0pt"><p class=MsoNormal><b>H1<o:p></o:p></b></p></td>' +
      '<td width=400 valign=top style="width:300pt"><p class=MsoNormal><b>H2</b><o:p></o:p></p></td></tr>' +
      '<tr><td width=200 style="width:150pt"><p class=MsoNormal>x<o:p></o:p></p></td><td width=400 style="width:300pt"><p class=MsoNormal><o:p>&nbsp;</o:p></p></td></tr>' +
      '</table>';
    const d = fromHtml(html);
    expect(d.blocks[0].type).toBe('table');
    const w = Object.values(d.blocks[0].colWidths!);
    expect(w[0]).toBeCloseTo(1 / 3);
    expect(w[1]).toBeCloseTo(2 / 3);
    expect(grid(d)[0]).toEqual(['H1', 'H2']);
    expect(grid(d)[1][0]).toBe('x');
  });
  it('a first row of <th> or a <thead> sets headerRow; a plain first row does not', () => {
    expect(
      fromHtml('<table><tr><th>a</th><th>b</th></tr><tr><td>c</td><td>d</td></tr></table>')
        .blocks[0].headerRow,
    ).toBe(true);
    expect(
      fromHtml(
        '<table><thead><tr><td>a</td></tr></thead><tbody><tr><td>c</td></tr></tbody></table>',
      ).blocks[0].headerRow,
    ).toBe(true);
    expect(
      fromHtml('<table><tr><th>a</th><td>b</td></tr></table>').blocks[0].headerRow,
    ).toBeUndefined();
  });
  it('reads thead before tbody before tfoot and keeps a caption as a paragraph before the table', () => {
    const d = fromHtml(
      '<table><caption>Cap</caption><tfoot><tr><td>f</td></tr></tfoot><tbody><tr><td>b</td></tr></tbody><thead><tr><th>h</th></tr></thead></table>',
    );
    expect(d.blocks.slice(0, 2).map((x) => x.type)).toEqual(['paragraph', 'table']);
    expect(text(d.blocks[0])).toBe('Cap');
    expect(grid(d)).toEqual([['h'], ['b'], ['f']]);
  });
  it('expands colspan / rowspan into empty cells (merged cells are not modelled)', () => {
    const d = fromHtml(
      '<table><tr><td colspan="2">a</td></tr><tr><td rowspan="2">b</td><td>c</td></tr><tr><td>d</td></tr><tr><td rowspan="9">e</td><td colspan="0">f</td></tr></table>',
    );
    expect(grid(d)).toEqual([
      ['a', ''],
      ['b', 'c'],
      ['', 'd'],
      ['e', 'f'],
    ]);
    // Every cell holds at least one block (well-formed import).
    const t = d.blocks[0];
    for (const r of t.rowIds!)
      for (const c of t.colIds!)
        expect(d.blocks.some((x) => x.parent === t.id && x.cell === `${r}:${c}`)).toBe(true);
  });
  it('caps a hostile colspan', () => {
    const d = fromHtml('<table><tr><td colspan="100000">a</td></tr></table>');
    expect(d.blocks[0].colIds!.length).toBeLessThanOrEqual(64);
  });
  it('flattens a table nested in a cell to paragraphs (one per row, cells space-joined)', () => {
    const d = fromHtml(
      '<table><tr><td>x<table><tr><td>1</td><td><b>2</b></td></tr><tr><td>3</td><td>4</td></tr></table></td></tr></table>',
    );
    expect(d.blocks.filter((x) => x.type === 'table')).toHaveLength(1);
    expect(grid(d)).toEqual([['x/1 2/3 4']]);
    // Also below a container inside the cell.
    const deep = fromHtml(
      '<table><tr><td><aside><table><tr><td>q</td></tr></table></aside></td></tr></table>',
    );
    expect(deep.blocks.filter((x) => x.type === 'table')).toHaveLength(1);
    expect(deep.blocks.map((x) => x.type)).toEqual(['table', 'callout', 'paragraph']);
    expect(text(deep.blocks[2])).toBe('q');
  });
  it('images in cells become attachments in cells; unsafe image / link targets are dropped', () => {
    const d = fromHtml(
      '<table><tr><td><img src="https://x.test/a.png" alt="A"></td><td><img src="javascript:1"><a href="javascript:alert(1)">t</a></td></tr></table>',
    );
    const img = d.blocks.find((x) => x.type === 'attachment')!;
    expect(img).toMatchObject({ parent: d.blocks[0].id, src: 'https://x.test/a.png', alt: 'A' });
    expect(img.cell).toBe(`${d.blocks[0].rowIds![0]}:${d.blocks[0].colIds![0]}`);
    expect(d.blocks.filter((x) => x.type === 'attachment')).toHaveLength(1);
    expect(d.blocks.find((x) => text(x) === 't')!.inlines[0].marks).toEqual([]);
  });
  it('ignores invalid / mixed widths', () => {
    const bad = [
      '<table><colgroup><col width="abc"><col width="10"></colgroup><tr><td>a</td><td>b</td></tr></table>',
      '<table><tr><td width="-5">a</td><td width="5">b</td></tr></table>',
      '<table><tr><td width="50%">a</td><td width="100">b</td></tr></table>',
      `<table><tr><td width="${'9'.repeat(400)}">a</td><td width="1">b</td></tr></table>`,
      '<table><tr><td width="10">a</td><td>b</td></tr></table>',
    ];
    for (const html of bad) expect(fromHtml(html).blocks[0].colWidths).toBeUndefined();
  });
  it('reads a table inside a toggle with the right parents, and an empty table not at all', () => {
    const d = fromHtml('<details><summary>S</summary><table><tr><td>a</td></tr></table></details>');
    expect(shape(d)).toEqual([
      { type: 'toggle', text: 'S' },
      { type: 'table', text: '', parent: 0, rows: 1, cols: 1, headerRow: false },
      { type: 'paragraph', text: 'a', parent: 1, cell: [0, 0] },
    ]);
    expect(fromHtml('<p>x</p><table></table>').blocks.map((x) => x.type)).toEqual(['paragraph']);
  });
  it("imports the editor's own table markup (not as a toggle)", () => {
    const d = fromHtml(
      '<div data-container-id="t1" data-table><div role="region" aria-label="Table" tabindex="0"><table><tbody><tr><td data-cell="r:c"><p data-block-id="x">v</p></td></tr></tbody></table></div></div>',
    );
    expect(d.blocks.map((x) => x.type)).toEqual(['table', 'paragraph']);
    expect(grid(d)).toEqual([['v']]);
  });
  it('a table under the container depth cap is lifted, text kept', () => {
    const html =
      '<aside>'.repeat(20) + '<table><tr><td>deep</td></tr></table>' + '</aside>'.repeat(20);
    const d = fromHtml(html);
    expect(d.blocks.some((x) => text(x) === 'deep')).toBe(true);
  });
});

describe('Markdown — tables', () => {
  it('writes a GFM pipe table when the header row is on and every cell is a plain paragraph', () => {
    const d = doc(
      table('t', ['r1', 'r2'], ['c1', 'c2'], { headerRow: true }),
      p('a', 'r1:c1', 'Name'),
      p('b', 'r1:c2', 'a|b'),
      { ...p('c', 'r2:c1'), inlines: [{ text: 'x|y', marks: [{ type: 'code' }] }] },
      p('d', 'r2:c2', ''),
    );
    expect(toMarkdown(d)).toBe('| Name | a\\|b |\n| --- | --- |\n| `x\\|y` |  |');
    const back = fromMarkdown(toMarkdown(d));
    expect(shape(back)).toEqual(shape(d));
    expect(back.blocks[3].inlines[0]).toEqual({ text: 'x|y', marks: [{ type: 'code' }] });
  });
  it('a cell with a `\\` before a `|` (code keeps it verbatim) takes the raw table and round-trips', () => {
    const code = { text: 'x\\|y', marks: [{ type: 'code' as const }] };
    const d = doc(
      table('t', ['r1'], ['c1', 'c2'], { headerRow: true }),
      { ...p('a', 'r1:c1'), inlines: [code] },
      p('b', 'r1:c2', 'z'),
    );
    const md = toMarkdown(d);
    expect(md).toContain('<table data-table>');
    const back = fromMarkdown(md);
    expect(shape(back)).toEqual(shape(d));
    expect(back.blocks[1].inlines).toEqual([code]);
  });
  it('writes raw HTML for a header-less or rich table, and both import back', () => {
    const plain = doc(table('t', ['r'], ['c1', 'c2']), p('a', 'r:c1'), p('b', 'r:c2'));
    expect(toMarkdown(plain)).toBe(toHtml(plain));
    expect(shape(fromMarkdown(toMarkdown(plain)))).toEqual(shape(plain));
    const rich = doc(
      b('paragraph', 'before'),
      table('t', ['r1', 'r2'], ['c'], { headerRow: true }),
      p('h', 'r1:c'),
      b('bullet_item', 'l', 't', 'r2:c', 'item'),
      b('code_block', 'k', 't', 'r2:c', '```\n\n</table>\n  x'),
      b('paragraph', 'after'),
    );
    const md = toMarkdown(rich);
    expect(md).toContain('<table data-table>');
    expect(shape(fromMarkdown(md))).toEqual(shape(rich));
  });
  it('a cell code line opening with ``` / ~~~ survives the raw-table round trip', () => {
    for (const code of ['a\n```\n\nb', '```js\nx\n\ny\n```', 'a\n~~~\nb', 'a\n  ```x\nb']) {
      const d = doc(
        table('t', ['r'], ['c']),
        b('code_block', 'k', 't', 'r:c', code),
        b('paragraph', 'after'),
      );
      const md = toMarkdown(d);
      expect(md).not.toMatch(/^\s*(```|~~~)/m);
      const back = fromMarkdown(md);
      expect(shape(back)).toEqual(shape(d));
      expect(back.blocks.map(text)).toEqual(['', code, 'after']);
    }
  });
  it('keeps a raw table inside a callout', () => {
    const d = doc(
      { ...createBlock('callout', '', { id: 'k' }), tone: 'info' },
      { ...table('t', ['r'], ['c']), parent: 'k' },
      p('a', 'r:c'),
    );
    expect(shape(fromMarkdown(toMarkdown(d)))).toEqual(shape(d));
  });
});

describe('mdToHtml — tables', () => {
  it('converts a GFM table (alignment ignored, rows padded / truncated to the header)', () => {
    expect(mdToHtml('| a | *b* |\n|:--|--:|\n| 1 |\n| 2 | 3 | 4 |\nafter\n\nnext')).toBe(
      '<table><thead><tr><th>a</th><th><em>b</em></th></tr></thead><tbody>' +
        '<tr><td>1</td><td></td></tr><tr><td>2</td><td>3</td></tr><tr><td>after</td><td></td></tr></tbody></table><p>next</p>',
    );
    expect(mdToHtml('a | b\n--- | ---')).toBe(
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody></tbody></table>',
    );
  });
  it('needs a matching delimiter row with a pipe', () => {
    expect(mdToHtml('a | b\nc | d')).toBe('<p>a | b c | d</p>');
    expect(mdToHtml('a\n---')).toBe('<p>a</p><hr>');
    expect(mdToHtml('| a | b |\n| --- |')).toBe('<p>| a | b | | --- |</p>');
  });
  it('passes a raw <table> block through, ending at its matching close', () => {
    expect(
      mdToHtml('<table><tr><td><table><tr><td>i</td></tr></table></td></tr></table>tail\n\n*x*'),
    ).toBe(
      '<table><tr><td><table><tr><td>i</td></tr></table></td></tr></table><p>tail</p><p><em>x</em></p>',
    );
    // Unterminated: ends at the first blank line (CommonMark type 6), closed for the parser.
    expect(mdToHtml('<table>\n<tr><td>a</td></tr>\n\n<tr><td>b</td></tr>')).toBe(
      '<table>\n<tr><td>a</td></tr></table><p>&lt;tr&gt;&lt;td&gt;b&lt;/td&gt;&lt;/tr&gt;</p>',
    );
  });
  it('escapes tags a raw table could use to swallow what follows', () => {
    const html = mdToHtml(
      '<table><tr><td><plaintext><!--<script>x</script></td></tr></table>\n\nafter',
    );
    expect(html).not.toMatch(/<(plaintext|script|!--)/i);
    const d = fromMarkdown('<table><tr><td><plaintext></td></tr></table>\n\nafter');
    expect(d.blocks.map(text)).toContain('after');
  });
  it('a <table> inside a fenced code block stays code', () => {
    expect(mdToHtml('```\n<table>\n```')).toBe('<pre><code>&lt;table&gt;</code></pre>');
  });
  it('an unclosed <table> does not pair with a </table> inside a later fence', () => {
    const html = mdToHtml('<table>…\n\n# Heading\n\ntext\n\n```html\n</table>\n```');
    expect(html).toBe(
      '<table>…</table><h1>Heading</h1><p>text</p><pre><code class="language-html">&lt;/table&gt;</code></pre>',
    );
  });
  it('a raw table interrupts a paragraph', () => {
    expect(mdToHtml('para\n<table><tr><td>a</td></tr></table>')).toBe(
      '<p>para</p><table><tr><td>a</td></tr></table>',
    );
  });
});

const timed = <T>(f: () => T): T => {
  const t0 = performance.now();
  const r = f();
  expect(performance.now() - t0).toBeLessThan(500);
  return r;
};
const cellCount = (d: RichDoc) =>
  d.blocks
    .filter((x) => x.type === 'table')
    .reduce((n, t) => n + t.rowIds!.length * t.colIds!.length, 0);
const allText = (d: RichDoc) => d.blocks.map(text).join(' ');

describe('table size caps', () => {
  it('gridIds enumerates at most the caps', () => {
    const ids = (n: number, p: string) => Array.from({ length: n }, (_, k) => `${p}${k}`);
    const g = gridIds(table('t', ids(10000, 'r'), ids(10000, 'c')));
    expect(g.cols.length).toBe(MAX_TABLE_COLS);
    expect(g.rows.length * g.cols.length).toBeLessThanOrEqual(MAX_TABLE_CELLS);
    expect(gridIds(table('t', ids(5000, 'r'), ['c'])).rows.length).toBe(MAX_TABLE_ROWS);
  });
  it('a hostile stored grid serializes a bounded number of cells, fast', () => {
    const ids = (n: number, p: string) => Array.from({ length: n }, (_, k) => `${p}${k}`);
    const d = doc(table('t', ids(10000, 'r'), ids(10000, 'c')));
    const html = timed(() => toHtml(d));
    expect(html.split('<td>').length - 1).toBeLessThanOrEqual(MAX_TABLE_CELLS);
    const md = timed(() => toMarkdown({ blocks: [{ ...d.blocks[0], headerRow: true }] }));
    expect(md.split('\n').length).toBeLessThanOrEqual(MAX_TABLE_ROWS + 1);
  });
  it('rowspan staircase stays bounded and keeps every cell text', () => {
    const html =
      '<table>' +
      Array.from({ length: 150 }, (_, k) => `<tr><td rowspan=999>w${k}</td></tr>`).join('') +
      '</table>';
    const d = timed(() => fromHtml(html));
    expect(cellCount(d)).toBeLessThanOrEqual(MAX_TABLE_CELLS);
    expect(d.blocks[0].colIds!.length).toBeLessThanOrEqual(MAX_TABLE_COLS);
    for (let k = 0; k < 150; k += 1) expect(allText(d)).toMatch(new RegExp(`\\bw${k}\\b`));
  });
  it('a wide colspan row over many empty rows stays bounded', () => {
    const html =
      '<table><tr>' +
      '<td colspan=64>x</td>'.repeat(20) +
      '</tr>' +
      '<tr></tr>'.repeat(200) +
      '</table>';
    const d = timed(() => fromHtml(html));
    expect(cellCount(d)).toBeLessThanOrEqual(MAX_TABLE_CELLS);
    expect(d.blocks.length).toBeLessThan(MAX_TABLE_CELLS + 50);
    expect(allText(d).match(/x/g)).toHaveLength(20); // overflow cells appended, not lost
  });
  it('overflow columns append to the last kept cell; overflow rows become paragraphs after the table', () => {
    const wide =
      '<table><tr>' +
      Array.from({ length: 130 }, (_, k) => `<td>c${k}</td>`).join('') +
      '</tr></table>';
    const d = fromHtml(wide);
    expect(d.blocks[0].colIds).toHaveLength(MAX_TABLE_COLS);
    expect(grid(d)[0][MAX_TABLE_COLS - 1]).toBe('c127 c128 c129');
    const tall =
      '<table>' +
      Array.from({ length: MAX_TABLE_ROWS + 3 }, (_, k) => `<tr><td>r${k}</td></tr>`).join('') +
      '</table><p>end</p>';
    const t = timed(() => fromHtml(tall));
    expect(t.blocks[0].rowIds).toHaveLength(MAX_TABLE_ROWS);
    expect(t.blocks.slice(-4).map(text)).toEqual([
      `r${MAX_TABLE_ROWS}`,
      `r${MAX_TABLE_ROWS + 1}`,
      `r${MAX_TABLE_ROWS + 2}`,
      'end',
    ]);
    expect(t.blocks.slice(-4).every((x) => x.parent === undefined)).toBe(true);
  });
  it('a 300 × 300 GFM table stays bounded, text kept', () => {
    const row = (r: number) =>
      '|' + Array.from({ length: 300 }, (_, c) => ` ${r}_${c} `).join('|') + '|';
    const md = [
      row(0),
      '|' + ' --- |'.repeat(300),
      ...Array.from({ length: 299 }, (_, r) => row(r + 1)),
    ].join('\n');
    const html = timed(() => mdToHtml(md));
    expect(html.split('<td>').length - 1 + html.split('<th>').length - 1).toBeLessThanOrEqual(
      MAX_TABLE_CELLS,
    );
    // ~720 KB of real text: jsdom's own parse is linear in it, so not timed here.
    const d = fromMarkdown(md);
    expect(cellCount(d)).toBeLessThanOrEqual(MAX_TABLE_CELLS);
    const all = allText(d);
    for (const probe of ['0_0', '0_299', '150_150', '299_299']) expect(all).toContain(probe);
  });
});

it('a tiny GFM table with a 300-cell header and short rows does not pad to 90,000 cells', () => {
  const md = ['|' + ' a |'.repeat(300), '|' + '-|'.repeat(300), ...Array(299).fill('x')].join('\n');
  expect(md.length).toBeLessThan(3000);
  const d = timed(() => fromMarkdown(md));
  expect(cellCount(d)).toBeLessThanOrEqual(MAX_TABLE_CELLS);
  expect(d.blocks.length).toBeLessThan(MAX_TABLE_CELLS + 300);
});

describe('fix round 1 — raw tables, widths, inline flattening', () => {
  it('<table-of-contents> is not a raw table opener', () => {
    const d = fromMarkdown('<table-of-contents>\n\n# Title\n\npara');
    expect(d.blocks.map((x) => [x.type, text(x)])).toContainEqual(['heading', 'Title']);
    expect(d.blocks.map(text)).toContain('para');
  });
  it('an unterminated raw table ends at the first blank line', () => {
    const d = fromMarkdown('<table><tr><td>a\n\n# Title\n\npara');
    expect(d.blocks.map((x) => [x.type, text(x)])).toContainEqual(['heading', 'Title']);
    expect(d.blocks.map(text)).toContain('para');
    expect(grid(d)).toEqual([['a']]);
  });
  it('imported widths are rounded to 4 decimals: a fixed point after one save', () => {
    for (const ws of [
      [1 / 3, 2 / 3],
      [1 / 7, 1 / 7, 5 / 7],
    ]) {
      const cols = ws.map((_, k) => `c${k}`);
      const d = doc(
        table('t', ['r'], cols, { colWidths: Object.fromEntries(cols.map((c, k) => [c, ws[k]])) }),
      );
      const once = fromHtml(toHtml(d));
      const twice = fromHtml(toHtml(once));
      expect(Object.values(twice.blocks[0].colWidths!)).toEqual(
        Object.values(once.blocks[0].colWidths!),
      );
      for (const v of Object.values(once.blocks[0].colWidths!))
        expect(v).toBe(Math.round(v * 1e4) / 1e4);
    }
  });
  it('partial colWidths keep their widths through HTML', () => {
    const d = doc(table('t', ['r'], ['a', 'b'], { colWidths: { a: 0.5 } }));
    expect(toHtml(d)).toContain('<col style="width:50%"><col style="width:50%">');
    expect(Object.values(fromHtml(toHtml(d)).blocks[0].colWidths!)).toEqual([0.5, 0.5]);
  });
  it('a table in an inline context flattens with separators between cells and rows', () => {
    const d = fromHtml(
      '<ul><li>item<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>tail</li></ul>',
    );
    expect(d.blocks.map(text)).toEqual(['item', 'a b', 'c', 'tail']);
  });
});

describe('fix round 2 — cost and no text loss past the caps', () => {
  const ids = (n: number, pre: string) => Array.from({ length: n }, (_, k) => `${pre}${k}`);
  it('P5: 200k stored row ids and 5,000 cell blocks serialize fast; over-cap rows follow the table', () => {
    const blocks = [
      table('t', ids(200000, 'r'), ['c']),
      ...ids(5000, 'x').map((x, k) => p(x, `r${k}:c`)),
    ];
    const d = doc(...blocks);
    timed(() => resolveTree(d.blocks));
    const html = timed(() => toHtml(d));
    expect(html).toContain('<p>x4999</p>');
    expect(html.split('<td>').length - 1).toBe(MAX_TABLE_ROWS); // the row cap is the contract
    timed(() => toMarkdown(d));
  });
  it('P6: a stored 3000 × 1 table keeps every paragraph through degrade, Markdown and HTML', () => {
    const d = doc(
      table('t', ids(3000, 'r'), ['c']),
      ...ids(3000, 'x').map((x, k) => p(x, `r${k}:c`)),
    );
    const flat = degradeContainers(d, {});
    expect(flat.blocks.map(text)).toEqual(ids(3000, 'x'));
    expect(flat.blocks.every((x) => x.parent === undefined && x.cell === undefined)).toBe(true);
    expect(toMarkdown(d)).toContain('x2999');
    expect(
      toMarkdown({ blocks: [{ ...d.blocks[0], headerRow: true }, ...d.blocks.slice(1)] }),
    ).toContain('x2999');
    expect(toHtml(d)).toContain('x2999');
  });
  // Rows r0 … r2999 exist; MAX_TABLE_ROWS of them are in the grid, the rest over-cap.
  const big = (...cells: [string, string][]) =>
    doc(table('t', ids(3000, 'r'), ['c']), ...cells.map(([x, c]) => p(x, c)));
  it('degrade drops stale content and keeps over-cap content after the cells, row-major', () => {
    const d = big(['a', 'r0:c'], ['late', 'r2500:c'], ['gone', 'x:c'], ['early', 'r2100:c']);
    const out = degradeContainers(d, {}).blocks.map(text);
    expect(out.slice(0, 2)).toEqual(['a', '']); // r0, then r1's empty paragraph …
    expect(out.slice(-2)).toEqual(['early', 'late']);
    expect(out).not.toContain('gone');
  });
  it('HTML and Markdown (raw and GFM) drop stale content and keep over-cap content after the table, row-major', () => {
    const d = big(['a', 'r0:c'], ['late', 'r2500:c'], ['gone', 'x:c'], ['early', 'r2100:c']);
    const html = toHtml(d);
    expect(html).not.toContain('gone');
    expect(html.endsWith('</table><p>early</p><p>late</p>')).toBe(true);
    const md = toMarkdown(d);
    expect(md).not.toContain('gone');
    expect(md.endsWith('</table>\n\nearly\n\nlate')).toBe(true);
    expect(fromMarkdown(md).blocks.slice(-2).map(text)).toEqual(['early', 'late']);
    const gfm = toMarkdown({ blocks: [{ ...d.blocks[0], headerRow: true }, ...d.blocks.slice(1)] });
    expect(gfm.endsWith('|\n\nearly\n\nlate')).toBe(true);
  });
  it('addRow / addColumn refuse past the caps', () => {
    const tall = doc(table('t', ids(MAX_TABLE_ROWS, 'r'), ['c']));
    expect(addRow(tall, 't', 'r0', 'below').doc).toBe(tall);
    const wide = doc(table('t', ['r'], ids(MAX_TABLE_COLS, 'c')));
    expect(addColumn(wide, 't', 'c0', 'right').doc).toBe(wide);
    const full = doc(table('t', ids(100, 'r'), ids(100, 'c')));
    expect(MAX_TABLE_CELLS).toBe(100 * 100); // this fixture is exactly at the cell cap
    expect(addRow(full, 't', 'r0', 'below').doc).toBe(full);
    expect(addColumn(full, 't', 'c0', 'right').doc).toBe(full);
    const ok = doc(table('t', ['r'], ['c']));
    expect(addRow(ok, 't', 'r', 'below').doc).not.toBe(ok);
  });
  it('P7: an unclosed raw table before a closed one with a blank line inside', () => {
    const md =
      '<table><tr><td>a\n\n<table>\n<tr><td>b</td></tr>\n\n<tr><td>c</td></tr>\n</table>\n\nafter';
    const d = timed(() => fromMarkdown(md));
    const tables = d.blocks.filter((x) => x.type === 'table');
    expect(tables).toHaveLength(2);
    expect(grid({ blocks: d.blocks.slice(d.blocks.indexOf(tables[1])) })).toEqual([['b'], ['c']]);
    expect(d.blocks.map(text)).toContain('after');
    expect(d.blocks.map(text).join(' ')).not.toMatch(/[<>]/);
  });
  it('many unclosed raw tables stay linear', () => {
    timed(() => mdToHtml('<table>\n\n'.repeat(20000)));
  });
});
