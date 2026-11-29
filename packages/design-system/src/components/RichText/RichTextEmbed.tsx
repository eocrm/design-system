// RichTextEmbed.tsx — a provider iframe, rebuilt from the provider definition at every
// render (the iframe URL is never stored). Anything that fails a guard is a plain link.
import { useState, type CSSProperties } from 'react';
import { Button } from '../Button';
import { useTranslation } from '../../i18n';
import type { Block } from './engine/model';
import { resolveEmbed, type EmbedsConfig } from './engine/embed';
import { isHttpUrl } from './engine/linkCard';
import { safeHref } from './engine/safeHref';
import styles from './RichTextMedia.module.scss';

/**
 * Renders an `embed` block: an iframe (or, with `embeds.privacy`, a click-to-load button
 * first) when a provider in `embeds` accepts the href; otherwise a plain link.
 * @internal
 */
export function RichTextEmbed({ block, embeds }: { block: Block; embeds?: EmbedsConfig }) {
  const t = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const href = block.href && isHttpUrl(block.href) ? safeHref(block.href) : undefined;
  const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const embed = resolveEmbed(block, embeds?.providers, origin);
  if (!embed) {
    const label = block.title || block.href || '';
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
    ) : (
      <span>{label}</span>
    );
  }
  const name = embed.provider.label;
  const style = {
    '--rich-text-embed-ratio': embed.aspectRatio,
    ...(Number.isFinite(block.width) && (block.width as number) > 0
      ? { '--rich-text-embed-width': `${block.width}px` }
      : {}),
  } as CSSProperties;
  return (
    <div className={styles.embed} style={style}>
      {embeds?.privacy && !loaded ? (
        <div className={styles.embedPrivacy}>
          <Button variant="secondary" onClick={() => setLoaded(true)}>
            {t('richText.embedLoad', { provider: name })}
          </Button>
          <span>{t('richText.embedPrivacyNote')}</span>
        </div>
      ) : (
        <iframe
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
