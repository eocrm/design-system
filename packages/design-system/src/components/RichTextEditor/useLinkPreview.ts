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

/** The live-region state: `'loading'` while any request runs, else the last outcome. */
export type LinkPreviewStatus = 'loading' | 'failed' | '';

// What a request expects its block to stay: a link-only paragraph (exact text + href)
// for "Show as card", a card on the href for "Refresh preview". Any other state of the
// block (an edit, an undo, a conversion, a removal) cancels the request.
const shapeOf = (b: Block | undefined): string | null => {
  if (!b) return null;
  if (b.type === 'linkCard') return b.href ? `card\0${b.href}` : null;
  const href = linkOnlyHref(b);
  return href ? `link\0${href}\0${b.inlines.map((r) => r.text).join('')}` : null;
};
const hrefOf = (b: Block | undefined) =>
  b?.type === 'linkCard' ? (b.href ?? null) : b ? linkOnlyHref(b) : null;

/**
 * INTERNAL. Runs `resolve` per block id; `pending` drives the loading marker and
 * `status` the live region. A request snapshots its block's shape (see `shapeOf`); a
 * result commits `toLinkCard` only if the block still has exactly that shape. Requests
 * whose block changes in `doc` are aborted, as are all of them when `resolve` goes away
 * or the editor unmounts.
 */
export function useLinkPreview({
  resolve,
  doc,
  getDoc,
  commit,
}: {
  resolve: LinkPreviewConfig['resolve'] | undefined;
  /** The rendered doc — a request whose block changed is aborted. */
  doc: RichDoc;
  /** The synchronously-latest doc, read at request time and when a result lands. */
  getDoc: () => RichDoc;
  /** One commit (kind `'other'`) of the doc with the card in place. */
  commit: (doc: RichDoc, blockId: string) => void;
}): {
  request(blockId: string, href: string): void;
  pending: ReadonlySet<string>;
  status: LinkPreviewStatus;
  cancel(blockId: string): void;
  /** Drop a `'failed'` outcome so it is never re-announced (e.g. when the paste chooser opens). */
  clearFailed(): void;
} {
  const reqs = useRef(new Map<string, { shape: string; ac: AbortController }>());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [failed, setFailed] = useState(false);
  const sync = () => setPending(new Set(reqs.current.keys()));
  // Latest callbacks, so an in-flight result never calls a stale closure.
  const cb = useRef({ resolve, getDoc, commit });
  cb.current = { resolve, getDoc, commit };

  const cancel = useCallback((blockId: string) => {
    const r = reqs.current.get(blockId);
    if (!r) return;
    r.ac.abort();
    reqs.current.delete(blockId);
    sync();
  }, []);
  const cancelAll = useCallback(() => {
    for (const id of [...reqs.current.keys()]) cancel(id);
  }, [cancel]);

  const request = useCallback((blockId: string, href: string) => {
    const run = cb.current.resolve;
    const b = cb.current.getDoc().blocks.find((x) => x.id === blockId);
    const shape = shapeOf(b);
    if (!run || !shape || hrefOf(b) !== href) return;
    reqs.current.get(blockId)?.ac.abort();
    const ac = new AbortController();
    const mine = { shape, ac };
    reqs.current.set(blockId, mine);
    sync();
    setFailed(false);
    const settle = (data: LinkPreviewData | null) => {
      if (reqs.current.get(blockId) !== mine) return; // replaced or cancelled
      reqs.current.delete(blockId);
      sync();
      const before = cb.current.getDoc();
      const next =
        data && shapeOf(before.blocks.find((x) => x.id === blockId)) === shape
          ? toLinkCard(before, blockId, href, data)
          : before;
      // A failure is announced once: any success, a new request or `clearFailed` drops it.
      if (next !== before) {
        setFailed(false);
        cb.current.commit(next, blockId);
      } else if (!data) setFailed(true);
    };
    new Promise<LinkPreviewData | null>((ok) => ok(run(href, ac.signal))).then(
      (d) => settle(d ?? null),
      () => settle(null),
    );
  }, []);

  // Edited, undone, converted, moved out of existence → abort (its result would be discarded).
  useEffect(() => {
    for (const [id, r] of [...reqs.current])
      if (shapeOf(doc.blocks.find((b) => b.id === id)) !== r.shape) cancel(id);
  }, [doc, cancel]);

  // Cards switched off mid-flight.
  const on = !!resolve;
  useEffect(() => {
    if (!on) cancelAll();
  }, [on, cancelAll]);

  useEffect(() => cancelAll, [cancelAll]);

  const clearFailed = useCallback(() => setFailed(false), []);
  return {
    request,
    pending,
    status: pending.size ? 'loading' : failed ? 'failed' : '',
    cancel,
    clearFailed,
  };
}
