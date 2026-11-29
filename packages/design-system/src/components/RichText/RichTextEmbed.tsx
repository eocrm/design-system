// RichTextEmbed.tsx — a provider iframe, rebuilt from the provider definition at every
// render (the iframe URL is never stored). Anything that fails a guard is a plain link.
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Button } from '../Button';
import { useTranslation } from '../../i18n';
import type { Block } from './engine/model';
import { resolveEmbed, type EmbedsConfig } from './engine/embed';
import { isHttpUrl } from './engine/linkCard';
import { safeHref } from './engine/safeHref';
import styles from './RichTextMedia.module.scss';

/**
 * Renders an `embed` block: an iframe (or, with `embeds.privacy`, a click-to-load button
 * first) when a provider in `embeds` accepts the href; otherwise a plain link. Privacy
 * consent lives in this instance, so the caller keys it on provider + href. During SSR
 * (no `window`, so no host origin for the same-origin guard) it renders the plain link.
 * When `editable`, the plain link does not navigate and is no tab stop (as a card's).
 * @internal
 */
export function RichTextEmbed({
  block,
  embeds,
  editable,
}: {
  block: Block;
  embeds?: EmbedsConfig;
  editable?: boolean;
}) {
  const t = useTranslation();
  const noteId = useId();
  const [loaded, setLoaded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  // The privacy button unmounts on click; hand focus to the iframe it revealed.
  useEffect(() => {
    if (loaded) frame.current?.focus();
  }, [loaded]);
  const href = block.href && isHttpUrl(block.href) ? safeHref(block.href) : undefined;
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const embed = resolveEmbed(block, embeds?.providers, origin);
  if (!embed) {
    const label = block.title || block.href || '';
    return href ? (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={editable ? -1 : undefined}
        onClick={editable ? (e) => e.preventDefault() : undefined}
      >
        {label}
      </a>
    ) : (
      <span>{label}</span>
    );
  }
  const name = embed.provider.label;
  const style = {
    '--rich-text-embed-ratio': embed.aspectRatio,
  } as CSSProperties;
  // Stored width, applied like the image attachment's width attribute (data, not stylesheet).
  if (Number.isFinite(block.width) && (block.width as number) > 0) style.width = block.width;
  return (
    // data-embed-box: the editor's resize handle measures this box (as it does an image).
    <div className={styles.embed} style={style} data-embed-box="">
      {embeds?.privacy && !loaded ? (
        <div className={styles.embedPrivacy}>
          <Button
            variant="secondary"
            // The visible label plus which embed, so several buttons are told apart.
            aria-label={`${t('richText.embedLoad', { provider: name })} — ${block.title || (href ? new URL(href).host : '')}`}
            aria-describedby={noteId}
            onClick={() => setLoaded(true)}
          >
            {t('richText.embedLoad', { provider: name })}
          </Button>
          <span id={noteId}>{t('richText.embedPrivacyNote')}</span>
        </div>
      ) : (
        <iframe
          ref={frame}
          className={styles.embedFrame}
          src={embed.src}
          sandbox={embed.sandbox}
          allow={embed.allow}
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          title={embed.title || t('richText.embedTitle', { provider: name, url: href ?? '' })}
        />
      )}
    </div>
  );
}
