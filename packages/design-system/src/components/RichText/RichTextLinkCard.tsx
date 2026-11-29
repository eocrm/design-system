// RichTextLinkCard.tsx — a stored link-preview snapshot as ONE link (one tab stop, one name).
// Pure presentational; every URL is re-validated here, so a hostile stored block can't inject one.
import { useId, useState } from 'react';
import type { Block } from './engine/model';
import { isHttpUrl, safeImageSrc } from './engine/linkCard';
import { safeHref } from './engine/safeHref';
import type { RenderLink } from './engine/renderLink';
import styles from './RichTextMedia.module.scss';

/** A card image/favicon: decorative, lazy, and dropped locally when it fails to load. */
function CardImage({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      className={className}
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Renders a `linkCard` block. Accessible name = "site — title" (the visible order, WCAG 2.5.3); the description is
 * the link's description. An unsafe `href` renders the title as text. When `editable`, a
 * click does not navigate (the editor selects the block instead) and the link is no tab
 * stop (Tab would land on a link that does nothing).
 * @internal
 */
export function RichTextLinkCard({
  block,
  editable,
  renderLink,
}: {
  block: Block;
  editable?: boolean;
  renderLink?: RenderLink;
}) {
  const descId = useId();
  const href = block.href && isHttpUrl(block.href) ? safeHref(block.href) : undefined;
  const image = safeImageSrc(block.image);
  const favicon = safeImageSrc(block.favicon);
  const title = block.title || block.href || '';
  const body = (
    <>
      <span className={styles.cardText}>
        {(block.siteName || favicon) && (
          <span className={styles.cardSite}>
            {favicon && <CardImage key={favicon} src={favicon} className={styles.cardFavicon} />}
            {block.siteName}
          </span>
        )}
        <span className={styles.cardTitle}>{title}</span>
        {block.description && (
          <span id={descId} className={styles.cardDescription}>
            {block.description}
          </span>
        )}
      </span>
      {image && <CardImage key={image} src={image} className={styles.cardImage} />}
    </>
  );
  if (!href) return <span className={styles.card}>{body}</span>;
  const link = (
    <a
      className={styles.card}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-link-card=""
      aria-label={[block.siteName, title].filter(Boolean).join(' — ')}
      aria-describedby={block.description ? descId : undefined}
      tabIndex={editable ? -1 : undefined}
      onClick={editable ? (e) => e.preventDefault() : undefined}
    >
      {body}
    </a>
  );
  if (editable || !renderLink) return link;
  return <>{renderLink({ href, text: title }, link)}</>;
}
