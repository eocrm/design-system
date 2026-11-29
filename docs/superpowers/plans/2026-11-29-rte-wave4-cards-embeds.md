# RichTextEditor wave 4 — link cards + embeds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pasted external links can become link preview cards (DS-98) or provider-gated media embeds (DS-105) in `RichTextEditor`, rendered by `RichText`, serialized to HTML/Markdown.

**Architecture:** Two new void block types (`linkCard`, `embed`) in the flat model. Pure engine modules own validation (`linkCard.ts`, `embed.ts`); shared render components (`RichTextLinkCard`, `RichTextEmbed`) serve both the editor and `RichText` through `renderDoc`. Card resolution is local editor state (a hook), so the document only ever gains finished cards.

**Tech Stack:** React 18, TypeScript, SCSS modules (tokens only), Vitest (`unit` Node + `dom` jsdom), playground (Vite).

**Spec:** `docs/superpowers/specs/2026-11-29-rte-wave4-cards-embeds-design.md` — read it; its "Builder-check resolutions" section is binding.

## Global Constraints

- No network fetching in the DS. Cards come only from `linkPreview.resolve(url, signal)`.
- The iframe URL is never stored or read back from a document or HTML; it is rebuilt with `provider.embedUrl(new URL(href))` at every render.
- Card `href` and embed `href`: `safeHref` AND absolute `http:`/`https:`. Card `image`/`favicon`: `safeImageSrc` (absolute http(s) only), else dropped.
- Embed renders only if: provider key in the consumer's list, `match(url)` true, `embedUrl` non-null, absolute `https:`, and origin ≠ host page origin. Otherwise a plain link.
- `aspectRatio`: finite, clamped to [0.25, 4]; else provider default, else 16/9.
- Feature gating: cards on iff `linkPreview` passed; embeds on iff `embeds` passed. Off → unreachable from paste/menus, and pasted/imported cards/embeds degrade to a paragraph holding one link. Existing blocks always render.
- Paste chooser: only when trimmed plain text is ONE http(s) URL and the caret's paragraph was empty (any container/cell). Alt+F10 focuses it; Escape returns focus and dismisses; typing, caret leaving the paragraph, or any edit to that paragraph dismisses it. `pasteDefault` `'ask'` (default) | `'link'` | `'card'` / `'embed'`.
- Undo: paste-as-link is one step; conversion is a separate step (undo → link). Card result = ONE commit, kind `'other'`, discarded if the paragraph's id no longer holds that same href.
- Card loading/failure announced via an always-mounted `LiveRegion` (Hard rule 10); failure = nothing written, link stays.
- Card markup: ONE `<a target="_blank" rel="noopener noreferrer">`, accessible name = "site — title" (the visible order, WCAG 2.5.3); images `alt=""`, `loading="lazy"`, fixed aspect ratio, hidden locally on error.
- Embed `<iframe>`: provider `sandbox`/`allow`, `referrerpolicy="strict-origin-when-cross-origin"`, `loading="lazy"`, `title` = block title or `"<provider label>: <href>"`. Privacy mode: a `<button>` placeholder; no iframe until clicked.
- HTML contract: card `<a data-link-card href data-title data-description data-site-name data-image data-favicon>`; embed `<figure data-embed data-provider data-aspect-ratio>` containing a link (and, on export, a derived iframe). Markdown: both → `[title](href)` (href when no title).
- Package rules: tokens-only SCSS, no layout props (Rule 4), `:focus-visible`, i18n en + ru for every string, JSDoc on every export, Hard rule 10, test placement (`*.test.ts` Node for pure engine).
- Commits: plain messages ending `(DS-98)` / `(DS-105)` / `(DS-98/105)`; no Co-Authored-By or "Generated with" lines.

## Review Focus

1. Hostile stored/imported blocks — card `href="javascript:…"`, `data-image="data:…"`, embed whose `href` no longer matches its provider, a provider whose `embedUrl` returns `http:` or the host origin → each renders safely as a link / text-only card. (Task 1 + Task 3 tests.)
2. Resolve races — paragraph deleted, edited, undone or converted back while `resolve` is pending; editor unmounts → no write, request aborted. (Task 4 tests.)
3. Paste chooser inside a table cell or callout, and `pasteDefault` conversion there — the new block keeps `parent`/`cell`. (Task 5 tests.)
4. Copy/paste of a card/embed inside the editor keeps the block with fresh ids; into an editor with the feature off it degrades to a link paragraph. (Task 2 + Task 5 tests.)
5. Keyboard over void cards/embeds — arrows move past them, Backspace/Delete removes them like an image, the caret is never lost. (Task 4 tests.)

---

### Task 1: Engine — block types, link-card and embed validation

**Files:**

- Modify: `packages/design-system/src/components/RichText/engine/model.ts` (BlockType + fields + JSDoc)
- Modify: `packages/design-system/src/components/RichText/engine/attachment.ts` (`isVoidBlock` includes both)
- Create: `packages/design-system/src/components/RichText/engine/linkCard.ts`, `linkCard.test.ts`
- Create: `packages/design-system/src/components/RichText/engine/embed.ts`, `embed.test.ts`

**Interfaces — Produces:**

- `BlockType` gains `'linkCard' | 'embed'`. `Block` gains `href?: string; title?: string; description?: string; siteName?: string; image?: string; favicon?: string; provider?: string; aspectRatio?: number` (reuses `width`, `align`). JSDoc each, "only for type …".
- `linkCard.ts`: `isHttpUrl(s: string): boolean` (safeHref-clean and absolute http/https); `safeImageSrc(s: string | undefined): string | undefined`; `interface LinkPreviewData { title: string; description?: string; siteName?: string; image?: string; favicon?: string }`; `createLinkCard(href: string, data: LinkPreviewData, base?: Partial<Block>): Block | null` (null when `href` fails `isHttpUrl`; drops unsafe images; keeps `parent`/`cell` from `base`; trims text fields, caps each at 300 chars); `linkOnlyHref(block: Block): string | null` (a `paragraph` whose text is exactly one link run with an `isHttpUrl` href → that href); `linkParagraph(href: string, text?: string, base?: Partial<Block>): Block`.
- `embed.ts`: `interface EmbedProvider { key: string; label: string; match(url: URL): boolean; embedUrl(url: URL): string | null; aspectRatio?: number; sandbox: string; allow?: string }`; `interface EmbedsConfig { providers: EmbedProvider[]; privacy?: boolean; pasteDefault?: 'ask' | 'link' | 'embed' }`; `embedProviders: { youtube; vimeo; loom; figma }` (frozen); `clampAspectRatio(r: unknown, fallback?: number): number`; `findProvider(href: string, providers: EmbedProvider[]): EmbedProvider | null`; `createEmbed(href: string, provider: EmbedProvider, base?: Partial<Block>): Block`; `resolveEmbed(block: Block, providers: EmbedProvider[] | undefined, hostOrigin?: string): { src: string; sandbox: string; allow?: string; title: string; aspectRatio: number; provider: EmbedProvider } | null` (every rule in Global Constraints; `title` default needs the label, so the caller formats it — return `provider` and let render build the string via i18n).

Provider definitions: verify URL forms and sandbox needs against each provider's embed docs; YouTube uses `https://www.youtube-nocookie.com/embed/<id>` (watch?v=, youtu.be/, /shorts/, /embed/); Vimeo `https://player.vimeo.com/video/<id>`; Loom `https://www.loom.com/embed/<id>` (from /share/); Figma `https://www.figma.com/embed?embed_host=share&url=<encoded>` (file/design/proto/board). Put a one-line source comment per provider.

- [ ] **Step 1: Write failing tests** — `linkCard.test.ts`: `isHttpUrl` true for `https://a.b/x`, false for `/x`, `mailto:a@b`, `javascript:alert(1)`, `java\tscript:x`, `//evil`; `safeImageSrc('data:image/png;base64,x')` undefined; `createLinkCard('javascript:x', {title:'t'})` null; `createLinkCard('https://a.b', {title:'t', image:'/rel.png', favicon:'https://a.b/f.ico'})` has no `image`, keeps `favicon`; a 1000-char title is capped at 300; `linkOnlyHref` true only for a single-link paragraph (false with extra text, two links, mailto link). `embed.test.ts`: each shipped provider maps 2+ real URL forms to the expected https embed URL and rejects a look-alike host (`https://youtube.com.evil.io/watch?v=x`); `resolveEmbed` returns null for unknown key, provider not in list, non-matching href, provider returning `http:`, provider returning `hostOrigin`; `clampAspectRatio(NaN) === 16/9`, `(0.1) === 0.25`, `(10) === 4`, `('2') === 16/9` (non-number → fallback).
- [ ] **Step 2: Run** `npx vitest run src/components/RichText/engine/linkCard.test.ts src/components/RichText/engine/embed.test.ts` from `packages/design-system` → FAIL (modules missing).
- [ ] **Step 3: Implement** model fields, `isVoidBlock`, `linkCard.ts`, `embed.ts`.
- [ ] **Step 4: Run** the two files plus `RichText/engine/attachment.test.ts` and `model.test.ts` → PASS; `npm run typecheck` (in `packages/design-system`) → clean (fix any exhaustive `switch` on BlockType by adding the cases as void blocks).
- [ ] **Step 5: Commit** `feat(RichText): linkCard and embed block types with URL validation (DS-98/105)`.

### Task 2: Serialization and import degrade

**Files:**

- Modify: `RichText/engine/toHtml.ts`, `fromHtml.ts`, `toMarkdown.ts`; `RichText/engine/containers.ts` (or a new `RichText/engine/media.ts`) for the degrade helper
- Test: `RichText/engine/mediaSerialize.test.ts` (new)

**Interfaces — Consumes:** Task 1. **Produces:** `degradeMedia(doc: RichDoc, enabled: { linkCard?: boolean; embed?: boolean }): RichDoc` — every disabled `linkCard`/`embed` becomes `linkParagraph(href, title)` keeping `id`/`parent`/`cell`; same ref when nothing changes. `toHtml(doc, opts?: { embeds?: EmbedProvider[] })` — with providers, an embed's figure also carries the derived `<iframe>` (via `resolveEmbed`); without, figure + link only.

- [ ] **Step 1: Write failing tests**: card → HTML has `a[data-link-card]` with the data-\* attrs and escaped text; `fromHtml(toHtml(doc))` returns an equal card (ids aside); embed round-trips via `data-provider` + link href, and an `<iframe src="https://evil">` inside the figure is ignored (block href/provider from the link only); `<a data-link-card href="javascript:x">` imports as plain text (no link); `data-image="data:…"` dropped on import; Markdown export of both = `[title](href)` / `<href>` form matching existing link export; `degradeMedia` with `{embed:false}` turns an embed inside a table cell into a link paragraph that keeps `parent` and `cell`.
- [ ] **Step 2: Run** the new test file → FAIL.
- [ ] **Step 3: Implement** in the three serializers + `degradeMedia` (engine only; the editor wiring is Task 4).
- [ ] **Step 4: Run** new tests + `serializeRoundtrip.test.ts`, `fromHtml.test.ts`, `toHtml.test.ts`, `toMarkdown.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(RichText): serialize link cards and embeds; degrade when off (DS-98/105)`.

### Task 3: Read-only rendering — `RichTextLinkCard`, `RichTextEmbed`, `RichText.embeds`

**Files:**

- Create: `RichText/RichTextLinkCard.tsx`, `RichText/RichTextEmbed.tsx`, `RichText/RichTextMedia.module.scss` (+ tokens in `RichText.tokens.scss`)
- Modify: `RichText/engine/renderDoc.tsx` (cases; `RenderDocOptions.embeds?: EmbedsConfig`), `RichText/RichText.tsx` (`embeds?: EmbedsConfig` prop, JSDoc), `src/i18n/messages.ts`, `en.ts`, `ru.ts`
- Test: `RichText/RichTextMedia.test.tsx` (new)

**Interfaces — Consumes:** Task 1 (`resolveEmbed`, `safeImageSrc`, `isHttpUrl`). **Produces:** `RichTextLinkCard({ block, editable, renderLink? })`, `RichTextEmbed({ block, embeds, editable })` used by `renderDoc` for both surfaces; i18n keys `richText.embedTitle` (`"{provider}: {url}"`), `richText.embedLoad` (privacy button, e.g. "Load {provider} content"), `richText.embedPrivacyNote`.

- [ ] **Step 1: Write failing tests**: card renders exactly one `<a>` with `target="_blank"`, `rel` containing `noopener` and `noreferrer`, accessible name = title + site (`getByRole('link', { name: /Title.*Site/ })`); description visible; image `alt=""` + `loading="lazy"`; firing `error` on the image removes it; a stored card with `image: 'javascript:x'` renders no img; with `href` unsafe → renders text, no link. Embed with `embeds={{providers:[embedProviders.youtube]}}` renders an iframe with expected `src`, `sandbox`, `referrerpolicy`, `loading="lazy"`, `title`; without `embeds` or with a non-matching href → a plain link, no iframe; `privacy: true` → a button, no iframe until click, then iframe; `aspectRatio` applied as a CSS custom property / `aspect-ratio` style within [0.25, 4].
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**. Card layout is the builder's (tokens only, no layout props on the component root beyond Rule 4). Respect `renderLink` the same way inline links do (substitution wraps the card body).
- [ ] **Step 4: Run** new test + `RichText.test.tsx`, `renderDoc.test.tsx`, `src/i18n` tests, `npm run lint:css` → PASS.
- [ ] **Step 5: Commit** `feat(RichText): render link cards and provider embeds (DS-98/105)`.

### Task 4: Editor — props, conversions, block menu, card resolution

**Files:**

- Modify: `RichTextEditor/RichTextEditor.tsx` (props `linkPreview?: LinkPreviewConfig`, `embeds?: EmbedsConfig`; `enabled` flags; pass `embeds` to renderDoc; LiveRegion; block-menu actions), `RichTextEditor/RichTextBlockMenu.tsx`, `RichTextEditor/commands.ts`
- Create: `RichTextEditor/useLinkPreview.ts`, `RichTextEditor/RichTextEditor.media.test.tsx`
- Embed resize/align: reuse `RichTextImageResizer` / attachment align controls for `embed` blocks (width as for images).

**Interfaces — Consumes:** Tasks 1–3. **Produces:**

- `interface LinkPreviewConfig { resolve(url: string, signal: AbortSignal): Promise<LinkPreviewData | null>; pasteDefault?: 'ask' | 'link' | 'card' }` (exported).
- commands: `toLinkCard(doc, blockId, href, data): RichDoc`, `toEmbed(doc, blockId, provider): RichDoc`, `toLink(doc, blockId): RichDoc` (card/embed → `linkParagraph(href, title)`), each keeping id/parent/cell, no-op (same ref) when the block isn't the expected shape.
- `useLinkPreview({ resolve, getDoc, commit, announce })` → `{ request(blockId: string, href: string): void; pending: ReadonlySet<string>; cancel(blockId: string): void }`; aborts all on unmount; a result commits `toLinkCard` only if `linkOnlyHref(block) === href` (or, for refresh, the block is still a card with that href).
- Block menu actions `'showAsCard' | 'embed' | 'showAsLink' | 'refreshPreview'` shown per the spec (link-only paragraph: card if enabled, embed if a provider matches; card: link + refresh; embed: link).

- [ ] **Step 1: Write failing tests** (jsdom, fake `resolve` with a controllable promise): "Show as card" → pending marker on the paragraph (`data-link-preview-loading`), LiveRegion text "Loading preview…", then one commit with a `linkCard`; undo restores the link paragraph; `resolve` → `null` → no commit, LiveRegion "Couldn't load a preview", link stays; delete the paragraph while pending → signal aborted, no commit; edit the paragraph text while pending → no commit; unmount while pending → aborted; "Refresh preview" replaces the snapshot, failure keeps the old one; "Show as link" on a card and an embed; "Embed" only offered when a provider matches; with `linkPreview` absent the card action is absent; Review Focus 5: ArrowDown/ArrowUp across a card and an embed keep a caret, Backspace after a card removes it like an image; an embed block shows the resize handle and align controls like an image.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**. Add `linkCard: !!linkPreview` and `embed: !!embeds` to the editor's `enabled` memo and apply `degradeMedia(fragment, enabled)` wherever pasted/imported fragments already go through `degradeContainers(` (grep in `RichTextEditor/`, incl. `slashItems.tsx`). LiveRegion is always mounted when `linkPreview` is passed (Hard rule 10; follow the existing upload/table LiveRegion pattern). i18n keys `richTextEditor.showAsCard`, `.embed`, `.showAsLink`, `.refreshPreview`, `.previewLoading`, `.previewFailed`.
- [ ] **Step 4: Run** new test + `RichTextEditor.test.tsx`, `RichTextBlockMenu.test.tsx`, `commands.test.ts`, `RichTextImageResizer.test.tsx` → PASS.
- [ ] **Step 5: Commit** `feat(RichTextEditor): convert links to cards and embeds; resolve previews locally (DS-98/105)`.

### Task 5: Paste chooser

**Files:**

- Create: `RichTextEditor/RichTextPasteChooser.tsx`, `RichTextEditor/RichTextEditor.pasteChooser.test.tsx`
- Modify: `RichTextEditor/RichTextEditor.tsx` (paste handler near the autolink branch; Alt+F10 routing alongside the table toolbar; dismissal)

**Interfaces — Consumes:** Task 4 (`toEmbed`, `useLinkPreview.request`, `findProvider`). **Produces:** nothing public.

- [ ] **Step 1: Write failing tests**: pasting `https://youtu.be/abc` into an empty paragraph → a link paragraph (commit 1) + chooser with "Link", "Card", "Embed" (only enabled/applicable ones; no chooser when none apply beyond Link); focus stays in the editor; Alt+F10 focuses the chooser's first item; Escape returns focus to the paragraph and closes; choosing Embed → embed block (commit 2), undo → link, undo → empty; typing a character closes it; moving the caret to another block closes it; a remote `value` change editing that paragraph closes it, one editing another block keeps it; not shown for two URLs, for a URL pasted into a non-empty paragraph, for `mailto:`; inside a table cell and inside a callout the chooser works and the resulting card/embed keeps `parent`/`cell` (Review Focus 3); `pasteDefault: 'embed'` converts immediately with no chooser (two undo steps); `linkPreview.pasteDefault: 'card'` starts resolution immediately; HTML paste of a card/embed from another editor with the feature off lands as a link paragraph (Review Focus 4).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** using the DS menu primitives the table toolbar/slash menu already use (roving focus, i18n labels `richTextEditor.pasteAsLink|Card|Embed`, `aria-label` `richTextEditor.pasteOptions`).
- [ ] **Step 4: Run** new test + `RichTextEditor.tableToolbar.test.tsx` (Alt+F10 in a table still goes to the table toolbar when no chooser is open) → PASS.
- [ ] **Step 5: Commit** `feat(RichTextEditor): paste chooser for link, card or embed (DS-98/105)`.

### Task 6: Public API, docs, playground, gates

**Files:**

- Modify: `RichText/index.ts`, `RichTextEditor/index.ts`, `src/index.ts` (export `embedProviders`; types `EmbedProvider`, `EmbedsConfig`, `LinkPreviewConfig`, `LinkPreviewData`), `src/publicApi.test.ts` if it enumerates
- Modify: `docs/components/RichTextEditor.md` (Link cards, Embeds sections; keys; props via `npm run build:docs`; anti-patterns: "don't put iframe URLs in documents", "return proxied image URLs from resolve", "don't share paste-chooser state"), `docs/components/RichText.md` (`embeds` prop; rendering), Stored format section (both block types, fields, no stored iframe URL, no stored status)
- Modify: `packages/playground/src/pages/components/RichTextEditorDemo.tsx` and `RichTextDemo.tsx` (mock `resolve` with a delay + one failing URL; all four providers; a privacy-mode example)
- Modify: `packages/design-system/size-budgets.json` only if `npm run size` fails after a fresh build (state old/new).

- [ ] **Step 1:** exports + docs + demos.
- [ ] **Step 2: Run gates** from repo root: `make test && make build-lib && make lint && npm run format:check`; then `npm run size` in `packages/design-system`; then the playground focus-ring/touch sweeps: `npx playwright test tests/focus-ring-geometry.spec.ts tests/touch-hit-area-no-overlap.spec.ts -g "rich-text"` → all pass.
- [ ] **Step 3: Commit** `docs(RichTextEditor): link cards and embeds; playground demos (DS-98/105)`.
