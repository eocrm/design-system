// pasteMarkdown.ts — the `pasteMarkdown` converter (DS-110). Reached ONLY through the
// editor's dynamic import(), so the Markdown parser stays out of every RichTextEditor
// bundle until a paste needs it; pasteMarkdown.test.ts guards against a static import.
import type { RichDoc } from '../RichText/engine/model';
import { fromMarkdown } from '../RichText/engine/fromMarkdown';
import { linkifyRuns } from '../RichText/engine/autolink';

/**
 * `md` parsed into a fragment. With `autolink`, bare URLs in text runs (not code, not
 * already links, not code blocks) become links, as on a plain-text paste.
 */
export function markdownFragment(md: string, { autolink }: { autolink: boolean }): RichDoc {
  const doc = fromMarkdown(md);
  if (!autolink) return doc;
  return {
    blocks: doc.blocks.map((b) =>
      b.type === 'code_block' || !b.inlines.length
        ? b
        : {
            ...b,
            inlines: b.inlines.flatMap((r) =>
              r.marks.some((m) => m.type === 'link' || m.type === 'code')
                ? [r]
                : linkifyRuns(r.text).map((x) => ({ ...x, marks: [...r.marks, ...x.marks] })),
            ),
          },
    ),
  };
}
