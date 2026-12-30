import {
  forwardRef,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type UIEvent,
} from 'react';
import clsx from 'clsx';
import { useTranslation } from '../../i18n';
import { tokenize, unknownVariables } from './liquidTokenizer';
import { getCaretCoordinates } from './caretCoordinates';
import { DEFAULT_LIQUID_FILTERS } from './liquidFilters';
import {
  applySnippet,
  snippetsFor,
  ALL_LIQUID_TAGS,
  LIQUID_TAG_SNIPPETS,
  type LiquidTagSnippetId,
} from './liquidTags';
import { HighlightLayer } from './HighlightLayer';
import { insertIntoField } from '../_internal/insertIntoField';
import { SuggestionMenu, suggestionOptionId } from '../_internal/SuggestionMenu';
import { InsertVariableMenu } from './InsertVariableMenu';
import { InsertTagMenu } from './InsertTagMenu';
import { PreviewPane } from './PreviewPane';
import {
  useLiquidAutocomplete,
  applyCompletion,
  getAutocompleteContext,
  QUERY_CHAR,
} from './useLiquidAutocomplete';
import type { LiquidEditorProps, LiquidVariable } from './types';
import styles from './LiquidEditor.module.scss';

// Keys the autocomplete menu owns while open — handled in keyDown, so key-up
// must not recompute (which would reset the active suggestion).
const MENU_NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape']);

/** Re-applies `{%-` / `-%}` whitespace control to a snippet's opening tag. */
function withDashes(template: string, open: boolean, close: boolean): string {
  let t = template;
  if (open) t = t.replace(/^\{%/, '{%-');
  if (close) t = t.replace('%}', '-%}');
  return t;
}

/**
 * Liquid template editor: highlighting, gutter, variable- and tag-insert menus, autocomplete, unknown-variable flagging and a controlled preview pane.
 * @see docs/components/LiquidEditor.md
 */
export const LiquidEditor = forwardRef<HTMLTextAreaElement, LiquidEditorProps>(
  function LiquidEditor(
    {
      value,
      onChange,
      variables = [],
      variablePathLabels,
      flagUnknownVariables = true,
      invalid = false,
      error,
      preview,
      previewStatus = 'idle',
      previewPlacement = 'bottom',
      showLineNumbers = true,
      showToolbar = true,
      toolbarActions,
      tags = ALL_LIQUID_TAGS,
      filters = DEFAULT_LIQUID_FILTERS,
      minRows = 4,
      maxRows,
      readOnly = false,
      disabled = false,
      id,
      name,
      placeholder,
      className,
      ...aria
    },
    ref,
  ) {
    const t = useTranslation();
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    // The highlight <pre> is rendered by HighlightLayer (which doesn't forward a
    // ref), so scroll-sync resolves it from the editor-stack container instead.
    const editorStackRef = useRef<HTMLDivElement | null>(null);
    const gutterRef = useRef<HTMLDivElement | null>(null);
    const reactId = useId();
    const listboxId = `${reactId}-listbox`;
    const footerId = `${reactId}-footer`;

    // Merge the external ref with the internal one so this component can both
    // expose the textarea to consumers AND drive it (caret restore, autoresize).
    const setRefs = useCallback(
      (node: HTMLTextAreaElement | null) => {
        textareaRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref],
    );

    const knownCodes = useMemo(() => new Set(variables.map((v) => v.code)), [variables]);

    const tokens = useMemo(
      () => tokenize(value, flagUnknownVariables ? knownCodes : undefined),
      [value, flagUnknownVariables, knownCodes],
    );

    const unknowns = useMemo(
      () => (flagUnknownVariables ? unknownVariables(value, knownCodes) : []),
      [value, flagUnknownVariables, knownCodes],
    );

    const lineCount = useMemo(() => value.split('\n').length, [value]);

    const tagDescriptions = useMemo(
      () =>
        Object.fromEntries(
          LIQUID_TAG_SNIPPETS.map((s) => [s.id, t(`liquidEditor.tagDescription.${s.id}`)]),
        ) as Record<LiquidTagSnippetId, string>,
      [t],
    );

    const interactive = !readOnly && !disabled;
    const {
      state: ac,
      recompute,
      move,
      close,
    } = useLiquidAutocomplete({
      variables,
      filters,
      enabled: interactive,
      tags,
      tagDescriptions,
    });

    const [anchorRect, setAnchorRect] = useState({ top: 0, left: 0, height: 0, width: 0 });

    // The caret rect as a Floating UI virtual element.
    const caretReference = useMemo(() => {
      const { top, left, width, height } = anchorRect;
      return { getBoundingClientRect: () => new DOMRect(left, top, width, height) };
    }, [anchorRect]);

    // #304: the known variable whose reference the caret sits on (exact
    // dotted-path match only) — drives the footer description line.
    const [caretVar, setCaretVar] = useState<LiquidVariable | null>(null);

    const resolveCaretVar = useCallback(
      (nextValue: string, caret: number): LiquidVariable | null => {
        const ctx = getAutocompleteContext(nextValue, caret);
        // Only variable positions describe a variable — a caret after `|` is
        // naming a filter, even if the word happens to match a variable code.
        if (!ctx || ctx.kind !== 'variable') return null;
        let end = caret;
        while (end < nextValue.length && QUERY_CHAR.test(nextValue[end])) end += 1;
        const word = nextValue.slice(ctx.wordStart, end);
        return variables.find((v) => v.code === word && v.description) ?? null;
      },
      [variables],
    );

    // After an explicit dismiss (Escape) or accept, suppress re-opening the menu
    // at the SAME caret/value signature — otherwise the trailing keyUp (or the
    // post-commit refresh) would immediately reopen it on a still-matching word.
    // Cleared the moment the signature changes (any edit or caret move).
    const dismissedSigRef = useRef<string | null>(null);
    const dismissAt = useCallback((nextValue: string, caret: number) => {
      dismissedSigRef.current = `${caret}:${nextValue}`;
    }, []);

    const updateAnchor = useCallback(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const ctx = getCaretCoordinates(ta, ta.selectionStart ?? 0);
      const box = ta.getBoundingClientRect();
      setAnchorRect({
        top: box.top + ctx.top,
        left: box.left + ctx.left,
        height: ctx.height,
        width: 1,
      });
    }, []);

    const refresh = useCallback(
      (nextValue: string, caret: number) => {
        setCaretVar(resolveCaretVar(nextValue, caret));
        // Honor an active dismissal: don't reopen at the same signature.
        if (dismissedSigRef.current === `${caret}:${nextValue}`) {
          updateAnchor();
          return;
        }
        dismissedSigRef.current = null;
        recompute(nextValue, caret);
        updateAnchor();
      },
      [recompute, updateAnchor, resolveCaretVar],
    );

    // Auto-resize like Textarea: clamp height between minRows and maxRows.
    useLayoutEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      const cs = window.getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || 0;
      const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      const min = lh * minRows + padY;
      const max = maxRows !== undefined ? lh * maxRows + padY : Infinity;
      const target = Math.min(Math.max(el.scrollHeight, min), max);
      el.style.height = `${target}px`;
      el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
    }, [value, minRows, maxRows]);

    // Mirror the textarea's scroll onto the highlight <pre> and the gutter so all
    // three layers stay glyph-aligned while scrolling a tall value.
    const syncScroll = useCallback((e: UIEvent<HTMLTextAreaElement>) => {
      const ta = e.currentTarget;
      const pre = editorStackRef.current?.querySelector('pre');
      if (pre) {
        pre.scrollTop = ta.scrollTop;
        pre.scrollLeft = ta.scrollLeft;
      }
      if (gutterRef.current) gutterRef.current.scrollTop = ta.scrollTop;
    }, []);

    // Set while `commit` inserts: the caret is not in its final place yet.
    const committingRef = useRef(false);
    // The last insert, until the parent's `value` arrives or the user acts.
    const pendingRef = useRef<{ value: string; caret: number } | null>(null);
    // A parent that applies the insert late, or changes it, resets the caret to
    // the end: put it back, and keep the list closed. Not from a timer or a
    // frame, which would also move it from text typed since (DS-134).
    useLayoutEffect(() => {
      const pending = pendingRef.current;
      const ta = textareaRef.current;
      pendingRef.current = null;
      if (!pending || !ta) return;
      // Count from the end if only the text before the caret changed.
      const before = pending.value.slice(0, pending.caret);
      const after = pending.value.slice(pending.caret);
      const caret =
        !ta.value.startsWith(before) && ta.value.endsWith(after)
          ? ta.value.length - after.length
          : pending.caret;
      ta.setSelectionRange(caret, caret);
      dismissAt(ta.value, ta.selectionStart);
    }, [value, dismissAt]);
    const commit = useCallback(
      (nextValue: string, caret: number, refocus = false) => {
        const field = textareaRef.current;
        if (!field) return;
        // Insert only the changed part, the way typing does, so Undo takes it
        // back (DS-131). `onChange` runs from the textarea's own input event.
        const { value: current, selectionStart, selectionEnd } = field;
        let from = 0;
        while (from < caret && from < current.length && current[from] === nextValue[from]) from++;
        let to = current.length;
        let end = nextValue.length;
        while (to > from && end > caret && current[to - 1] === nextValue[end - 1]) {
          to--;
          end--;
        }
        if (to > from || end > from) {
          committingRef.current = true;
          pendingRef.current = { value: nextValue, caret };
          insertIntoField(field, from, to, nextValue.slice(from, end));
          committingRef.current = false;
        }
        field.setSelectionRange(caret, caret);
        refresh(nextValue, caret);
        // Once this event is over, before the next key:
        queueMicrotask(() => {
          // The parent has not applied the insert, or never will, and React has
          // put the old text back with the caret at the end.
          if (pendingRef.current && field.value !== nextValue) {
            field.setSelectionRange(selectionStart, selectionEnd);
          }
          // Menu inserts: DropdownMenu's closeAll() refocuses its trigger after
          // onSelect, so take focus back.
          if (refocus) field.focus({ preventScroll: true });
        });
      },
      [refresh],
    );

    const insertTemplate = useCallback(
      (template: string) => {
        const ta = textareaRef.current;
        if (!ta) return;
        // The field's text, not `value`: its line breaks are always LF, and the
        // caret offsets count them that way.
        const { value: next, caret } = applySnippet(
          ta.value,
          ta.selectionStart,
          ta.selectionEnd,
          template,
        );
        // Same as autocomplete accept: no listbox right after a menu insert.
        dismissAt(next, caret);
        commit(next, caret, true);
      },
      [commit, dismissAt],
    );

    const insertVariable = useCallback(
      (variable: LiquidVariable) =>
        // Collections iterate — insert a for-loop with the caret right after
        // `{{ item }}` (the spot the user edits next: `item.name`, separators).
        insertTemplate(
          variable.collection
            ? `{% for item in ${variable.code} %}{{ item }}$0{% endfor %}`
            : `{{ ${variable.code} }}`,
        ),
      [insertTemplate],
    );

    const tagSnippets = useMemo(() => snippetsFor(tags), [tags]);

    // Accept a suggestion. Defaults to the keyboard-active one; pass an explicit
    // index for mouse-clicks (which target an item regardless of the active row).
    const acceptActive = useCallback(
      (index?: number) => {
        if (!ac.open || !ac.context) return false;
        const item = ac.items[index ?? ac.activeIndex];
        const ta = textareaRef.current;
        if (!item || !ta) return false;
        // Replace from the start of the typed token (ctx.wordStart) through the
        // selection END — so any actively selected range is consumed by the
        // inserted suggestion, not left dangling after it.
        const replaceEnd = ta.selectionEnd ?? ta.selectionStart ?? 0;
        const value = ta.value; // LF line breaks, as the offsets count them
        // A snippet replaces the whole `{%` token; drop it first so `$SEL` is empty.
        const tail = /^\s*-?%\}/.exec(value.slice(replaceEnd))?.[0].length ?? 0;
        const { value: next, caret: nextCaret } = item.snippet
          ? applySnippet(
              value.slice(0, ac.context.open) + value.slice(replaceEnd + tail),
              ac.context.open,
              ac.context.open,
              // Keep a `{%-` whitespace-control dash on the opener.
              withDashes(
                item.snippet.template,
                value[ac.context.open + 2] === '-',
                /^\s*-%\}/.test(value.slice(replaceEnd)),
              ),
            )
          : applyCompletion(value, replaceEnd, ac.context, item.value);
        close();
        // A just-completed word still matches its variable; suppress the
        // immediate reopen at the resulting caret/value until the user types more.
        dismissAt(next, nextCaret);
        commit(next, nextCaret);
        return true;
      },
      [ac, close, commit, dismissAt],
    );

    const handleKeyDown = useCallback(
      (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!ac.open) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          move(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          move(-1);
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          if (acceptActive()) e.preventDefault();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation(); // don't close an enclosing Drawer/Modal
          const ta = textareaRef.current;
          // Suppress the trailing keyUp from reopening the menu at this caret.
          dismissAt(e.currentTarget.value, ta?.selectionStart ?? 0);
          close();
        }
      },
      [ac.open, move, acceptActive, close, dismissAt],
    );

    const activeOptionId = ac.open ? suggestionOptionId(listboxId, ac.activeIndex) : undefined;
    const hasPreview = preview !== undefined || previewStatus !== 'idle';
    // Error/warning first; the neutral caret description (info tone) only when
    // there's nothing to warn about.
    const footerWarning =
      error ??
      (unknowns.length > 0 ? t('liquidEditor.unknownVariable', { name: unknowns[0] }) : null);
    const footer =
      footerWarning ??
      (caretVar?.description
        ? // `||` for the same reason as InsertVariableMenu: `label: ''` must
          // fall back to `code`, not render a dangling " — description".
          `${caretVar.label || caretVar.code} — ${caretVar.description}`
        : null);
    const footerIsInfo = footerWarning == null && footer != null;
    // Associate the footer line (error / unknown-variable warning / caret-variable
    // description) with the textarea, merged with any consumer `aria-describedby`.
    const describedBy =
      [aria['aria-describedby'], footer != null ? footerId : null].filter(Boolean).join(' ') ||
      undefined;

    const editor = (
      <>
        {showToolbar ? (
          <div className={styles.toolbar}>
            {/* Spacer first → custom actions + Insert variable are pushed right. */}
            <span className={styles.toolbarSpacer} />
            {toolbarActions}
            {tagSnippets.length > 0 ? (
              <InsertTagMenu
                snippets={tagSnippets}
                disabled={!interactive}
                onInsert={(s) => insertTemplate(s.template)}
              />
            ) : null}
            <InsertVariableMenu
              variables={variables}
              disabled={!interactive}
              onInsert={insertVariable}
              pathLabels={variablePathLabels}
            />
          </div>
        ) : null}
        <div className={styles.body}>
          {showLineNumbers ? (
            <div ref={gutterRef} className={styles.gutter} aria-hidden="true">
              {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
            </div>
          ) : null}
          <div ref={editorStackRef} className={styles.editorStack}>
            <HighlightLayer tokens={tokens} />
            <textarea
              // {...aria} FIRST so the component-owned combobox ARIA + role +
              // className below always win — this control's a11y contract
              // (role="combobox", aria-expanded/controls/activedescendant) must
              // be preserved no matter what the consumer passes (CLAUDE.md Rule 7,
              // Pattern B — props first). Only aria-label/aria-labelledby flow in.
              {...aria}
              ref={setRefs}
              id={id}
              name={name}
              className={styles.textarea}
              value={value}
              placeholder={placeholder}
              readOnly={readOnly}
              disabled={disabled}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              rows={minRows}
              aria-label={
                aria['aria-label'] ||
                (aria['aria-labelledby'] ? undefined : t('liquidEditor.editorLabel'))
              }
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              role="combobox"
              aria-expanded={ac.open}
              aria-controls={ac.open ? listboxId : undefined}
              aria-activedescendant={activeOptionId}
              aria-autocomplete="list"
              onChange={(e) => {
                const next = e.target.value;
                onChange(next);
                if (committingRef.current) return;
                pendingRef.current = null;
                refresh(next, e.target.selectionStart ?? next.length);
              }}
              onKeyDown={handleKeyDown}
              onKeyUp={(e) => {
                // While the menu is open, Arrow/Enter/Tab/Escape are owned by
                // keyDown. Re-running refresh() here would recompute the
                // suggestions and reset the active row to 0 — breaking keyboard
                // navigation. Skip them; other keys still resync on key-up.
                if (ac.open && MENU_NAV_KEYS.has(e.key)) return;
                // Nor on the release of the key that accepted, while the parent
                // has not applied the insert yet: the old text is showing.
                if (pendingRef.current && (e.key === 'Enter' || e.key === 'Tab')) return;
                refresh(e.currentTarget.value, e.currentTarget.selectionStart ?? 0);
              }}
              onClick={(e) => {
                pendingRef.current = null;
                refresh(e.currentTarget.value, e.currentTarget.selectionStart ?? 0);
              }}
              onScroll={syncScroll}
              onBlur={close}
            />
          </div>
        </div>
        {footer ? (
          <div id={footerId} className={clsx(styles.footer, footerIsInfo && styles.footerInfo)}>
            {footer}
          </div>
        ) : null}
      </>
    );

    return (
      <div
        className={clsx(
          styles.root,
          previewPlacement === 'right' && hasPreview && styles.splitRight,
          invalid && styles.invalid,
          disabled && styles.disabled,
          className,
        )}
      >
        {previewPlacement === 'right' ? (
          <>
            <div className={styles.editorColumn}>{editor}</div>
            {hasPreview ? <PreviewPane status={previewStatus} content={preview} /> : null}
          </>
        ) : (
          <>
            {editor}
            {hasPreview ? <PreviewPane status={previewStatus} content={preview} /> : null}
          </>
        )}
        {ac.open ? (
          <SuggestionMenu
            items={ac.items.map((item) => ({
              label: item.label,
              description: item.description,
              group: item.group,
              tags: [
                ...(item.collection ? [t('liquidEditor.collectionTag')] : []),
                ...(item.type ? [item.type] : []),
              ],
            }))}
            activeIndex={ac.activeIndex}
            reference={caretReference}
            listboxId={listboxId}
            label={t('liquidEditor.suggestions')}
            className={styles.menu}
            onSelect={acceptActive}
          />
        ) : null}
      </div>
    );
  },
);
