# `<RichText>` — read-only rich-text renderer

Renders a `RichDoc` (the in-house rich-text model) read-only: paragraphs, H1–H3, bullet/ordered lists, checklists, blockquotes, code blocks (syntax-highlighted, with a Copy button), dividers, image/file attachments, callouts, toggles and tables (containers holding other blocks), and inline marks (bold/italic/underline/strike/code/link/mention/colour). No editor libraries. Build docs with the exported engine constructors/transforms.

```tsx
const doc = {
  blocks: [
    createBlock('heading', 'Notes', { level: 2 }),
    createBlock('paragraph', 'See the docs.'),
  ],
};
<RichText value={doc} />;
```

<!-- props:start -->

## Props

<!-- prettier-ignore -->
| Prop | Type | Required | Description |
|---|---|---|---|
| `value` | `RichDoc` | yes | The document to render. Build one with `emptyDoc()` / `createBlock()` or the transforms. |
| `renderLink` | `RenderLink` | no | Substitute how a link renders. Called per link with `{ href, text }` and the default `<a>` node; return your own node (e.g. a task/member chip) or the `defaultNode` to keep the standard anchor. Render-time only — the document model is unchanged, so serialization still emits a plain link. Prose link styling (accent colour + underline) applies to BARE anchors only: an `<a>` you return with any `className` — including a DS `<Link>` — keeps its own decoration and colour entirely. |
| `renderMention` | `RenderMention` | no | Substitute how an `@`-mention renders. Called per mention with `{ id, label }` and the default mention span; return your own node (e.g. an interactive member chip / popover trigger) or the `defaultNode` to keep the standard non-interactive span. Render-time only — the document model is unchanged, so serialization still emits the mention mark. Composes with `renderLink`. |
| `imageMaxHeight` | `number` | no | Maximum DISPLAYED height of image attachments, in px. Default: the `--size-rich-text-image-max-height` token (480px). A taller image shrinks (width follows, aspect preserved) — render-time only; stored `width`/`height` are unchanged, so existing documents need no migration. There is no "off": pass a large value to effectively remove the cap. |
| `onImageActivate` | `RichTextImageActivateHandler` | no | Make inline images keyboard-operable triggers (e.g. to open a `Lightbox`). When set, each ready image attachment renders inside a native `<button type="button">` named "Open image: <alt or file name>"; click, Enter and Space focus the button, then call this with `{ src, alt }` and it — so an overlay that restores focus on close (e.g. `Lightbox`) returns there. Unset: the plain `<img>`, unchanged. Pass a stable reference (`useCallback`): a new function each render rebuilds every attachment block. |
| `embeds` | `EmbedsConfig` | no | Turns media embeds on: an `embed` block renders as a sandboxed iframe only when its `provider` is in `providers` and the provider accepts its URL (the iframe URL is rebuilt here, never stored). `privacy` shows a click-to-load button first. Without it, or on any mismatch, an embed renders as a plain link. Link cards need no config. Pass a stable reference: a new object each render rebuilds every embed block. |
| `onToggleCheck` | `((blockId: string, checked: boolean) => void)` | no | Make checklist checkboxes operable. Called with the item's block id and its NEW checked state; update `value` yourself (RichText stays controlled-by-value, so the box snaps back if you don't). Unset: checkboxes are `disabled` — the state shows but can't be changed. |
| …native | | | plus native `<div>` attributes |

<!-- props:end -->

**`renderLink`** (optional) — substitute how a link renders. The consumer checks "is this URL in my space?" and returns its own node (e.g. a task/member chip) or the supplied `fallback` (the standard `<a>`). It's render-time only — the model and `toHtml`/`toMarkdown` still emit a plain link, so serialization is unchanged. Don't do heavy synchronous work or block on the network inside it; return a component that handles its own lookup/cache. The same resolver works in `<RichText>` (viewer) and `<RichTextEditor>` (where a substituted link becomes an atomic chip). Typing against a link's trailing edge produces UNLINKED text — the link is inherited only with the caret strictly inside it, so text typed after a chip is visible instead of disappearing into the link's text under the unchanged href.

```tsx
const renderLink: RenderLink = ({ href }, fallback) => {
  const m = /^https?:\/\/app\.eocrm\/task\/(\d+)/i.exec(href);
  return m ? <Badge tone="purple">#{m[1]}</Badge> : fallback;
};
<RichText value={doc} renderLink={renderLink} />;
```

**`renderMention`** (optional) — `(mention: { id, label }, defaultNode) => ReactNode` — same contract as `renderLink` but for `@`-mention marks (render an interactive member chip/popover trigger), or return `defaultNode` for the standard non-interactive mention span. Composes with `renderLink`. Render-time only — `toHtml`/`toMarkdown` and the model still emit the mention mark. Works in both `<RichText>` and `<RichTextEditor>` (where a substituted mention becomes an atomic chip).

**`onImageActivate`** (optional) — `(image: { src, alt? }, trigger) => void` — makes inline images keyboard-operable triggers, typically to open a `<Lightbox>`. When set, each ready image attachment renders inside a native `<button type="button">` (Tab-focusable, Enter/Space, library focus ring) named "Open image: <alt, else file name>"; the inner `<img>` gets `alt=""` so the name isn't read twice. File chips get no trigger. `trigger` is that button, already focused when the handler runs (the library focuses it, since a click doesn't in Safari), so an overlay that restores focus on close — `Lightbox` does — returns it there with no extra code. `alt` is the stored value (may be `''` or absent) — `LightboxItem.alt` is required, so supply your own fallback. Pass a stable reference (`useCallback`) — a new function each render rebuilds every attachment block. Unset, images render as the plain `<img>`, unchanged. Read-only `<RichText>` only.

```tsx
const [image, setImage] = useState<{ src: string; alt?: string } | null>(null);
const onImageActivate = useCallback<RichTextImageActivateHandler>((img) => setImage(img), []);
<RichText value={doc} onImageActivate={onImageActivate} />
<Lightbox open={image !== null} onOpenChange={(o) => !o && setImage(null)} items={image ? [{ src: image.src, alt: image.alt || 'Attached image' }] : []} />;
```

**Checklists** (`checklist_item` blocks) render as `<ul data-type="checklist" role="list">` (the role keeps list semantics in Safari/VoiceOver, which drop them for `list-style: none`) with a native checkbox per item, named by its text. Without `onToggleCheck` the boxes are `disabled` (state visible, not operable). With it, ticking calls `onToggleCheck(blockId, checked)` with the NEW state and you update `value` — e.g. with `setBlockType(doc, blockId, { checked }).doc`:

```tsx
const [doc, setDoc] = useState(initial);
const onToggleCheck = useCallback(
  (blockId: string, checked: boolean) => setDoc((d) => setBlockType(d, blockId, { checked }).doc),
  [],
);
<RichText value={doc} onToggleCheck={onToggleCheck} />;
```

**Code blocks** render as `<pre><code class="language-x">` with a Copy button (CodeBlock's). A known `language` (see the Stored format section in `RichTextEditor.md`) is syntax-highlighted with CodeBlock's token colours; the highlighter loads lazily via a dynamic import on first use, so the **first paint is plain text** (same characters) and the colours arrive a moment later. Unknown or absent languages stay plain.

**Dividers** render as `<hr>` (implicit `role="separator"`).

**Callouts** render as `<aside role="note" data-tone="…">` in the tone's Alert colours, holding their child blocks. The tone is never carried by colour alone: the tone icon (or the block's emoji `icon`, which replaces it) is decorative and a visually hidden label leads the content — "Note:" (info), "Tip:" (success), "Important:" (neutral), "Warning:", "Caution:" (danger), translated. An unknown `tone` renders as info; a non-emoji `icon` is ignored.

**Toggles** render as native `<details>`/`<summary>`: keyboard (Enter/Space on the summary), expanded state and find-in-page come from the browser. They start open only when `defaultOpen` is set; opening/closing is per viewer and never changes `value`. A summary is the button that opens the section, so links and mentions in it render as styled text, not interactive anchors or `renderLink`/`renderMention` chips (nested controls inside `<summary>` are unreachable); put links in the body. An empty summary gets a visually hidden "Toggle" name.

**Tables** render as a semantic `<table>` styled like the DS `Table`, inside a scroll wrapper. While the table overflows sideways, the wrapper is a `role="region"` named "Table" (translated) and focusable with Tab, so a keyboard user can scroll it; a table that fits gets no region and no Tab stop. A wide table scrolls horizontally inside its wrapper and never widens the page — also inside a flex or grid item, a popover or a narrow column (the wrapper uses `contain: inline-size`). That also means the wrapper adds no width of its own: in a shrink-to-fit container (a popover, `width: max-content`) a doc holding only a table gets the container's minimum width (a DS `Popover`: its min width), so give such a container an explicit width. With `headerRow`, the first row is `<th scope="col">` cells; an empty header cell gets a visually hidden "Empty column" name (translated). `colWidths` become `<colgroup>` percentages (absent = equal columns, the table at least the region's width). Merged cells aren't modelled (imports expand them into empty cells). Malformed grids from a shared doc are shown, never repaired: a block in a deleted row / column is hidden, a table child with no `cell` shows in the first cell, duplicate row / column ids are read once, a table with no rows or columns renders nothing, and content past the size caps (128 columns, 2,000 rows, 10,000 cells) renders as blocks after the table.

```tsx
const doc: RichDoc = {
  blocks: [
    {
      ...createBlock('table', '', { id: 'tb' }),
      rowIds: ['h', 'r1'],
      colIds: ['plan', 'price'],
      headerRow: true,
    },
    createBlock('paragraph', 'Plan', { parent: 'tb', cell: 'h:plan' }),
    createBlock('paragraph', 'Price', { parent: 'tb', cell: 'h:price' }),
    createBlock('paragraph', 'Team', { parent: 'tb', cell: 'r1:plan' }),
    createBlock('paragraph', '€12 / seat', { parent: 'tb', cell: 'r1:price' }),
  ],
};
<RichText value={doc} />;
```

**Link cards** (wave 4) render as one `<a target="_blank" rel="noopener noreferrer">` holding favicon, site, title, description and image; its accessible name is "site — title" (the visible order, WCAG 2.5.3), images are decorative (`alt=""`, `loading="lazy"`, fixed ratio, hidden for that view if they fail to load). Cards need no config, and honour `renderLink`. **Embeds** render only with the `embeds` prop (`{ providers, privacy? }`, e.g. `embeds={{ providers: [embedProviders.youtube] }}`): the iframe URL is rebuilt from the provider at every render (never read from the doc) and shown only if the provider is allowed, `match` passes and `embedUrl` is an absolute `https:` URL on another origin; otherwise the block is a plain link. With `privacy`, a button placeholder loads the iframe on click, so there is no third-party request before it. During SSR (no `window`, so no host origin for the same-origin check) an embed renders as its plain link. Pass the same `embeds` you give the editor.

```tsx
<RichText
  value={doc}
  embeds={{ providers: [embedProviders.youtube, embedProviders.vimeo], privacy: true }}
/>
```

Every block type renders whatever the editor's `blocks` flags (they only gate creation). Malformed structure from a shared doc is shown, never repaired: a block whose `parent` doesn't resolve renders at top level, and nesting is capped at 16 containers (see Stored format in `RichTextEditor.md`).

```tsx
const doc: RichDoc = {
  blocks: [
    { ...createBlock('callout', '', { id: 'c1' }), tone: 'warning' },
    createBlock('paragraph', 'Back up the database before migrating.', { parent: 'c1' }),
    createBlock('toggle', 'Why does it take so long?', { id: 't1' }),
    createBlock('paragraph', 'Each invoice is re-priced against the new plan.', { parent: 't1' }),
  ],
};
<RichText value={doc} />;
```

When NOT to use: plain text → `Text`. For editing → `<RichTextEditor>`. The model is immutable; render the doc returned by a transform, never mutate in place.

- ❌ Hand-writing HTML to display rich content — feed a `RichDoc` to `<RichText>`.
- ❌ Expecting `onToggleCheck` to tick the box by itself — RichText is controlled by `value`; update the doc or the box snaps back.
- ❌ Asserting highlighted token markup right after the first render (tests, SSR snapshots) — highlighting is lazy; wait for it, or assert on text.
- ❌ Putting the only link to something in a toggle summary — it renders as text there; put it in the body.
- ❌ Driving a toggle's open state from app state or writing it into `defaultOpen` on click — it is the viewer's own view state (native `<details>`).
- ❌ Wrapping `<RichText>` in your own `overflow-x: auto` box to tame wide tables — each table already scrolls in its own region; an outer scroller scrolls the whole document sideways instead.
- ❌ A delegated `onClick` on the `<RichText>` root to open images — mouse/touch only: the `<img>` isn't focusable, has no button role and leaves nothing to return focus to. Use `onImageActivate`.
- ❌ Putting an iframe URL in the document or expecting `<RichText>` to embed without `embeds` — an embed block with no matching allowed provider shows as a plain link.
- ❌ Passing untrusted provider definitions in `embeds` — their `sandbox` / `allow` are applied as given.
