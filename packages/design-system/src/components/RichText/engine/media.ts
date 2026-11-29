// media.ts — turn link cards / embeds into plain link paragraphs when their feature is off.
import type { RichDoc } from './model';
import { linkParagraph } from './linkCard';

/**
 * Replace every `linkCard` / `embed` whose feature is not enabled with a paragraph holding
 * one link (text = title, else the href), keeping `id`/`parent`/`cell`. Returns the same
 * `doc` reference when nothing changes.
 */
export function degradeMedia(
  doc: RichDoc,
  enabled: { linkCard?: boolean; embed?: boolean },
): RichDoc {
  let changed = false;
  const blocks = doc.blocks.map((b) => {
    const off =
      (b.type === 'linkCard' && !enabled.linkCard) || (b.type === 'embed' && !enabled.embed);
    if (!off || !b.href) return b;
    changed = true;
    return linkParagraph(b.href, b.title, b);
  });
  return changed ? { ...doc, blocks } : doc;
}
