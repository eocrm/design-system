import { useCallback, useState } from 'react';
import {
  RichText,
  embedProviders,
  Lightbox,
  createBlock,
  toggleMark,
  setBlockType,
  Cluster,
  Stack,
  Button,
  Badge,
  type RichDoc,
  type RenderLink,
  type RenderMention,
  type RichTextImageActivateHandler,
  type RichCalloutTone,
  type EmbedsConfig,
} from '@eocrm/design-system';
import { DemoLayout } from './DemoLayout';
import { Example } from './Example';
import { getComponentFiles } from '../../lib/componentFiles';

const CALLOUTS: [RichCalloutTone, string][] = [
  ['info', 'Invoices are generated on the 1st of each month.'],
  ['success', 'Tip: tag a deal "renewal" to get a reminder 30 days before it ends.'],
  ['neutral', 'Archived contacts keep their history but drop out of search.'],
  ['warning', 'Changing the currency re-prices every open quote.'],
  ['danger', 'Deleting a pipeline deletes its deals. This cannot be undone.'],
];

const CONTAINER_DOC: RichDoc = {
  blocks: [
    ...CALLOUTS.flatMap(([tone, text]) => [
      { ...createBlock('callout', '', { id: `callout-${tone}` }), tone },
      createBlock('paragraph', text, { parent: `callout-${tone}` }),
    ]),
    { ...createBlock('callout', '', { id: 'callout-emoji' }), tone: 'neutral', icon: '🚧' },
    createBlock('paragraph', 'The reporting module is being rebuilt — numbers may lag a day.', {
      parent: 'callout-emoji',
    }),
    {
      ...createBlock('toggle', 'How do I export my contacts?', { id: 'faq-export' }),
      defaultOpen: true,
    },
    createBlock('ordered_item', 'Open Contacts and pick a saved view', {
      parent: 'faq-export',
      depth: 0,
    }),
    createBlock('ordered_item', 'Choose Export → CSV', { parent: 'faq-export', depth: 0 }),
    createBlock('toggle', 'Why is my import stuck at 99%?', { id: 'faq-import' }),
    createBlock(
      'paragraph',
      'The last step de-duplicates against existing contacts; large files take a few minutes.',
      { parent: 'faq-import' },
    ),
  ],
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const REGIONS: [string, number][] = [
  ['North', 42],
  ['South', 31],
  ['East', 57],
  ['West', 24],
];

// A 13-column read-only table: wider than the page, so it scrolls in its own region.
const WIDE_TABLE_DOC: RichDoc = {
  blocks: [
    createBlock('paragraph', 'Closed deals per region, 2026 (scroll the table sideways):'),
    {
      ...createBlock('table', '', { id: 'deals' }),
      rowIds: ['head', ...REGIONS.map(([r]) => r)],
      colIds: ['region', ...MONTHS],
      headerRow: true,
    },
    createBlock('paragraph', 'Region', { parent: 'deals', cell: 'head:region' }),
    ...MONTHS.map((m) => createBlock('paragraph', m, { parent: 'deals', cell: `head:${m}` })),
    ...REGIONS.flatMap(([r, base]) => [
      createBlock('paragraph', r, { parent: 'deals', cell: `${r}:region` }),
      ...MONTHS.map((m, i) =>
        createBlock('paragraph', `${base + ((i * 7) % 13)}`, {
          parent: 'deals',
          cell: `${r}:${m}`,
        }),
      ),
    ]),
  ],
};

const IMAGE_DOC: RichDoc = {
  blocks: [
    createBlock('paragraph', 'Site survey photo — click it, or Tab to it and press Enter:'),
    {
      id: 'img-1',
      type: 'attachment',
      inlines: [],
      status: 'ready',
      src: `${import.meta.env.BASE_URL}sample-embed.svg`,
      mime: 'image/svg+xml',
      name: 'lake.svg',
      alt: 'Mountain lake at dawn',
      width: 320,
    },
  ],
};

// Local asset (480×240) so the layout spec doesn't depend on a CDN.
const sampleSrc = `${import.meta.env.BASE_URL}sample-embed.svg`;
const svgImage = (id: string, width: number, align?: 'center' | 'right') => ({
  id,
  type: 'attachment' as const,
  inlines: [],
  status: 'ready' as const,
  src: sampleSrc,
  mime: 'image/svg+xml',
  name: `${id}.svg`,
  alt: `Sample ${id}`,
  width,
  ...(align ? { align } : {}),
});
const ALIGN_DOC: RichDoc = {
  blocks: [
    svgImage('wide', 480),
    createBlock('paragraph', 'Centred:'),
    svgImage('centre', 160, 'center'),
    createBlock('paragraph', 'Right:'),
    svgImage('right', 160, 'right'),
  ],
};

// Opens the activated image in a Lightbox. The DS focuses the trigger before
// calling the handler, so the Lightbox returns focus there on close.
function ImageLightboxExample({ doc, testId }: { doc: RichDoc; testId?: string }) {
  const [image, setImage] = useState<{ src: string; alt?: string } | null>(null);
  const onImageActivate = useCallback<RichTextImageActivateHandler>((img) => setImage(img), []);
  return (
    <>
      <RichText value={doc} onImageActivate={onImageActivate} data-testid={testId} />
      <Lightbox
        open={image !== null}
        onOpenChange={(o) => !o && setImage(null)}
        items={image ? [{ src: image.src, alt: image.alt || 'Attached image' }] : []}
      />
    </>
  );
}

const cardImage = new URL(sampleSrc, window.location.href).href;
const CARD_EMBED_DOC: RichDoc = {
  blocks: [
    {
      ...createBlock('linkCard', '', { id: 'lc1' }),
      href: 'https://example.com/roadmap',
      title: 'Product roadmap 2027',
      description: 'What ships next quarter, and why.',
      siteName: 'Example',
      image: cardImage,
    },
    {
      ...createBlock('embed', '', { id: 'em1' }),
      provider: 'youtube',
      href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    },
    {
      ...createBlock('embed', '', { id: 'em2' }),
      provider: 'vimeo',
      href: 'https://vimeo.com/76979871',
    },
    {
      ...createBlock('embed', '', { id: 'em3' }),
      provider: 'loom',
      href: 'https://www.loom.com/share/0123456789abcdef0123456789abcdef',
      title: "Loom (placeholder id — shows Loom's not-found page)",
    },
    {
      ...createBlock('embed', '', { id: 'em4' }),
      provider: 'figma',
      href: 'https://www.figma.com/design/abc123/Example',
    },
  ],
};
const allProviders = [
  embedProviders.youtube,
  embedProviders.vimeo,
  embedProviders.loom,
  embedProviders.figma,
];
const embeds: EmbedsConfig = { providers: allProviders };
const privateEmbeds: EmbedsConfig = { providers: allProviders, privacy: true };

// A consumer-supplied resolver: links pointing at an in-space task URL render as
// a task chip; everything else falls back to a normal <a>.
const TASK_RE = /^https?:\/\/app\.eocrm\/task\/(\d+)/i;
const renderLink: RenderLink = ({ href }, fallback) => {
  const m = TASK_RE.exec(href);
  return m ? <Badge tone="purple">#{m[1]} · Ship the gallery</Badge> : fallback;
};

// A consumer-supplied mention resolver: render each @-mention as an interactive
// member chip instead of the default non-interactive span. Composes with renderLink.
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

// A doc with two @-mentions to show renderMention substitution.
const MENTION_DOC: RichDoc = {
  blocks: [
    {
      id: 'mr',
      type: 'paragraph',
      inlines: [
        { text: 'Assign this to ', marks: [] },
        { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice Nguyen' }] },
        { text: ' and ', marks: [] },
        { text: '@Bob', marks: [{ type: 'mention', id: 'u2', label: 'Bob Martinez' }] },
        { text: '.', marks: [] },
      ],
    },
  ],
};

// A doc with one resolvable task link (→ chip) and one plain external link (→ <a>).
const LINK_DOC: RichDoc = {
  blocks: [
    {
      id: 'lr',
      type: 'paragraph',
      inlines: [
        { text: 'Track ', marks: [] },
        {
          text: 'https://app.eocrm/task/123',
          marks: [{ type: 'link', href: 'https://app.eocrm/task/123' }],
        },
        { text: ' and read more at ', marks: [] },
        {
          text: 'example.com',
          marks: [{ type: 'link', href: 'https://example.com' }],
        },
        { text: '.', marks: [] },
      ],
    },
  ],
};

const HANDOVER_DOC: RichDoc = {
  blocks: [
    createBlock('heading', 'Northwind onboarding checklist', { level: 3, id: 'ck-h' }),
    createBlock('checklist_item', 'Kick-off call booked with the ops lead', {
      id: 'ck1',
      checked: true,
    }),
    createBlock('checklist_item', 'Import 2,400 contacts from the legacy CRM', {
      id: 'ck2',
      checked: true,
    }),
    createBlock('checklist_item', 'Map custom fields: region, account tier', {
      id: 'ck2a',
      depth: 1,
    }),
    createBlock('checklist_item', 'Invite the six-person sales team', { id: 'ck3' }),
    createBlock('paragraph', 'Daily sync query for the import job:', { id: 'ck-p' }),
    createBlock(
      'code_block',
      "SELECT id, email, updated_at\nFROM contacts\nWHERE tenant_id = 'northwind'\n  AND updated_at > now() - interval '1 day'\nORDER BY updated_at DESC;",
      { id: 'ck-code', language: 'sql' },
    ),
  ],
};

// Owns its doc so ticking a box re-renders only this example.
function ChecklistExample() {
  const [doc, setDoc] = useState<RichDoc>(HANDOVER_DOC);
  const onToggleCheck = useCallback(
    (blockId: string, checked: boolean) => setDoc((d) => setBlockType(d, blockId, { checked }).doc),
    [],
  );
  return (
    <Stack gap="md">
      <RichText value={doc} onToggleCheck={onToggleCheck} />
      <RichText value={HANDOVER_DOC} />
    </Stack>
  );
}

const SAMPLE: RichDoc = {
  blocks: [
    createBlock('heading', 'Release notes', { level: 1, id: 'h' }),
    {
      id: 'p',
      type: 'paragraph',
      inlines: [
        { text: 'We shipped ', marks: [] },
        { text: 'bold', marks: [{ type: 'bold' }] },
        { text: ' and ', marks: [] },
        { text: 'italic', marks: [{ type: 'italic' }] },
        { text: ' with a ', marks: [] },
        { text: 'link', marks: [{ type: 'link', href: '/docs' }] },
        { text: '.', marks: [] },
      ],
    },
    createBlock('bullet_item', 'First item', { id: 'l1' }),
    createBlock('bullet_item', 'Second item', { id: 'l2' }),
    createBlock('blockquote', 'A quote block.', { id: 'q' }),
  ],
};

export function RichTextDemo() {
  // A live doc the engine transforms operate on — proves the engine without a full editor.
  const [doc, setDoc] = useState<RichDoc>(SAMPLE);

  const boldHeading = () =>
    setDoc(
      (d) =>
        toggleMark(
          d,
          { anchor: { blockId: 'h', offset: 0 }, focus: { blockId: 'h', offset: 13 } },
          { type: 'bold' },
        ).doc,
    );
  const quoteToParagraph = () => setDoc((d) => setBlockType(d, 'q', { type: 'paragraph' }).doc);
  const reset = () => setDoc(SAMPLE);

  return (
    <DemoLayout
      name="RichText"
      componentName="RichText"
      description="Read-only renderer for the in-house rich-text model (paragraphs, headings, lists, checklists, quotes, highlighted code, dividers, and inline marks). For editing, use RichTextEditor."
      files={getComponentFiles('RichText')}
    >
      <Example
        title="Rendering a document"
        description="A RichDoc rendered read-only via the engine's renderer."
        code={`import { RichText, createBlock, type RichDoc } from '@eocrm/design-system';

const doc: RichDoc = {
  blocks: [
    createBlock('heading', 'Release notes', { level: 1, id: 'h' }),
    {
      id: 'p',
      type: 'paragraph',
      inlines: [
        { text: 'We shipped ', marks: [] },
        { text: 'bold', marks: [{ type: 'bold' }] },
        { text: ' and ', marks: [] },
        { text: 'italic', marks: [{ type: 'italic' }] },
        { text: ' with a ', marks: [] },
        { text: 'link', marks: [{ type: 'link', href: '/docs' }] },
        { text: '.', marks: [] },
      ],
    },
    createBlock('bullet_item', 'First item', { id: 'l1' }),
    createBlock('bullet_item', 'Second item', { id: 'l2' }),
    createBlock('blockquote', 'A quote block.', { id: 'q' }),
  ],
};

export function Demo() {
  return <RichText value={doc} />;
}`}
      >
        <RichText value={SAMPLE} />
      </Example>

      <Example
        title="The engine is live"
        description="These buttons run pure engine transforms on a doc and re-render it — no editor yet, just the model + render working together."
        code={`import { useState } from 'react';
import {
  RichText,
  createBlock,
  toggleMark,
  setBlockType,
  Cluster,
  Button,
  type RichDoc,
} from '@eocrm/design-system';

const SAMPLE: RichDoc = {
  blocks: [
    createBlock('heading', 'Release notes', { level: 1, id: 'h' }),
    {
      id: 'p',
      type: 'paragraph',
      inlines: [
        { text: 'We shipped ', marks: [] },
        { text: 'bold', marks: [{ type: 'bold' }] },
        { text: ' and ', marks: [] },
        { text: 'italic', marks: [{ type: 'italic' }] },
        { text: ' with a ', marks: [] },
        { text: 'link', marks: [{ type: 'link', href: '/docs' }] },
        { text: '.', marks: [] },
      ],
    },
    createBlock('bullet_item', 'First item', { id: 'l1' }),
    createBlock('bullet_item', 'Second item', { id: 'l2' }),
    createBlock('blockquote', 'A quote block.', { id: 'q' }),
  ],
};

export function Demo() {
  const [doc, setDoc] = useState<RichDoc>(SAMPLE);

  const boldHeading = () =>
    setDoc(
      (d) =>
        toggleMark(
          d,
          { anchor: { blockId: 'h', offset: 0 }, focus: { blockId: 'h', offset: 13 } },
          { type: 'bold' },
        ).doc,
    );
  const quoteToParagraph = () =>
    setDoc((d) => setBlockType(d, 'q', { type: 'paragraph' }).doc);
  const reset = () => setDoc(SAMPLE);

  return (
    <>
      <Cluster gap="sm">
        <Button size="sm" onClick={boldHeading}>
          Toggle bold heading
        </Button>
        <Button size="sm" onClick={quoteToParagraph}>
          Quote → paragraph
        </Button>
        <Button size="sm" variant="secondary" onClick={reset}>
          Reset
        </Button>
      </Cluster>
      <RichText value={doc} />
    </>
  );
}`}
      >
        <Cluster gap="sm">
          <Button size="sm" onClick={boldHeading}>
            Toggle bold heading
          </Button>
          <Button size="sm" onClick={quoteToParagraph}>
            Quote → paragraph
          </Button>
          <Button size="sm" variant="secondary" onClick={reset}>
            Reset
          </Button>
        </Cluster>
        <RichText value={doc} />
      </Example>

      <Example
        title="Link substitution (renderLink)"
        description="Pass renderLink to swap how a link renders. Here a link to an in-space task URL (https://app.eocrm/task/123) becomes a task chip, while a plain external link stays a normal <a>. The model is unchanged — renderLink is render-time only; serialization still emits a link."
        code={`import { RichText, Badge, type RichDoc, type RenderLink } from '@eocrm/design-system';

const TASK_RE = /^https?:\\/\\/app\\.eocrm\\/task\\/(\\d+)/i;
const renderLink: RenderLink = ({ href }, fallback) => {
  const m = TASK_RE.exec(href);
  return m ? <Badge tone="purple">#{m[1]} · Ship the gallery</Badge> : fallback;
};

const doc: RichDoc = {
  blocks: [
    {
      id: 'lr',
      type: 'paragraph',
      inlines: [
        { text: 'Track ', marks: [] },
        {
          text: 'https://app.eocrm/task/123',
          marks: [{ type: 'link', href: 'https://app.eocrm/task/123' }],
        },
        { text: ' and read more at ', marks: [] },
        {
          text: 'example.com',
          marks: [{ type: 'link', href: 'https://example.com' }],
        },
        { text: '.', marks: [] },
      ],
    },
  ],
};

export function Demo() {
  return <RichText value={doc} renderLink={renderLink} />;
}`}
      >
        <RichText value={LINK_DOC} renderLink={renderLink} />
      </Example>

      <Example
        title="Callouts and toggles"
        description="Containers hold other blocks (set via each child's parent id). A callout is an aside with role=note in its tone's colours; the tone icon (or the block's emoji, here 🚧) is decorative and a visually hidden label (Note:, Tip:, Important:, Warning:, Caution:) carries the tone, so colour is never the only signal. A toggle is a native details/summary: the first starts open (defaultOpen), the second closed. Opening one is the viewer's own state and never changes the doc."
        code={`import { RichText, createBlock, type RichDoc, type RichCalloutTone } from '@eocrm/design-system';

const CALLOUTS: [RichCalloutTone, string][] = [
  ['info', 'Invoices are generated on the 1st of each month.'],
  ['success', 'Tip: tag a deal "renewal" to get a reminder 30 days before it ends.'],
  ['neutral', 'Archived contacts keep their history but drop out of search.'],
  ['warning', 'Changing the currency re-prices every open quote.'],
  ['danger', 'Deleting a pipeline deletes its deals. This cannot be undone.'],
];

const doc: RichDoc = {
  blocks: [
    // A container's children follow it directly and point at it with parent.
    ...CALLOUTS.flatMap(([tone, text]) => [
      { ...createBlock('callout', '', { id: \`callout-\${tone}\` }), tone },
      createBlock('paragraph', text, { parent: \`callout-\${tone}\` }),
    ]),
    { ...createBlock('callout', '', { id: 'callout-emoji' }), tone: 'neutral', icon: '🚧' },
    createBlock('paragraph', 'The reporting module is being rebuilt — numbers may lag a day.', {
      parent: 'callout-emoji',
    }),
    { ...createBlock('toggle', 'How do I export my contacts?', { id: 'faq-export' }), defaultOpen: true },
    createBlock('ordered_item', 'Open Contacts and pick a saved view', { parent: 'faq-export', depth: 0 }),
    createBlock('ordered_item', 'Choose Export → CSV', { parent: 'faq-export', depth: 0 }),
    createBlock('toggle', 'Why is my import stuck at 99%?', { id: 'faq-import' }),
    createBlock(
      'paragraph',
      'The last step de-duplicates against existing contacts; large files take a few minutes.',
      { parent: 'faq-import' },
    ),
  ],
};

export function Demo() {
  return <RichText value={doc} />;
}`}
      >
        <RichText value={CONTAINER_DOC} />
      </Example>

      <Example
        title="Tables (wide table, horizontal scroll)"
        description="A table is a container whose children carry a cell key ('<rowId>:<colId>'); the grid comes from rowIds × colIds and headerRow makes the first row column headers (th scope=col). It renders inside a focusable region named Table: a table wider than its column scrolls sideways in place — Tab to it and use the arrow keys — and never widens the page, even inside a flex item or a popover."
        code={`import { RichText, createBlock, type RichDoc } from '@eocrm/design-system';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const REGIONS: [string, number][] = [['North', 42], ['South', 31], ['East', 57], ['West', 24]];

const doc: RichDoc = {
  blocks: [
    createBlock('paragraph', 'Closed deals per region, 2026 (scroll the table sideways):'),
    {
      ...createBlock('table', '', { id: 'deals' }),
      rowIds: ['head', ...REGIONS.map(([r]) => r)],
      colIds: ['region', ...MONTHS],
      headerRow: true,
    },
    // Each cell's blocks: parent = the table, cell = '<rowId>:<colId>'.
    createBlock('paragraph', 'Region', { parent: 'deals', cell: 'head:region' }),
    ...MONTHS.map((m) => createBlock('paragraph', m, { parent: 'deals', cell: \`head:\${m}\` })),
    ...REGIONS.flatMap(([r, base]) => [
      createBlock('paragraph', r, { parent: 'deals', cell: \`\${r}:region\` }),
      ...MONTHS.map((m, i) =>
        createBlock('paragraph', \`\${base + ((i * 7) % 13)}\`, { parent: 'deals', cell: \`\${r}:\${m}\` }),
      ),
    ]),
  ],
};

export function Demo() {
  return <RichText value={doc} />;
}`}
      >
        <RichText value={WIDE_TABLE_DOC} />
      </Example>

      <Example
        title="Mentions (@-mention rendering)"
        description="The default @-mention rendering: a non-interactive span in the accent tokens (same --color-accent-bg-subtle / --color-accent / medium weight as EntityChip's fill — no renderMention needed) — no uppercase, no letter-spacing."
        code={`import { RichText, type RichDoc } from '@eocrm/design-system';

const doc: RichDoc = {
  blocks: [
    {
      id: 'mr',
      type: 'paragraph',
      inlines: [
        { text: 'Assign this to ', marks: [] },
        { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice Nguyen' }] },
        { text: ' and ', marks: [] },
        { text: '@Bob', marks: [{ type: 'mention', id: 'u2', label: 'Bob Martinez' }] },
        { text: '.', marks: [] },
      ],
    },
  ],
};

export function Demo() {
  return <RichText value={doc} />;
}`}
      >
        <RichText value={MENTION_DOC} />
      </Example>

      <Example
        title="Mention substitution (renderMention)"
        description="The default rendering above is usually right. Reach for renderMention only when a mention needs to be interactive (click to open a profile) — same contract as renderLink but for mention marks. Badge's sm size keeps the non-uppercase, no-letter-spacing look the default has; composes with renderLink and is render-time only, so serialization still emits the mention mark."
        code={`import { RichText, Badge, type RichDoc, type RenderMention } from '@eocrm/design-system';

const openMention = (id: string, label: string) => alert(\`Mentioned \${label} (\${id})\`);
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

const doc: RichDoc = {
  blocks: [
    {
      id: 'mr',
      type: 'paragraph',
      inlines: [
        { text: 'Assign this to ', marks: [] },
        { text: '@Alice', marks: [{ type: 'mention', id: 'u1', label: 'Alice Nguyen' }] },
        { text: ' and ', marks: [] },
        { text: '@Bob', marks: [{ type: 'mention', id: 'u2', label: 'Bob Martinez' }] },
        { text: '.', marks: [] },
      ],
    },
  ],
};

export function Demo() {
  return <RichText value={doc} renderMention={renderMention} />;
}`}
      >
        <RichText value={MENTION_DOC} renderMention={renderMention} />
      </Example>

      <Example
        title="Checklist (onToggleCheck) + highlighted code"
        description="With onToggleCheck set, checklist checkboxes are operable: the handler gets the block id and the NEW checked state, and you update value (RichText stays controlled, so a box snaps back if you don't). Without it (bottom copy) the boxes are disabled — state visible, not operable. A code block with a known language is highlighted once the lazy highlighter loads (the first paint is plain text) and gets a Copy button."
        code={`import { useCallback, useState } from 'react';
import { RichText, createBlock, setBlockType, type RichDoc } from '@eocrm/design-system';

const initial: RichDoc = {
  blocks: [
    createBlock('heading', 'Northwind onboarding checklist', { level: 3 }),
    createBlock('checklist_item', 'Kick-off call booked with the ops lead', { checked: true }),
    createBlock('checklist_item', 'Import 2,400 contacts from the legacy CRM', { checked: true }),
    createBlock('checklist_item', 'Map custom fields: region, account tier', { depth: 1 }),
    createBlock('checklist_item', 'Invite the six-person sales team'),
    createBlock('paragraph', 'Daily sync query for the import job:'),
    createBlock('code_block', "SELECT id, email, updated_at\\nFROM contacts\\n…", { language: 'sql' }),
  ],
};

export function Demo() {
  const [doc, setDoc] = useState(initial);
  const onToggleCheck = useCallback(
    (blockId: string, checked: boolean) =>
      setDoc((d) => setBlockType(d, blockId, { checked }).doc),
    [],
  );
  return <RichText value={doc} onToggleCheck={onToggleCheck} />;
}`}
      >
        <ChecklistExample />
      </Example>

      <Example
        title="Inline images open a Lightbox (onImageActivate)"
        description="With onImageActivate set, each inline image is a native button (Tab, Enter/Space, focus ring) named 'Open image: <alt>'. The handler gets { src, alt } and the (already focused) button, so the Lightbox returns focus there on close. Unset, images are plain <img> — don't attach a delegated onClick instead (mouse-only, no focus return)."
        code={`import { useCallback, useState } from 'react';
import { RichText, Lightbox, type RichTextImageActivateHandler } from '@eocrm/design-system';

export function Demo({ doc }) {
  const [image, setImage] = useState<{ src: string; alt?: string } | null>(null);
  // The trigger is focused before this runs → Lightbox returns focus to it on close.
  const onImageActivate = useCallback<RichTextImageActivateHandler>((img) => setImage(img), []);
  return (
    <>
      <RichText value={doc} onImageActivate={onImageActivate} />
      <Lightbox
        open={image !== null}
        onOpenChange={(o) => !o && setImage(null)}
        items={image ? [{ src: image.src, alt: image.alt || 'Attached image' }] : []}
      />
    </>
  );
}`}
      >
        <ImageLightboxExample doc={IMAGE_DOC} />
      </Example>

      <Example
        title="Image layout and alignment, with and without onImageActivate"
        description="The trigger button is layout-neutral: a wide image still caps at the container width, and data-align centre/right position it exactly as the plain <img> (top: unset, bottom: onImageActivate set)."
        code={`<RichText value={doc} />
<RichText value={doc} onImageActivate={onImageActivate} />`}
      >
        <Stack gap="md">
          <RichText value={ALIGN_DOC} data-testid="rt-images-plain" />
          <ImageLightboxExample doc={ALIGN_DOC} testId="rt-images-trigger" />
        </Stack>
      </Example>
      <Example
        title="Link cards and embeds"
        description="A linkCard needs no config. An embed renders as an iframe only with embeds={{ providers }}; the iframe URL is rebuilt from the provider at every render, never read from the document. Without a matching provider it is a plain link. These embeds load real third-party iframes in the playground. The second copy uses privacy mode: a button placeholder, no third-party request until clicked."
        code={`<RichText value={doc} embeds={{ providers: [embedProviders.youtube, embedProviders.vimeo] }} />
<RichText value={doc} embeds={{ providers: [embedProviders.youtube], privacy: true }} />`}
      >
        <Stack gap="md">
          <RichText value={CARD_EMBED_DOC} embeds={embeds} />
          <RichText value={CARD_EMBED_DOC} embeds={privateEmbeds} />
        </Stack>
      </Example>
    </DemoLayout>
  );
}
