import { useRef, useState } from 'react';
import {
  RichTextEditor,
  embedProviders,
  createBlock,
  docFromText,
  fromHtml,
  fromMarkdown,
  toHtml,
  toMarkdown,
  Badge,
  Code,
  Text,
  Stack,
  Cluster,
  Button,
  CodeBlock,
  type RichDoc,
  type LinkPreviewData,
  type RichRange,
  type RichTextEditKind,
  type RichTextSyncStatus,
  type RichTextEditorProps,
  type RichTextSlashMenuOption,
  type RenderLink,
  type RenderMention,
  type LinkPreviewConfig,
  type EmbedsConfig,
} from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';

// A public (non-inlined) image served at a stable relative URL — safeHref allows it,
// so it renders as a real preview. (An imported src/assets SVG would be inlined as a
// data: URL, which safeHref blocks.) BASE_URL keeps it correct on GitHub Pages.
const sampleEmbedSrc = `${import.meta.env.BASE_URL}sample-embed.svg`;

// Mock link-preview resolver: canned metadata after ~800 ms, never the network. One URL
// fails (null) to show the failure path. Images are the local playground asset, as an
// absolute URL because cards keep only absolute http(s) image URLs.
const CANNED: Record<string, LinkPreviewData> = {
  'https://example.com/roadmap': {
    title: 'Product roadmap 2027',
    description: 'What ships next quarter, and why.',
    siteName: 'Example',
    image: new URL(sampleEmbedSrc, window.location.href).href,
  },
  'https://example.com/handbook': {
    title: 'Engineering handbook',
    description: 'How we build, review and release.',
    siteName: 'Example',
  },
};
const FAILING_URL = 'https://example.com/broken';
const mockResolve: LinkPreviewConfig['resolve'] = (url, signal) =>
  new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () =>
        resolve(
          CANNED[url] ??
            (url === FAILING_URL ? null : { title: url, siteName: new URL(url).hostname }),
        ),
      800,
    );
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
const linkPreview: LinkPreviewConfig = { resolve: mockResolve };
const allProviders = [
  embedProviders.youtube,
  embedProviders.vimeo,
  embedProviders.loom,
  embedProviders.figma,
];
const embeds: EmbedsConfig = { providers: allProviders };
const privateEmbeds: EmbedsConfig = { providers: allProviders, privacy: true };
const CARD_EMBED_URLS = [
  'https://example.com/roadmap',
  'https://example.com/handbook',
  'https://example.com/broken (fails)',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://vimeo.com/76979871',
  "https://www.loom.com/share/0123456789abcdef0123456789abcdef (placeholder id — shows Loom's not-found page)",
  'https://www.figma.com/design/abc123/Example',
];

// A consumer-supplied resolver: a link to an in-space task URL renders as a task
// chip; everything else falls back to a normal <a>. Same resolver works in the
// read-only <RichText> viewer and here in the editor (as an atomic chip).
const TASK_RE = /^https?:\/\/app\.eocrm\/task\/(\d+)/i;
const renderLink: RenderLink = ({ href }, fallback) => {
  const m = TASK_RE.exec(href);
  return m ? <Badge tone="purple">#{m[1]} · Ship the gallery</Badge> : fallback;
};

// A consumer-supplied mention resolver: render each @-mention as an interactive
// member chip (here a clickable Badge / popover trigger) instead of the default
// non-interactive span. Composes with renderLink. Render-time only — the model
// still carries the mention mark, so serialization is unchanged.
const openMention = (id: string, label: string) => alert(`Mentioned ${label} (${id})`);
const renderMention: RenderMention = ({ id, label }) => (
  <Badge
    tone="info"
    size="sm"
    role="button"
    tabIndex={0}
    title={`Open ${label}'s profile`}
    onClick={() => openMention(id, label)}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMention(id, label);
      }
    }}
  >
    @{label}
  </Badge>
);

// Each example owns its doc state, so a keystroke re-renders only that example —
// not the whole page (every editor, every code sample, the source view).
type DemoEditorProps = Omit<RichTextEditorProps, 'value' | 'onChange'> & {
  init: () => RichDoc;
};
function DemoEditor({ init, ...props }: DemoEditorProps) {
  const [doc, setDoc] = useState<RichDoc>(init);
  return <RichTextEditor value={doc} onChange={setDoc} {...props} />;
}

const PASTE_MD = `## Rollout plan

The new importer ships behind a **feature flag**. See [the runbook](https://example.com/runbook).

1. Enable it for *internal* tenants
2. Watch the \`import_errors\` dashboard
3. Roll out to everyone

- [x] Write the migration
- [ ] Announce in #releases

> Rollback is one flag flip.

\`\`\`bash
npm run import -- --dry-run
\`\`\`
`;

const WIKI_MD = `# Deploying the billing service

The billing service ships from \`main\` through the **Release** workflow. Read this before your first on-call week.

## Pre-flight

- [x] Rotate the Stripe webhook secret
- [x] Confirm \`BILLING_DB_URL\` points at the replica
- [ ] Announce the window in #ops

> [!WARNING]
> Deploys during the month-end invoice run double-charge customers. Check first:
>
> - [ ] No invoice run is in progress (the billing dashboard is green)
> - [ ] Finance has signed off in #billing-releases

---

## Retry policy

\`\`\`ts
export async function chargeWithRetry(invoice: Invoice, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    const res = await stripe.charge(invoice);
    if (res.ok) return res;
    await sleep(2 ** i * 1000);
  }
  throw new BillingError('charge_failed', invoice.id);
}
\`\`\`

## Find stuck invoices

\`\`\`sql
SELECT id, customer_id, amount_cents
FROM invoices
WHERE status = 'pending'
  AND created_at < now() - interval '2 hours';
\`\`\`

1. Pause the retry worker
2. Re-run the query above
3. Escalate anything older than a day to finance

## Plans compared

<table>
<thead><tr><th>Plan</th><th>Price</th><th>Retries</th><th>Includes</th></tr></thead>
<tbody>
<tr><td>Starter</td><td>€0</td><td>1</td><td><ul data-type="checklist"><li data-checked="true">Card payments</li><li data-checked="false">Invoices</li></ul></td></tr>
<tr><td><strong>Team</strong></td><td>€12 / seat</td><td>3</td><td><ul data-type="checklist"><li data-checked="true">Card payments</li><li data-checked="true">Invoices</li></ul></td></tr>
<tr><td>Enterprise</td><td><a href="https://app.eocrm/deal/4821">Talk to sales</a></td><td>5</td><td><p>Dedicated retry worker:</p><img src="${sampleEmbedSrc}" alt="Retry worker diagram" width="160" height="90"></td></tr>
</tbody>
</table>

## FAQ

<details>
<summary>Why did a charge fail with <code>card_declined</code> twice?</summary>

The retry worker re-sends a declined charge on its normal schedule:

- 1st retry after 2 seconds
- 2nd retry after 4 seconds
- then it gives up and emails the customer

</details>
`;

// A consumer item for the slash menu: drops a link to a CRM record below the caret.
const slashMenu: RichTextSlashMenuOption = {
  items: (defaults) => [
    ...defaults,
    {
      id: 'crm-record',
      group: 'advanced',
      label: 'Link to a CRM record',
      hint: 'Deal #4821 · Northwind renewal',
      keywords: ['deal', 'record', 'crm'],
      run: (api) =>
        api.insertBlocks([
          {
            ...createBlock('paragraph'),
            inlines: [
              { text: 'Related deal: ', marks: [] },
              {
                text: 'Northwind renewal (#4821)',
                marks: [{ type: 'link', href: 'https://app.eocrm/deal/4821' }],
              },
            ],
          },
        ]),
    },
  ],
};

function WikiPageExample() {
  const [doc, setDoc] = useState<RichDoc>(() => fromMarkdown(WIKI_MD));
  return (
    <Stack gap="sm">
      <RichTextEditor
        value={doc}
        onChange={setDoc}
        toolbar
        blockControls
        slashMenu={slashMenu}
        blocks={{ callout: true, toggle: true, table: true }}
      />
      <Text size="sm" tone="muted">
        Markdown → <Code>{toMarkdown(doc).replace(/\n/g, '⏎')}</Code>
      </Text>
    </Stack>
  );
}

function ToolbarExample() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    docFromText('Type here. Select a word and press ⌘B.'),
  );
  return (
    <Stack gap="sm">
      <RichTextEditor value={doc} onChange={setDoc} toolbar placeholder="Write a note…" />
      <Text size="sm" tone="muted">
        Toolbar + shortcuts: ⌘/Ctrl+B bold · I italic · U underline · ⇧X strike
      </Text>
      <Text size="sm" tone="muted">
        HTML → <Code>{toHtml(doc)}</Code>
      </Text>
      <Text size="sm" tone="muted">
        Markdown → <Code>{toMarkdown(doc).replace(/\n/g, '⏎')}</Code>
      </Text>
    </Stack>
  );
}

function SharedEditingExample() {
  const [docs, setDocs] = useState<[RichDoc, RichDoc]>(() => {
    const d = docFromText('Edit me in either editor.');
    return [d, d];
  });
  const [undo, setUndo] = useState<RichDoc[]>([]);
  const [redo, setRedo] = useState<RichDoc[]>([]);
  const [sel, setSel] = useState<[RichRange | null, RichRange | null]>([null, null]);
  const [status, setStatus] = useState<RichTextSyncStatus>('synced');

  const apply = (d: RichDoc) => setDocs([d, d]);
  // onEdit fires right before onChange: group a burst of typing (or deleting) into one undo
  // step, keep 'silent' commits (upload settles) out of the stack.
  const lastEdit = useRef<{ kind: RichTextEditKind; at: number } | null>(null);
  const pendingKind = useRef<RichTextEditKind>('other');
  const onEdit = ({ kind }: { kind: RichTextEditKind }) => {
    pendingKind.current = kind;
  };
  const change = (d: RichDoc) => {
    const kind = pendingKind.current;
    const now = Date.now();
    const prev = lastEdit.current;
    const coalesce =
      kind === 'silent' ||
      (prev !== null && prev.kind === kind && kind !== 'other' && now - prev.at < 600);
    if (!coalesce) setUndo((u) => [...u, docs[0]]);
    if (kind !== 'silent') lastEdit.current = { kind, at: now };
    setRedo([]);
    apply(d);
  };
  const onUndo = () => {
    const prev = undo[undo.length - 1];
    if (!prev) return;
    lastEdit.current = null;
    setUndo(undo.slice(0, -1));
    setRedo([...redo, docs[0]]);
    apply(prev);
  };
  const onRedo = () => {
    const next = redo[redo.length - 1];
    if (!next) return;
    setRedo(redo.slice(0, -1));
    setUndo([...undo, docs[0]]);
    apply(next);
  };
  const setSelAt = (i: 0 | 1) => (r: RichRange | null) =>
    setSel((s) => (i === 0 ? [r, s[1]] : [s[0], r]));

  const people = [
    { id: 'a', name: 'Alice', color: 'var(--color-accent)' },
    { id: 'b', name: 'Bob', color: 'var(--color-success)' },
  ];
  // Unique across reloads and tabs: a client prefix plus a random UUID.
  const createIdA = () => `a-${crypto.randomUUID()}`;
  const createIdB = () => `b-${crypto.randomUUID()}`;

  const shared = {
    history: 'external',
    onUndo,
    onRedo,
    canUndo: undo.length > 0,
    canRedo: redo.length > 0,
    syncStatus: status,
    toolbar: true,
    blockControls: true,
  } as const;
  return (
    <Stack gap="sm">
      <Cluster gap="sm">
        {(['synced', 'connecting', 'offline'] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? 'primary' : 'secondary'}
            onClick={() => setStatus(s)}
          >
            {s}
          </Button>
        ))}
      </Cluster>
      <RichTextEditor
        {...shared}
        value={docs[0]}
        onChange={change}
        onEdit={onEdit}
        createBlockId={createIdA}
        onSelectionChange={setSelAt(0)}
        presence={[{ ...people[1], selection: sel[1] }]}
      />
      <RichTextEditor
        {...shared}
        value={docs[1]}
        onChange={change}
        onEdit={onEdit}
        createBlockId={createIdB}
        onSelectionChange={setSelAt(1)}
        presence={[{ ...people[0], selection: sel[0] }]}
      />
    </Stack>
  );
}

export function RichTextEditorDemo() {
  // Mock uploader: resolve to a local object URL after a short delay (demo only).
  const mockUpload = (file: File) =>
    new Promise<{ url: string; mime: string; name: string }>((resolve) =>
      setTimeout(
        () => resolve({ url: URL.createObjectURL(file), mime: file.type, name: file.name }),
        600,
      ),
    );
  const TEAM = [
    { id: 'u1', label: 'Alice Nguyen', description: 'alice@eocrm.dev' },
    { id: 'u2', label: 'Bob Martinez', description: 'bob@eocrm.dev' },
    { id: 'u3', label: 'Carlos Whitfield', description: 'carlos@eocrm.dev' },
    { id: 'u4', label: 'Dana Lee', description: 'dana@eocrm.dev' },
  ];
  const queryTeam = (q: string) =>
    Promise.resolve(TEAM.filter((m) => m.label.toLowerCase().includes(q.toLowerCase())));

  return (
    <DemoLayout
      name="RichTextEditor"
      componentName="RichTextEditor"
      description="Controlled contentEditable rich-text editor over the in-house engine. Type, Enter/Backspace for structure, ⌘/Ctrl+B/I/U + ⌘/Ctrl+⇧X for marks. Add toolbar for a built-in formatting bar with mark buttons, block-type menu, and list toggles."
      files={getComponentFiles('RichTextEditor')}
    >
      <Example
        title="Editable with toolbar"
        description='The toolbar prop adds a formatting bar above the editor. Keyboard shortcuts and toolbar buttons both work — select text to format it, or toggle a mark at a collapsed caret and then type to apply it to new text. Enter on an empty list item exits the list; Tab / Shift+Tab indent and outdent list items. Undo/redo: ⌘/Ctrl+Z and ⌘/Ctrl+Shift+Z (or the toolbar Undo/Redo buttons). Type "# ", "- ", "1. ", or "> " at the start of a line to auto-format. The toolbar also includes an emoji button that opens a searchable emoji picker and inserts the chosen emoji at the caret.'
        code={`import { useState } from 'react';
import {
  RichTextEditor,
  docFromText,
  toHtml,
  toMarkdown,
  Code,
  Text,
  Stack,
  type RichDoc,
} from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(
    docFromText('Type here. Select a word and press ⌘B.'),
  );
  return (
    <Stack gap="sm">
      <RichTextEditor value={doc} onChange={setDoc} toolbar placeholder="Write a note…" />
      <Text size="sm" tone="muted">
        Toolbar + shortcuts: ⌘/Ctrl+B bold · I italic · U underline · ⇧X strike
      </Text>
      <Text size="sm" tone="muted">
        HTML → <Code>{toHtml(doc)}</Code>
      </Text>
      <Text size="sm" tone="muted">
        Markdown → <Code>{toMarkdown(doc).replace(/\\n/g, '⏎')}</Code>
      </Text>
    </Stack>
  );
}`}
      >
        <ToolbarExample />
      </Example>

      <Example
        title="Wiki page (slash menu, callout, toggle, table, checklist, divider, code)"
        description='slashMenu turns on the "/" insert menu: type "/" at the start of a line (or after a space) and filter by name — Arrow keys move, Enter picks, Escape closes and keeps the typed text. The last entry is a consumer item that inserts a CRM record link via api.insertBlocks. Markdown shortcuts: "[ ] " or "[x] " start a checklist, "---" + Enter (or space) inserts a divider, a closing backtick after `text turns it into inline code (or ⌘/Ctrl+E). In a code block pick the language from the strip at the top; Tab / Shift+Tab indent, Escape then Tab leaves the editor. The ts fence in the seed is stored as "typescript". blocks={{ callout: true, toggle: true, table: true }} turns on the containers: the warning callout holds a checklist, the FAQ toggle a list and the plans table a checklist, a link and an image in its cells. In a table: Tab / Shift+Tab move between cells (Tab in the last cell adds a row), Alt+F10 reaches the table toolbar (rows, columns, header row), drag a column border to resize, Shift+Arrow or a drag across cells selects a rectangle (Delete clears it, copy gives TSV), and drag a block onto a cell to move it in. Create them from the toolbar block dropdown, Turn into in the block menu, "/callout" or "/toggle", or ">> " for a toggle; Enter on an empty last line leaves one; Unwrap, Tone and Icon… in the block menu edit them; drag or ⌘/Ctrl+⇧↑/↓ moves blocks in and out. Toggle open state is per view and never stored. Callouts round-trip as GitHub alerts, toggles as <details>, and a table with rich cells as raw <table> HTML.'
        code={`import { useState } from 'react';
import {
  RichTextEditor,
  createBlock,
  fromMarkdown,
  toMarkdown,
  Code,
  Text,
  Stack,
  type RichDoc,
  type RichTextSlashMenuOption,
} from '@eocrm/design-system';

const slashMenu: RichTextSlashMenuOption = {
  items: (defaults) => [
    ...defaults,
    {
      id: 'crm-record',
      group: 'advanced',
      label: 'Link to a CRM record',
      hint: 'Deal #4821 · Northwind renewal',
      keywords: ['deal', 'record', 'crm'],
      // Synchronous: picking the item + removing "/query" is one undo step.
      run: (api) =>
        api.insertBlocks([
          {
            ...createBlock('paragraph'),
            inlines: [
              { text: 'Related deal: ', marks: [] },
              {
                text: 'Northwind renewal (#4821)',
                marks: [{ type: 'link', href: 'https://app.eocrm/deal/4821' }],
              },
            ],
          },
        ]),
    },
  ],
};

export function Demo() {
  // WIKI_MD: headings, checklists, a warning callout (GitHub alert), a divider, ts + sql fences,
  // inline code, a numbered list, a plans table (raw <table> HTML) and an FAQ toggle (<details>).
  const [doc, setDoc] = useState<RichDoc>(() => fromMarkdown(WIKI_MD));
  return (
    <Stack gap="sm">
      <RichTextEditor
        value={doc}
        onChange={setDoc}
        toolbar
        blockControls
        slashMenu={slashMenu}
        blocks={{ callout: true, toggle: true, table: true }}
      />
      <Text size="sm" tone="muted">
        Markdown → <Code>{toMarkdown(doc).replace(/\\n/g, '⏎')}</Code>
      </Text>
    </Stack>
  );
}`}
      >
        <WikiPageExample />
      </Example>

      <Example
        title='Focus-gated toolbar (toolbar="auto")'
        description='toolbar="auto" shows the formatting bar only when the editor is focused or non-empty — ideal for a compact comment composer. Click into the empty editor below: the bar appears; click away (while still empty) and it hides. Crucially, the bar stays up while ANY of the editor’s own overlays is open — each takes focus off the editable by opening, so otherwise the overlay would be destroyed along with the bar. Focus the empty editor and try the Link button (or ⌘/Ctrl+K), the block-type menu, Emoji, Text color or Highlight: every one opens and the bar does NOT collapse. The editable is never remounted as the bar toggles, so there is no focus/selection loss. The upload picker’s file input sits outside the bar for the same reason — a native file dialog blurs the editable, and an input unmounted mid-pick drops the chosen file silently.'
        code={`import { useState } from 'react';
import { RichTextEditor, docFromText, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() => docFromText(''));
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar="auto"
      placeholder="Add a comment… (toolbar appears on focus)"
    />
  );
}`}
      >
        <DemoEditor
          init={() => docFromText('')}
          toolbar="auto"
          placeholder="Add a comment… (toolbar appears on focus)"
        />
      </Example>

      <Example
        title="Block controls"
        description="Set blockControls for a per-block gutter on hover/focus: ＋ inserts a block below, ⠿ drags to reorder (subtree-aware for nested lists) and opens a menu (turn into / duplicate / move / delete). Keyboard: Shift+F10 opens the menu, ⌘/Ctrl+⇧↑/↓ move the block, ⌘/Ctrl+D duplicates. Works with or without the toolbar. Grab anywhere on the gutter to drag the whole row — it lifts and the other rows slide apart to open its slot (clamped to the editor); text stays selectable."
        code={`import { useState } from 'react';
import { RichTextEditor, fromMarkdown, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    fromMarkdown(
      '# Block controls\\n\\nHover a line for the ＋ / ⠿ gutter.\\n\\n- first item\\n- second item\\n\\n> Drag the handle to reorder, or open the menu to turn into / duplicate / delete.',
    ),
  );
  return (
    <RichTextEditor value={doc} onChange={setDoc} blockControls placeholder="Write…" />
  );
}`}
      >
        <DemoEditor
          init={() =>
            fromMarkdown(
              '# Block controls\n\nHover a line for the ＋ / ⠿ gutter.\n\n- first item\n- second item\n\n> Drag the handle to reorder, or open the menu to turn into / duplicate / delete.',
            )
          }
          blockControls
          placeholder="Write…"
        />
      </Example>

      <Example
        title="File upload"
        description="Provide upload={{ onUpload }} to enable a toolbar attach button and clipboard-file paste. Images served from a real URL render inline; other files (and object-URL uploads) show as a download chip. Uploading shows a spinner; a rejected onUpload shows Retry/Remove. Wire onUploadingChange to your submit button. (This demo uses a mock uploader that returns a local object URL.) Open any attachment's block menu (the ⠿ handle) and choose Configure to set alt text, alignment, replace the file, or open/download. The width slider appears only for an image that renders as a preview (the seeded embedded image above) — an uploaded object-URL image shows as a chip and isn't resizable. You can also drag the handle on the image's bottom-right corner to resize it directly; the image resizes live as you drag (and the whole drag is a single undo)."
        code={`import { useState } from 'react';
import { RichTextEditor, fromHtml, type RichDoc } from '@eocrm/design-system';

// Mock uploader: resolve to a local object URL after a short delay (demo only).
const mockUpload = (file: File) =>
  new Promise<{ url: string; mime: string; name: string }>((resolve) =>
    setTimeout(
      () => resolve({ url: URL.createObjectURL(file), mime: file.type, name: file.name }),
      600,
    ),
  );

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    fromHtml(
      '<p>Paste a screenshot, or use the toolbar button to attach a file.</p>' +
        '<img src="https://example.com/sample.svg" width="320" alt="Embedded sample image" />',
    ),
  );
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      blockControls
      upload={{ onUpload: mockUpload, accept: 'image/*,.pdf' }}
      placeholder="Write…"
    />
  );
}`}
      >
        <DemoEditor
          init={() =>
            // Seed an EMBEDDED image (real URL + explicit width) so its block-menu
            // "Configure" exposes the width slider. Uploaded files below come in as object
            // URLs (rendered as chips) with no dimensions, so they get no width control.
            fromHtml(
              '<p>Paste a screenshot, or use the toolbar button to attach a file.</p>' +
                `<img src="${sampleEmbedSrc}" width="320" alt="Embedded sample image" />`,
            )
          }
          toolbar
          blockControls
          upload={{ onUpload: mockUpload, accept: 'image/*,.pdf' }}
          placeholder="Write…"
        />
      </Example>

      <Example
        title="Links"
        description="Select text and press ⌘/Ctrl+K (or the toolbar link button) to open the link editor; type a URL and Apply. With the caret inside a link the URL is pre-filled and Remove appears. With no selection, the URL is inserted as linked text. Esc or a click outside cancels."
        code={`import { useState } from 'react';
import { RichTextEditor, docFromText, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(docFromText('Read the docs and visit our site.'));
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      placeholder="Select text, then ⌘K…"
    />
  );
}`}
      >
        <DemoEditor
          init={() => docFromText('Read the docs and visit our site.')}
          toolbar
          placeholder="Select text, then ⌘K…"
        />
      </Example>

      <Example
        title="Text & highlight color"
        description="Select text and use the toolbar's separate Text color and Highlight buttons to apply a color. Each picker is a grid of small named badges that leads with the default brand colors (gray, red, green, amber, blue), then the rest of the categorical palette. Choosing Default clears the color. With blockControls enabled, open the ⠿ block menu and choose Text color or Highlight to color the entire block at once. Colors persist in the document and round-trip through HTML serialization, but are dropped in Markdown (like alignment and width)."
        code={`import { useState } from 'react';
import { RichTextEditor, fromHtml, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    fromHtml(
      '<p>Select a word and use the toolbar <strong>Text color</strong> or <strong>Highlight</strong> button to pick a color from the palette. Each color is a small named badge; choosing Default clears the color.</p>' +
        '<p>With block controls, open the ⠿ menu → Text color / Highlight to color the whole block at once.</p>',
    ),
  );
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      blockControls
      placeholder="Select text, then use the Text color / Highlight buttons…"
    />
  );
}`}
      >
        <DemoEditor
          init={() =>
            fromHtml(
              '<p>Select a word and use the toolbar <strong>Text color</strong> or <strong>Highlight</strong> button to pick a color from the palette. Each color is a small named badge; choosing Default clears the color.</p>' +
                '<p>With block controls, open the ⠿ menu → Text color / Highlight to color the whole block at once.</p>',
            )
          }
          toolbar
          blockControls
          placeholder="Select text, then use the Text color / Highlight buttons…"
        />
      </Example>

      <Example
        title="Import (HTML / Markdown) + rich paste"
        description="Seed the editor from stored HTML or Markdown with fromHtml / fromMarkdown, and paste rich HTML (from the web, Word, Google Docs) straight into the editor — it becomes formatted content, not plain text. This editor has a toolbar but no blockControls, yet the imported image is still resizable: hover it and drag the bottom-right corner handle."
        code={`import { useState } from 'react';
import { RichTextEditor, fromHtml, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    fromHtml(
      '<h1>Imported</h1><p>This editor was <strong>seeded</strong> from HTML — paste rich HTML to import more. Hover the image and drag its corner to resize (no block controls needed).</p>' +
        '<img src="https://example.com/sample.svg" width="280" alt="Imported sample image" />',
    ),
  );
  return (
    <RichTextEditor value={doc} onChange={setDoc} toolbar placeholder="Paste rich HTML here…" />
  );
}`}
      >
        <DemoEditor
          init={() =>
            // Seeded via fromHtml so it carries an embedded image — this editor has a toolbar
            // but NO blockControls, demonstrating that a pasted/imported image is still
            // resizable: hover it and drag the corner handle.
            fromHtml(
              '<h1>Imported</h1><p>This editor was <strong>seeded</strong> from HTML — paste rich HTML to import more. Hover the image and drag its corner to resize (no block controls needed).</p>' +
                `<img src="${sampleEmbedSrc}" width="280" alt="Imported sample image" />`,
            )
          }
          toolbar
          placeholder="Paste rich HTML here…"
        />
      </Example>

      <Example
        title='Paste Markdown (pasteMarkdown="auto")'
        description="Copy the sample (an answer as ChatGPT or Claude would give it) and paste it into the editor: it lands formatted. 'auto' converts only text that clearly is Markdown (2+ lines with a complete code fence, 2+ block-marker lines or 2+ kinds of inline markup); one line, prose with a stray *, code, YAML or shell output stays literal. ⌘/Ctrl+Z once gives back the literal source, twice removes it. Shift+⌘/Ctrl+V pastes literally (the context menu's Paste as plain text still converts); pastes into a code block never convert."
        code={`import { useState } from 'react';
import { RichTextEditor, docFromText, type RichDoc } from '@eocrm/design-system';

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(docFromText(''));
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      pasteMarkdown="auto"
      placeholder="Paste Markdown here…"
    />
  );
}`}
      >
        <Stack gap="sm">
          <CodeBlock title="Sample Markdown" language="markdown" code={PASTE_MD} />
          <DemoEditor
            init={() => docFromText('')}
            toolbar
            pasteMarkdown="auto"
            placeholder="Paste Markdown here…"
          />
        </Stack>
      </Example>

      <Example
        title="Mentions (@-autocomplete)"
        description='Pass a mentions prop with onQuery to enable @-mentions. Type "@" then a name (e.g. "@al") to open the candidate menu; ↑/↓ to move, Enter/Tab to insert a chip, Esc to dismiss. The chip carries the id; Backspace removes the whole chip. This is the default rendering — a non-interactive span in the accent tokens (same fill as EntityChip, no uppercase).'
        code={`import { useState } from 'react';
import { RichTextEditor, docFromText, type RichDoc } from '@eocrm/design-system';

const TEAM = [
  { id: 'u1', label: 'Alice Nguyen', description: 'alice@eocrm.dev' },
  { id: 'u2', label: 'Bob Martinez', description: 'bob@eocrm.dev' },
  { id: 'u3', label: 'Carlos Whitfield', description: 'carlos@eocrm.dev' },
  { id: 'u4', label: 'Dana Lee', description: 'dana@eocrm.dev' },
];

const queryTeam = (q: string) =>
  Promise.resolve(TEAM.filter((m) => m.label.toLowerCase().includes(q.toLowerCase())));

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() => docFromText('Assign this to '));
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      placeholder="Type @ to mention someone…"
      mentions={{ onQuery: queryTeam }}
    />
  );
}`}
      >
        <DemoEditor
          init={() => docFromText('Assign this to ')}
          toolbar
          placeholder="Type @ to mention someone…"
          mentions={{ onQuery: queryTeam }}
        />
      </Example>

      <Example
        title="Mention substitution (renderMention)"
        description="The default rendering above is usually right. Reach for renderMention only when a mention needs to be interactive (click one below to open a profile) — it composes with renderLink and is render-time only, so serialization keeps the mention mark. Badge's sm size keeps the non-uppercase, no-letter-spacing look the default has."
        code={`import { useState } from 'react';
import {
  RichTextEditor,
  docFromText,
  Badge,
  type RichDoc,
  type RenderMention,
} from '@eocrm/design-system';

const TEAM = [
  { id: 'u1', label: 'Alice Nguyen', description: 'alice@eocrm.dev' },
  { id: 'u2', label: 'Bob Martinez', description: 'bob@eocrm.dev' },
  { id: 'u3', label: 'Carlos Whitfield', description: 'carlos@eocrm.dev' },
  { id: 'u4', label: 'Dana Lee', description: 'dana@eocrm.dev' },
];

const queryTeam = (q: string) =>
  Promise.resolve(TEAM.filter((m) => m.label.toLowerCase().includes(q.toLowerCase())));

const openMention = (id: string, label: string) =>
  alert(\`Mentioned \${label} (\${id})\`);

const renderMention: RenderMention = ({ id, label }) => (
  <Badge
    tone="info"
    size="sm"
    role="button"
    tabIndex={0}
    title={\`Open \${label}'s profile\`}
    onClick={() => openMention(id, label)}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMention(id, label);
      }
    }}
  >
    @{label}
  </Badge>
);

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() => docFromText('Assign this to '));
  return (
    <RichTextEditor
      value={doc}
      onChange={setDoc}
      toolbar
      placeholder="Type @ to mention someone…"
      mentions={{ onQuery: queryTeam }}
      renderMention={renderMention}
    />
  );
}`}
      >
        <DemoEditor
          init={() => docFromText('Assign this to ')}
          toolbar
          placeholder="Type @ to mention someone…"
          mentions={{ onQuery: queryTeam }}
          renderMention={renderMention}
        />
      </Example>

      <Example
        title="Autolink + link previews"
        description="Autolink is on by default — type or paste a URL like https://app.eocrm/task/123 (add a trailing space) and it becomes a link. With renderLink, a resolvable task URL renders as an atomic task chip: the caret sits before/after it and Backspace deletes the whole chip in one step. It's render-time only — serialization still emits a plain link. A plain external URL stays an editable <a>."
        code={`import { useState } from 'react';
import {
  RichTextEditor,
  docFromText,
  Badge,
  Code,
  Text,
  Stack,
  type RichDoc,
  type RenderLink,
} from '@eocrm/design-system';

const TASK_RE = /^https?:\\/\\/app\\.eocrm\\/task\\/(\\d+)/i;

const renderLink: RenderLink = ({ href }, fallback) => {
  const m = TASK_RE.exec(href);
  return m ? <Badge tone="purple">#{m[1]} · Ship the gallery</Badge> : fallback;
};

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() =>
    docFromText('Type a task URL below to watch it autolink. '),
  );
  return (
    <Stack gap="sm">
      <RichTextEditor
        value={doc}
        onChange={setDoc}
        toolbar
        renderLink={renderLink}
        placeholder="Type https://app.eocrm/task/123 then a space…"
      />
      <Text size="sm" tone="muted">
        Try typing or pasting <Code>https://app.eocrm/task/123</Code> (task chip) and{' '}
        <Code>https://example.com</Code> (plain link).
      </Text>
    </Stack>
  );
}`}
      >
        <Stack gap="sm">
          <DemoEditor
            init={() => docFromText('Type a task URL below to watch it autolink. ')}
            toolbar
            renderLink={renderLink}
            placeholder="Type https://app.eocrm/task/123 then a space…"
          />
          <Text size="sm" tone="muted">
            Try typing or pasting <Code>https://app.eocrm/task/123</Code> (task chip) and{' '}
            <Code>https://example.com</Code> (plain link).
          </Text>
        </Stack>
      </Example>

      <Example
        title="Link cards and embeds"
        description="Paste a lone URL into an empty paragraph: it becomes a link, then a chooser (Link, Card, Embed) appears; Alt+F10 moves focus into it and Escape dismisses it. The card resolver here is a mock: canned metadata after about 800 ms, never the network, and example.com/broken fails (the link stays and a failure is announced). Embeds load real third-party iframes (YouTube, Vimeo, Loom, Figma) in this playground."
        code={`import { useState } from 'react';
import {
  RichTextEditor,
  embedProviders,
  docFromText,
  type RichDoc,
  type LinkPreviewConfig,
  type EmbedsConfig,
} from '@eocrm/design-system';

// Your server fetches the page and returns proxied or re-hosted image URLs.
const linkPreview: LinkPreviewConfig = {
  resolve: async (url, signal) => {
    const res = await fetch('/api/link-preview?url=' + encodeURIComponent(url), { signal });
    return res.ok ? res.json() : null;
  },
};
const embeds: EmbedsConfig = {
  providers: [embedProviders.youtube, embedProviders.vimeo, embedProviders.loom, embedProviders.figma],
};

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(() => docFromText(''));
  return (
    <RichTextEditor value={doc} onChange={setDoc} toolbar linkPreview={linkPreview} embeds={embeds} />
  );
}`}
      >
        <Stack gap="sm">
          <DemoEditor
            init={() => docFromText('')}
            toolbar
            linkPreview={linkPreview}
            embeds={embeds}
            placeholder="Paste a URL into an empty line…"
          />
          <Text size="sm" tone="muted">
            Try these:
          </Text>
          <Stack gap="xs">
            {CARD_EMBED_URLS.map((u) => (
              <Code key={u}>{u}</Code>
            ))}
          </Stack>
        </Stack>
      </Example>

      <Example
        title="Embeds, privacy mode"
        description="With privacy, an embed shows a button placeholder and makes no third-party request until it is clicked. Paste a YouTube, Vimeo, Loom or Figma URL (no cards here, so the chooser offers Link and Embed)."
        code={`<RichTextEditor
  value={doc}
  onChange={setDoc}
  embeds={{ providers: [embedProviders.youtube], privacy: true }}
/>`}
      >
        <DemoEditor
          init={() => docFromText('')}
          embeds={privateEmbeds}
          placeholder="Paste https://www.youtube.com/watch?v=dQw4w9WgXcQ…"
        />
      </Example>

      <Example
        title="Shared editing hooks"
        description="Two editors kept in sync by a naive whole-document relay: each onChange replaces the other's value. It is a toy (last writer wins, not a CRDT) that stands in for a real sync layer. history='external' routes undo/redo to one app-owned stack, grouped by onEdit's kind (a typing burst is one undo step); presence is relayed both ways from onSelectionChange; the status buttons drive syncStatus; createBlockId gives each editor its own id prefix so block ids never collide — including blocks made by the block controls (＋ insert, Duplicate, drag/move; hover a block's left gutter or press Shift+F10)."
        code={`import { useRef, useState } from 'react';
import {
  RichTextEditor,
  docFromText,
  Cluster,
  Button,
  Stack,
  type RichDoc,
  type RichRange,
  type RichTextEditKind,
  type RichTextSyncStatus,
} from '@eocrm/design-system';

export function Demo() {
  const [docs, setDocs] = useState<[RichDoc, RichDoc]>(() => {
    const d = docFromText('Edit me in either editor.');
    return [d, d];
  });
  const [undo, setUndo] = useState<RichDoc[]>([]);
  const [redo, setRedo] = useState<RichDoc[]>([]);
  const [sel, setSel] = useState<[RichRange | null, RichRange | null]>([null, null]);
  const [status, setStatus] = useState<RichTextSyncStatus>('synced');

  const apply = (d: RichDoc) => setDocs([d, d]);
  // onEdit fires right before onChange: group a burst of typing (or deleting) into one undo
  // step, keep 'silent' commits (upload settles) out of the stack.
  const lastEdit = useRef<{ kind: RichTextEditKind; at: number } | null>(null);
  const pendingKind = useRef<RichTextEditKind>('other');
  const onEdit = ({ kind }: { kind: RichTextEditKind }) => {
    pendingKind.current = kind;
  };
  const change = (d: RichDoc) => {
    const kind = pendingKind.current;
    const now = Date.now();
    const prev = lastEdit.current;
    const coalesce =
      kind === 'silent' ||
      (prev !== null && prev.kind === kind && kind !== 'other' && now - prev.at < 600);
    if (!coalesce) setUndo((u) => [...u, docs[0]]);
    if (kind !== 'silent') lastEdit.current = { kind, at: now };
    setRedo([]);
    apply(d);
  };
  const onUndo = () => {
    const prev = undo[undo.length - 1];
    if (!prev) return;
    lastEdit.current = null;
    setUndo(undo.slice(0, -1));
    setRedo([...redo, docs[0]]);
    apply(prev);
  };
  const onRedo = () => {
    const next = redo[redo.length - 1];
    if (!next) return;
    setRedo(redo.slice(0, -1));
    setUndo([...undo, docs[0]]);
    apply(next);
  };
  const setSelAt = (i: 0 | 1) => (r: RichRange | null) =>
    setSel((s) => (i === 0 ? [r, s[1]] : [s[0], r]));

  const people = [
    { id: 'a', name: 'Alice', color: 'var(--color-accent)' },
    { id: 'b', name: 'Bob', color: 'var(--color-success)' },
  ];
  // Unique across reloads and tabs: a client prefix plus a random UUID.
  const createIdA = () => \`a-\${crypto.randomUUID()}\`;
  const createIdB = () => \`b-\${crypto.randomUUID()}\`;

  const shared = { history: 'external', onUndo, onRedo, canUndo: undo.length > 0, canRedo: redo.length > 0, syncStatus: status, toolbar: true, blockControls: true } as const;
  return (
    <Stack gap="sm">
      <Cluster gap="sm">
        {(['synced', 'connecting', 'offline'] as const).map((s) => (
          <Button key={s} size="sm" variant={status === s ? 'primary' : 'secondary'} onClick={() => setStatus(s)}>
            {s}
          </Button>
        ))}
      </Cluster>
      <RichTextEditor
        {...shared}
        value={docs[0]}
        onChange={change}
        onEdit={onEdit}
        createBlockId={createIdA}
        onSelectionChange={setSelAt(0)}
        presence={[{ ...people[1], selection: sel[1] }]}
      />
      <RichTextEditor
        {...shared}
        value={docs[1]}
        onChange={change}
        onEdit={onEdit}
        createBlockId={createIdB}
        onSelectionChange={setSelAt(1)}
        presence={[{ ...people[0], selection: sel[0] }]}
      />
    </Stack>
  );
}`}
      >
        <SharedEditingExample />
      </Example>

      <Example
        title="Read-only"
        description="Same surface, non-editable (prefer <RichText> for pure display)."
        code={`import { RichTextEditor, docFromText } from '@eocrm/design-system';

export function Demo() {
  return (
    <RichTextEditor value={docFromText('Read-only content.')} onChange={() => {}} readOnly />
  );
}`}
      >
        <RichTextEditor value={docFromText('Read-only content.')} onChange={() => {}} readOnly />
      </Example>
    </DemoLayout>
  );
}
