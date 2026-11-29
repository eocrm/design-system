# RichTextEditor wave 4 — link preview cards and media embeds

Tasks: DS-98 (link preview cards), DS-105 (media embeds). Requested for the
eocrm wiki (EO-260). Builds on wave 3 (tables, 0.9.5).

## Intent

Wiki authors paste external links all the time. A bare URL says little; a
card (title, description, site, favicon, image) tells readers what is behind
it, and a video or design file is better watched in place. Both are opt-in for
the consumer, because both involve third parties: card metadata is fetched by
eocrm's server, and an embed loads a third-party page in the reader's browser.

## Decisions (dpws approved, 2026-11-29)

- One wave, one PR, one release for both tasks; they share the paste flow and
  the block-menu conversions.
- **No stored `embedUrl`** (correction to DS-105): an embed block stores the
  page URL and its provider key; the iframe URL is rebuilt from the provider
  definition at every render. A peer edit or import can therefore never point an
  iframe anywhere a provider definition would not.
- **Card images and favicons: absolute http(s) only** (correction to DS-98):
  `safeHref` admits relative URLs and `mailto:`/`tel:`, which are wrong for an
  `<img src>`; cards use a stricter `safeImageSrc`.
- **Image proxying is eocrm's job**: the resolver returns whatever image URLs
  it wants stored (re-hosted or proxied, so readers don't hit third parties).
  The DS adds no proxy hook; the docs say so.

## Goals / non-goals / anti-goals

- Goals: paste → card or embed; convert between link, card, embed; render
  read-only; serialize; documented stored format for eocrm's Yjs schema.
- Non-goals: any network fetching in the DS; oEmbed discovery; arbitrary
  iframe URLs; editing card text by hand (the snapshot is the resolver's).
- Anti-goals: a third-party request the consumer did not opt into; a document
  value that can choose an iframe's origin; a card that is several tab stops.

## Model

Two new void block types (no editable text, like `attachment` / `divider`).
Ids from `createBlockId` as everywhere.

- `linkCard`: `{ type: 'linkCard', href, title?, description?, siteName?,
image?, favicon? }`. `href` passes `safeHref` and must be absolute
  http(s). Metadata is a snapshot stored in the document so readers never
  refetch; all of it renders as text. There is **no stored status**: loading
  and failure are local editor state (see Editor), so a shared document never
  holds a half-resolved card.
- `embed`: `{ type: 'embed', provider, href, aspectRatio?, title?, width?,
align? }`. `provider` is a provider key (e.g. `'youtube'`). `width`/`align`
  reuse the image attachment fields and resize UI. `aspectRatio` is
  width ÷ height (default from the provider, 16/9 when absent).
- Both may sit inside containers and table cells (the wave-3 nesting rules
  apply unchanged).

## Consumer API

- `RichTextEditor` `linkPreview?: { resolve(url: string, signal: AbortSignal):
Promise<LinkPreviewData | null>; pasteDefault?: 'ask' | 'link' | 'card' }`.
  Passing it turns cards on. `LinkPreviewData` = `{ title, description?,
siteName?, image?, favicon? }`.
- `embeds?: { providers: EmbedProvider[]; privacy?: boolean; pasteDefault?:
'ask' | 'link' | 'embed' }` on **both** `RichTextEditor` and `RichText`
  (the renderer needs the providers to rebuild iframe URLs). Passing it turns
  embeds on.
- `EmbedProvider` = `{ key, label, match(url: URL): boolean, embedUrl(url:
URL): string | null, aspectRatio?, sandbox: string, allow?: string }`.
  The DS ships opt-in definitions `embedProviders.youtube`, `.vimeo`, `.loom`,
  `.figma` (exported constants). An `embedUrl` result must itself be absolute
  https, else the embed renders as a link.
- Defaults: `pasteDefault` `'ask'`. With a feature off, nothing about it is
  reachable (menus, paste, slash) and import degrades it (below).

## Editor

- **Paste chooser.** Pasting a lone http(s) URL as the only content of an
  empty paragraph inserts it as a link (today's autolink), then shows a small
  anchored menu "Link · Card · Embed" (only the enabled, applicable choices;
  Embed only when a provider matches). It is keyboard reachable (Alt+F10 moves
  focus into it, Escape dismisses) and dismisses on typing or caret moving away (exact keys and edges under
  Builder-check resolutions). `pasteDefault` other than `'ask'` converts
  immediately with no menu. Conversion is its own undo step.
- **Card loading (local, my call after the builder check).** Choosing Card
  writes nothing yet: the link paragraph shows a local loading overlay while
  `resolve` runs. On a result, ONE commit (kind `'other'`) replaces that
  paragraph with the `linkCard`; undo restores the link paragraph. If the
  paragraph was edited, moved out of existence or converted meanwhile, the
  request is aborted / its result discarded (lookup by block id + unchanged
  href). `null` or a rejection → nothing is written, the link stays, and a
  polite failure message is announced. No timeout of our own (the consumer's
  promise owns that). Only the client that asked resolves, so peers never
  duplicate fetches. "Refresh preview" on a card works the same way and
  replaces the snapshot in one commit (failure leaves the old snapshot).
  Loading and failure are announced via an always-mounted live region
  (Hard rule 10). Several cards may resolve concurrently, each by block id.
- **Block menu:** on a link-only paragraph: "Show as card" / "Embed"; on a
  card: "Show as link", "Refresh preview"; on an embed: "Show as link", plus
  align/resize like images.
- **Slash menu:** none (a card needs a URL; paste or convert a link).
- **Card and embed in the editor** are selectable void blocks with the same
  block controls as images; the embed iframe is live in the editor except in
  privacy mode (placeholder until clicked).

## Read-only (`<RichText>`)

- **Card:** one `<a href target="_blank" rel="noopener noreferrer">`
  containing favicon, site, title, description and image; accessible name =
  "site — title", the visible order (WCAG 2.5.3) (decorative images `alt=""`). Image fixed aspect ratio,
  `loading="lazy"`; on error the image is removed and the card is text-only.
  Respects `renderLink` if the consumer supplies one.
- **Embed:** `<iframe>` with `src` = `provider.embedUrl(href)`, the provider's
  `sandbox` and `allow`, `referrerpolicy="strict-origin-when-cross-origin"`,
  `loading="lazy"`, `title` = block title or "<provider label>: <url>".
  Privacy mode shows a click-to-load placeholder button (no third-party
  request before the click). No allowed provider / no match / non-https
  result → rendered as a link card-less plain link.

## Serialization

- HTML: card → `<a data-link-card href>…</a>` with data attributes for the
  snapshot; embed → `<figure data-embed data-provider><iframe …></iframe>
  <figcaption><a href>…</a></figcaption></figure>` (the iframe `src` is
  derived, never read back). `fromHtml` imports both (embed by `data-provider`
  + the link's href; never from the iframe `src`), and degrades them to a
  paragraph with the link when the feature is off.
- Markdown: both → a plain link paragraph `[title](href)` (the URL when no
  title). Import of a Markdown link stays a link.

## Accessibility

Card = one link with one name; embed iframe always titled; privacy
placeholder is a real `<button>`; the paste chooser is a DS menu with i18n
labels; loading/failure announced through an always-mounted live region. All
new strings en + ru.

## Shared editing / stored format

Docs' Stored format gains `linkCard` and `embed` with field lists, the
transient `status`, "the iframe URL is never stored", and that eocrm should
return proxied image URLs from `resolve`.

## Builder-check resolutions (my calls, 2026-11-29)

- **Embed `href` and rendering:** `href` must pass `safeHref` and be absolute
  http(s), else the block imports/renders as a plain link. At render: unknown
  provider key, provider not in the consumer's list, `match(href)` false,
  `embedUrl` null, non-https, or same-origin as the host page → plain link (no
  distinction is surfaced). Same rule in editor and `RichText`.
- **Sandbox:** the provider's `sandbox` string is trusted consumer config (the
  shipped definitions use the minimum each provider needs). The DS's own guard
  is the cross-origin rule above, which is what keeps
  `allow-scripts allow-same-origin` safe. `allow` is passed through as given.
- **Undo:** paste-as-link is one step; the conversion (immediate or async) is a
  separate step whose undo restores the link. With `pasteDefault` set, paste +
  conversion are still two steps (undo once → link, again → nothing).
- **Paste chooser edges:** shown only when the pasted plain text, trimmed, is
  one http(s) URL and the caret's paragraph was empty (any container or table
  cell). Not for multiple URLs or a non-empty paragraph (those just autolink).
  It opens without stealing focus; **Alt+F10** moves focus into it (same chord
  as the table toolbar); Escape returns focus and dismisses; typing, a caret
  move off the paragraph, or a local or remote edit to that paragraph
  dismisses it. A remote edit elsewhere leaves it open.
- **Feature off at render:** the editor and `RichText` always render existing
  `linkCard` blocks (cards need no config to display). Embeds render as
  described only with a matching allowed provider; otherwise as a plain link.
  Turning a feature off only removes the ways to create/convert.
- **Markdown** round-trip degrades both to a link (documented). **HTML
  contract:** card `<a data-link-card href>` with `data-title`,
  `data-description`, `data-site-name`, `data-image`, `data-favicon`; embed
  `<figure data-embed data-provider data-aspect-ratio>` + link. On import,
  `data-image`/`data-favicon` pass `safeImageSrc` (dropped otherwise), text
  values are plain text, `href` as above.
- **Bounds:** `aspectRatio` finite and clamped to [0.25, 4], else the
  provider's default (16/9). Embed `width`/`align` use the image attachment
  rules and resizer unchanged.
- **Broken card image:** hidden locally for that view only; never written back.

## Left to the builder

Exact card layout/CSS (tokens only), provider URL patterns and sandbox values
(verified against each provider's embed docs), menu placement, test placement.
