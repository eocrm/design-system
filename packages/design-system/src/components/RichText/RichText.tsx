import { forwardRef, useId, type HTMLAttributes } from 'react';
import clsx from 'clsx';
import type { RichDoc } from './engine/model';
import { renderDoc } from './engine/renderDoc';
import type { RenderLink } from './engine/renderLink';
import type { RenderMention } from './engine/renderMention';
import type { EmbedsConfig } from './engine/embed';
import type { RichTextImageActivateHandler } from './RichTextAttachment';
import { imageMaxHeightStyle } from './imageMaxHeightStyle';
import styles from './RichText.module.scss';

export interface RichTextProps extends HTMLAttributes<HTMLDivElement> {
  /** The document to render. Build one with `emptyDoc()` / `createBlock()` or the transforms. */
  value: RichDoc;
  /**
   * Substitute how a link renders. Called per link with `{ href, text }` and the
   * default `<a>` node; return your own node (e.g. a task/member chip) or the
   * `defaultNode` to keep the standard anchor. Render-time only — the document
   * model is unchanged, so serialization still emits a plain link.
   *
   * Prose link styling (accent colour + underline) applies to BARE anchors
   * only: an `<a>` you return with any `className` — including a DS `<Link>` —
   * keeps its own decoration and colour entirely (#570).
   *
   * @remarks Keep it cheap — it runs on every render. Don't block on a network
   * call inside `renderLink`; return a component that fetches/caches the lookup
   * itself (or falls back to `defaultNode` while loading).
   */
  renderLink?: RenderLink;
  /**
   * Substitute how an `@`-mention renders. Called per mention with `{ id, label }`
   * and the default mention span; return your own node (e.g. an interactive member
   * chip / popover trigger) or the `defaultNode` to keep the standard
   * non-interactive span. Render-time only — the document model is unchanged, so
   * serialization still emits the mention mark. Composes with `renderLink`.
   *
   * @remarks Keep it cheap — it runs on every render. Don't block on a network
   * call inside `renderMention`; return a component that fetches/caches the lookup
   * itself (or falls back to `defaultNode` while loading).
   */
  renderMention?: RenderMention;
  /**
   * Maximum DISPLAYED height of image attachments, in px. Default: the
   * `--size-rich-text-image-max-height` token (480px). A taller image shrinks
   * (width follows, aspect preserved) — render-time only; stored `width`/`height`
   * are unchanged, so existing documents need no migration. There is no "off":
   * pass a large value to effectively remove the cap.
   */
  imageMaxHeight?: number;
  /**
   * Make inline images keyboard-operable triggers (e.g. to open a `Lightbox`).
   * When set, each ready image attachment renders inside a native
   * `<button type="button">` named "Open image: <alt or file name>"; click,
   * Enter and Space focus the button, then call this with `{ src, alt }` and
   * it — so an overlay that restores focus on close (e.g. `Lightbox`) returns there. Unset: the plain `<img>`, unchanged.
   * Pass a stable reference (`useCallback`): a new function each render
   * rebuilds every attachment block.
   */
  onImageActivate?: RichTextImageActivateHandler;
  /**
   * Turns media embeds on: an `embed` block renders as a sandboxed iframe only when its
   * `provider` is in `providers` and the provider accepts its URL (the iframe URL is
   * rebuilt here, never stored). `privacy` shows a click-to-load button first. Without
   * it, or on any mismatch, an embed renders as a plain link. Link cards need no config.
   * Pass a stable reference: a new object each render rebuilds every embed block.
   */
  embeds?: EmbedsConfig;
  /**
   * Make checklist checkboxes operable. Called with the item's block id and its
   * NEW checked state; update `value` yourself (RichText stays controlled-by-value,
   * so the box snaps back if you don't). Unset: checkboxes are `disabled` — the
   * state shows but can't be changed.
   */
  onToggleCheck?: (blockId: string, checked: boolean) => void;
}

/**
 * Read-only renderer for a `RichDoc` (paragraphs, headings, lists, checklists, quotes, code blocks, dividers, callouts, toggles, tables, inline marks) on the in-house engine.
 * @see docs/components/RichText.md
 */
export const RichText = forwardRef<HTMLDivElement, RichTextProps>(function RichText(
  {
    value,
    renderLink,
    renderMention,
    onImageActivate,
    embeds,
    onToggleCheck,
    imageMaxHeight,
    className,
    style,
    ...props
  },
  ref,
) {
  const idPrefix = useId();
  // {...props} last so the consumer can override anything except the composed
  // className and style (Pattern A — consumer wins).
  return (
    <div
      ref={ref}
      className={clsx(styles.root, className)}
      style={imageMaxHeightStyle(imageMaxHeight, style)}
      {...props}
    >
      {renderDoc(value, {
        renderLink,
        renderMention,
        onImageActivate,
        embeds,
        onToggleCheck,
        idPrefix,
      })}
    </div>
  );
});
