// useLinkPreview.ts — LOCAL card loading for "Show as card" / "Refresh preview" (DS-98).
// Nothing is written while `resolve` runs; a result is ONE commit, discarded unless the
// block still holds the same href. Several blocks may resolve at once, keyed by id.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Block, RichDoc } from '../RichText/engine/model';
import { linkOnlyHref, type LinkPreviewData } from '../RichText/engine/linkCard';
import { toLinkCard } from './commands';

/** The `linkPreview` consumer config of `RichTextEditor`. Passing it turns link cards on. */
export interface LinkPreviewConfig {
  /**
   * Resolve a preview for `url` (the DS never fetches). `null` or a rejection = no
   * card: nothing is written and the link stays. Abort when `signal` fires (the
   * paragraph was edited / removed, the request was replaced, or the editor unmounted).
   * The promise owns any timeout.
   */
  resolve(url: string, signal: AbortSignal): Promise<LinkPreviewData | null>;
  /** What pasting a lone URL into an empty paragraph does. Default `'ask'` (offer a choice). */
  pasteDefault?: 'ask' | 'link' | 'card';
}

/** Which live-region message to show: `'done'` clears it. */
export type LinkPreviewAnnouncement = 'loading' | 'failed' | 'done';

const holds = (b: Block | undefined, href: string) =>
  !!b && (linkOnlyHref(b) === href || (b.type === 'linkCard' && b.href === href));

/**
 * INTERNAL. Runs `resolve` per block id; `pending` drives the loading marker. A result
 * commits `toLinkCard` only when the block is still a link-only paragraph (or, for a
 * refresh, a card) on the same href. Requests whose block stops holding the href in
 * `doc` are aborted; all are aborted on unmount.
 */
export function useLinkPreview({
  resolve,
  doc,
  getDoc,
  commit,
  announce,
}: {
  resolve: LinkPreviewConfig['resolve'] | undefined;
  /** The rendered doc — a request whose block no longer holds its href is aborted. */
  doc: RichDoc;
  /** The synchronously-latest doc, read when a result lands. */
  getDoc: () => RichDoc;
  /** One commit (kind `'other'`) of the doc with the card in place. */
  commit: (doc: RichDoc, blockId: string) => void;
  announce: (what: LinkPreviewAnnouncement) => void;
}): {
  request(blockId: string, href: string): void;
  pending: ReadonlySet<string>;
  cancel(blockId: string): void;
} {
  const reqs = useRef(new Map<string, { href: string; ac: AbortController }>());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const sync = () => setPending(new Set(reqs.current.keys()));
  // Latest callbacks, so an in-flight result never calls a stale closure.
  const cb = useRef({ resolve, getDoc, commit, announce });
  cb.current = { resolve, getDoc, commit, announce };

  const cancel = useCallback((blockId: string) => {
    const r = reqs.current.get(blockId);
    if (!r) return;
    r.ac.abort();
    reqs.current.delete(blockId);
    sync();
  }, []);

  const request = useCallback((blockId: string, href: string) => {
    const run = cb.current.resolve;
    if (!run) return;
    reqs.current.get(blockId)?.ac.abort();
    const ac = new AbortController();
    const mine = { href, ac };
    reqs.current.set(blockId, mine);
    sync();
    cb.current.announce('loading');
    const settle = (data: LinkPreviewData | null) => {
      if (reqs.current.get(blockId) !== mine) return; // replaced or cancelled
      reqs.current.delete(blockId);
      sync();
      const { getDoc: get, commit: put, announce: say } = cb.current;
      if (!data) return say('failed');
      const before = get();
      if (
        !holds(
          before.blocks.find((b) => b.id === blockId),
          href,
        )
      )
        return say('done');
      const next = toLinkCard(before, blockId, href, data);
      if (next !== before) put(next, blockId);
      say(next === before ? 'failed' : 'done');
    };
    new Promise<LinkPreviewData | null>((ok) => ok(run(href, ac.signal))).then(
      (d) => settle(d ?? null),
      () => settle(null),
    );
  }, []);

  // Edited, converted, moved out of existence → abort (its result would be discarded anyway).
  useEffect(() => {
    for (const [id, r] of [...reqs.current])
      if (
        !holds(
          doc.blocks.find((b) => b.id === id),
          r.href,
        )
      )
        cancel(id);
  }, [doc, cancel]);

  useEffect(() => {
    const map = reqs.current;
    return () => {
      for (const r of map.values()) r.ac.abort();
      map.clear();
    };
  }, []);

  return { request, pending, cancel };
}
