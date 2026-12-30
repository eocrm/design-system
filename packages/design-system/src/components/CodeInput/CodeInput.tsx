import {
  forwardRef,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import type { VirtualElement } from '@floating-ui/react-dom';
import clsx from 'clsx';
import { useTranslation } from '../../i18n/useTranslation';
import { chain, mergeAriaDescribedby, mergeRefs } from '../_internal/refs';
import { overlayStack } from '../_internal/overlay';
import { SuggestionMenu, suggestionOptionId } from '../_internal/SuggestionMenu';
import { VisuallyHidden } from '../VisuallyHidden';
import { insertIntoField } from '../_internal/insertIntoField';
import { segmentsOf } from './segments';
import type { CodeInputProps, CodeInputSuggestions } from './types';
import styles from './CodeInput.module.scss';

/** The open suggestion list. Its offsets are only good for this `value` and `caret`. */
interface OpenList extends CodeInputSuggestions {
  value: string;
  caret: number;
  active: number;
  reference: VirtualElement;
}

const ZERO_WIDTH_SPACE = '\u200b';

/**
 * One-line field for a formula or another short code: highlighting, marked errors and autocomplete for a language the consumer supplies.
 * @see docs/components/CodeInput.md
 */
export const CodeInput = forwardRef<HTMLTextAreaElement, CodeInputProps>(function CodeInput(
  {
    value,
    onChange,
    tokens = [],
    errors = [],
    suggest,
    size = 'md',
    multiline = false,
    invalid = false,
    className,
    style,
    onKeyDown,
    onPaste,
    onSelect,
    onBlur,
    ...props
  },
  ref,
) {
  const t = useTranslation();
  const id = useId();
  const listboxId = `${id}-list`;
  const messagesId = `${id}-errors`;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const mergedRef = useMemo(() => mergeRefs(ref, fieldRef), [ref]);
  const layerRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  // Set while our own insertion fires `input`, which must not open the list again.
  const insertingRef = useRef(false);

  const editable = !props.readOnly && !props.disabled;
  const [stored, setList] = useState<OpenList | null>(null);
  const list = suggest && editable && stored?.value === value ? stored : null;
  // A value from outside, or no longer editable: dropped, so that it can't come back later.
  if (stored && !list) setList(null);

  const openList = (field: HTMLTextAreaElement, explicit: boolean) => {
    const caret = field.selectionEnd;
    const found = suggest?.(field.value, caret, { explicit });
    if (!found) return setList(null);
    // The browser would cut a longer text short, in the middle of the name.
    const room = (props.maxLength ?? Infinity) - field.value.length + (found.to - found.from);
    const options = found.options.filter((o) => o.insert.length <= room);
    if (options.length === 0) return setList(null);
    setList({
      ...found,
      options,
      value: field.value,
      caret,
      active: 0,
      // Read after the commit. A new object per call makes the menu follow the text;
      // the layer is the context because an inline span reports no resize.
      reference: {
        // The first line's rect: a wrapped name must not anchor the list to its whole box.
        getBoundingClientRect: () => anchorRef.current?.getClientRects()[0] ?? new DOMRect(),
        get contextElement() {
          return layerRef.current ?? undefined;
        },
      },
    });
  };

  const insert = (field: HTMLTextAreaElement, from: number, to: number, text: string) => {
    insertingRef.current = true;
    insertIntoField(field, from, to, text);
    insertingRef.current = false;
  };

  /** Closes the list and inserts the option. False when that text is already there. */
  const accept = ({ from, to, options }: OpenList, index: number): boolean => {
    setList(null);
    const field = fieldRef.current!;
    const option = options[index];
    if (value.slice(from, to) === option.insert) return false;
    insert(field, from, to, option.insert);
    const caret = from + (option.caret ?? option.insert.length);
    field.setSelectionRange(caret, caret);
    return true;
  };

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
    if (insertingRef.current) return;
    const { inputType = '' } = e.nativeEvent as InputEvent;
    const typed = inputType === 'insertText' || inputType === 'insertCompositionText';
    if (typed || (list && inputType.startsWith('delete'))) openList(e.target, false);
    else setList(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // While an input method composes, Enter, Tab and the arrows belong to it.
    // 229: Safari's Enter that ends a composition comes with isComposing false.
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey && e.key === ' ') || (e.altKey && e.key === 'ArrowDown')) {
      if (!suggest || !editable) return;
      e.preventDefault();
      openList(e.currentTarget, true);
    } else if (list && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const count = list.options.length;
      const step = e.key === 'ArrowDown' ? 1 : count - 1;
      setList({ ...list, active: (list.active + step) % count });
    } else if (list && e.key === 'Escape') {
      e.preventDefault();
      overlayStack.consumeEscape(e.nativeEvent); // a hosting Modal stays open
      setList(null);
    } else if (list && e.key === 'Tab' && !e.shiftKey) {
      // With nothing to insert, Tab moves on to the next field.
      if (accept(list, list.active)) e.preventDefault();
    } else if (e.key === 'Enter' && (list || !multiline)) {
      e.preventDefault();
      if (list) accept(list, list.active);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (e.defaultPrevented || multiline || !editable) return;
    const text = e.clipboardData.getData('text');
    if (!/[\r\n]/.test(text)) return;
    e.preventDefault();
    setList(null);
    const { selectionStart, selectionEnd } = e.currentTarget;
    const line = text.replace(/[\r\n]+$/, '').replace(/\r\n|\r|\n/g, ' ');
    insert(e.currentTarget, selectionStart, selectionEnd, line);
  };

  const handleSelect = (e: SyntheticEvent<HTMLTextAreaElement>) => {
    const { selectionStart, selectionEnd } = e.currentTarget;
    if (list && (selectionStart !== list.caret || selectionEnd !== list.caret)) setList(null);
  };

  const segments = segmentsOf(value, tokens, errors, list?.from);
  const anchorIndex = segments.findIndex((s) => s.start === list?.from);
  const isInvalid = invalid || errors.length > 0;
  const messages = errors.flatMap((e) => e.message || []).join('; ');
  const describedBy = props['aria-describedby'];

  return (
    <div
      className={clsx(styles.root, styles[`size-${size}`], isInvalid && styles.invalid, className)}
      style={style}
    >
      <textarea
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        rows={1} // the layer sets the height
        // {...props} after the defaults above, so the consumer can change them,
        // and before the rest, so the combobox and error wiring wins.
        {...props}
        {...(suggest && {
          role: 'combobox',
          'aria-autocomplete': 'list',
          'aria-expanded': list !== null,
          'aria-controls': list ? listboxId : undefined,
          'aria-activedescendant': list ? suggestionOptionId(listboxId, list.active) : undefined,
        })}
        ref={mergedRef}
        value={value}
        aria-invalid={isInvalid || props['aria-invalid']}
        aria-describedby={messages ? mergeAriaDescribedby(describedBy, messagesId) : describedBy}
        className={clsx(styles.box, styles.textarea)}
        onChange={handleChange}
        onKeyDown={chain(onKeyDown, handleKeyDown)}
        onPaste={chain(onPaste, handlePaste)}
        onSelect={chain(onSelect, handleSelect)}
        onBlur={chain(onBlur, () => setList(null))}
      />
      <div
        ref={layerRef}
        className={clsx(styles.box, styles.layer)}
        aria-hidden="true"
        dir={props.dir}
      >
        {segments.map((s, i) => (
          <span
            key={s.start}
            ref={i === anchorIndex ? anchorRef : undefined}
            className={clsx(s.kind && styles[s.kind], s.error && styles.error) || undefined}
          >
            {s.text}
          </span>
        ))}
        {/* The list's anchor when it opens at the end, where no segment starts. */}
        <span ref={anchorIndex < 0 ? anchorRef : undefined} />
        {value === '' && <span className={styles.placeholder}>{props.placeholder}</span>}
        {/* A textarea has a line after a final line break, and one when empty. */}
        {(value === '' || value.endsWith('\n')) && ZERO_WIDTH_SPACE}
      </div>
      {messages && <VisuallyHidden id={messagesId}>{messages}</VisuallyHidden>}
      {list && (
        <SuggestionMenu
          items={list.options}
          activeIndex={list.active}
          reference={list.reference}
          listboxId={listboxId}
          label={t('codeInput.suggestions')}
          onSelect={(index) => accept(list, index)}
        />
      )}
    </div>
  );
});
