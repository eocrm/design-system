import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  isTourHeld,
  overlayStack,
  useCoveredStyle,
  useFloatingSurface,
  useInOverlay,
} from '../_internal/overlay';
import clsx from 'clsx';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react-dom';
import { Calendar as CalendarIcon, X } from 'lucide-react';
import { useLocale } from '../../i18n/useLocale';
import { useTranslation } from '../../i18n/useTranslation';
import { mergeRefs } from '../_internal/refs';
import { DatePickerGrid } from './DatePickerGrid';
import { TimeField } from '../TimeField';
import {
  combineDateAndTime,
  formatDate,
  formatDateTime,
  dateFormatHint,
  isDateOutOfRange,
  parseDate,
  parseDateTime,
  resolveHourCycle,
  roundTimeToStep,
  toIsoDate,
  toIsoDateTime,
  type DateTimeGranularity,
  type HourCycle,
} from './utils';
import styles from './DatePicker.module.scss';

/** Field height + type scale. Pairs with `<Input>` and `<Select>`. */
export type DatePickerSize = 'sm' | 'md' | 'lg';

export interface DatePickerProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'min' | 'max' | 'size'
> {
  /** Selected date. `null` = no value. Pair with `onChange` for controlled use. */
  value?: Date | null;
  /** Initial selected date for uncontrolled use. */
  defaultValue?: Date | null;
  /** Fires when the value changes. */
  onChange?: (date: Date | null) => void;

  /** Override locale (otherwise reads `useLocale()`). */
  locale?: string;
  /** Earliest selectable date (inclusive, day-granular). Gates both the grid and typed input. */
  min?: Date;
  /** Latest selectable date (inclusive). */
  max?: Date;
  /** Per-date disable callback; applied per grid cell and to parsed typed input. */
  isDateDisabled?: (date: Date) => boolean;

  /** Show the ✕ clear button when a value is set. Defaults to `true`. */
  clearable?: boolean;
  /** Toggle red border + focus ring + `aria-invalid="true"`. Pair with a visible error and `aria-describedby`. */
  invalid?: boolean;

  /** Form name. When set, renders a hidden mirror `<input>` with the ISO date so native `<form>` submission works. */
  name?: string;

  /**
   * Text shown while the field is empty. Default: a muted format hint in the locale's field
   * order, e.g. `DD/MM/YYYY` (en-GB), `MM/DD/YYYY h:mm AM/PM` (en-US, `granularity="minute"`).
   */
  placeholder?: string;

  /**
   * Field height + type scale. Same scale as `<Input>`. Defaults to `'md'`.
   * Affects only the trigger row; the popover month grid is fixed-size.
   *
   * - `'sm'` — 24px tall.
   * - `'md'` — 32px tall (default).
   * - `'lg'` — 40px tall.
   */
  size?: DatePickerSize;

  /**
   * Picker precision.
   *
   * - `'day'` (default) — date only; behavior unchanged from prior releases.
   * - `'minute'` — adds a manual-entry time input below the calendar grid.
   *   The trigger text shows `HH:mm` after the date. The hidden form mirror
   *   (when `name` is set) emits ISO local datetime (`2026-05-28T14:30`).
   *
   * Time is preserved across date re-picks. Picking from a `null` value
   * defaults the time to `00:00`. In `'minute'` mode picking a day keeps the
   * popover open and moves focus to the time input; Enter there (or Escape /
   * outside click) closes it.
   */
  granularity?: DateTimeGranularity;

  /**
   * Minutes step for the `<TimeField>` popover and for rounding typed
   * time input on commit. Defaults to `15`. Set `1` to disable rounding.
   * Only meaningful when `granularity='minute'`.
   */
  timeStep?: number;

  /**
   * Display cycle for the embedded `<TimeField>` + the trigger's time tail.
   *
   * - `'24'` — `"HH:mm"` in the trigger; 24h hour list in the time popover.
   * - `'12'` — `"h:mm AM/PM"` in the trigger; 12h hour list + AM/PM column.
   * - `'auto'` (default) — derives from the active locale via Intl. en-US →
   *   `'12'`; ru-RU / de-DE / fr-FR → `'24'`.
   *
   * Only meaningful when `granularity='minute'`. Typed input is lenient
   * regardless of cycle — `"14:30"`, `"1430"`, `"9"`, `"2:30 PM"` and
   * `"230pm"` all parse on blur, in the trigger text and the time fields alike.
   */
  hourCycle?: HourCycle;
}

const ICON_SIZE_FOR: Record<DatePickerSize, number> = {
  sm: 14,
  md: 14,
  lg: 16,
};

/**
 * Single-date input with a Floating-UI popover month grid, locale-aware typed parsing and min/max constraints.
 * @see docs/components/DatePicker.md
 */
// Built on the Calendar primitives (`useMonth`, formatters); popover via `@floating-ui/react-dom`.
export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(function DatePicker(
  {
    value: valueProp,
    defaultValue = null,
    onChange,
    locale: localeOverride,
    min,
    max,
    isDateDisabled,
    clearable = true,
    invalid = false,
    disabled = false,
    size = 'md',
    granularity = 'day',
    timeStep = 15,
    hourCycle = 'auto',
    name,
    placeholder,
    className,
    id: idProp,
    'aria-label': ariaLabel,
    'aria-describedby': ariaDescribedBy,
    onFocus,
    onBlur,
    ...rest
  },
  ref,
) {
  const contextLocale = useLocale();
  const locale = localeOverride ?? contextLocale;
  const t = useTranslation();
  const resolvedCycle = resolveHourCycle(hourCycle, locale);
  // DS-66: a format hint, not a sample date that reads as a real value.
  const formatHint = useMemo(
    () =>
      dateFormatHint(
        locale,
        {
          day: t('datePicker.placeholderDay'),
          month: t('datePicker.placeholderMonth'),
          year: t('datePicker.placeholderYear'),
        },
        granularity === 'minute'
          ? t(
              resolvedCycle === '24'
                ? 'datePicker.timePlaceholder24'
                : 'datePicker.timePlaceholder12',
            )
          : undefined,
      ),
    [locale, t, granularity, resolvedCycle],
  );
  const generatedId = useId();
  const inputId = idProp ?? generatedId;

  const [uncontrolled, setUncontrolled] = useState<Date | null>(defaultValue);
  const value = valueProp !== undefined ? valueProp : uncontrolled;
  // Latest value for the embedded TimeField's commit, so a late time commit
  // can't resurrect a value Clear (or a day pick) just replaced. Synced every
  // render (a controlled parent may reject a change); written ahead of the
  // re-render only when uncontrolled, where the set always lands. Accepted
  // trade-off: a controlled parent that applies onChange asynchronously can
  // still let a late deferred time commit resurrect a cleared value.
  const valueRef = useRef(value);
  useLayoutEffect(() => {
    valueRef.current = value;
  });
  const setValue = useCallback(
    (next: Date | null) => {
      if (valueProp === undefined) {
        valueRef.current = next;
        setUncontrolled(next);
      }
      onChange?.(next);
    },
    [valueProp, onChange],
  );

  const formattedValue = value
    ? granularity === 'minute'
      ? formatDateTime(value, locale, resolvedCycle)
      : formatDate(value, locale)
    : '';
  const [draft, setDraft] = useState(formattedValue);
  // True while the trigger holds text the user typed and hasn't committed.
  const typedRef = useRef(false);
  useEffect(() => {
    typedRef.current = false;
    setDraft(formattedValue);
  }, [formattedValue]);

  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState<Date>(value ?? new Date());
  useEffect(() => {
    if (open) setCursor(value ?? new Date());
  }, [open, value]);

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { refs, floatingStyles } = useFloating({
    open,
    placement: 'bottom-start',
    transform: false,
    middleware: [offset(4), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  // #274: hosts yield Escape while we're open; our own handlers close us instead.
  // DS-142: except to a dialog opened over us, which goes first.
  const floatingId = useFloatingSurface(open, overlayStack.isUncovered, refs.floating, wrapperRef);

  // DS-142: true while a dialog covers the calendar. Read on blur, not in its deferred
  // part: a dialog that took the focus leaves the calendar as it is and returns the
  // focus on close, but one opened by the commit on leaving must not keep it open.
  // (An autoFocus child in the dialog blurs us before it registers: that still closes.)
  const isCovered = useCallback(() => overlayStack.coveredLevel(floatingId) !== null, [floatingId]);

  // ArrowDown bumps `focusGridTick` to request a focus-into-grid after the
  // popover renders. Using a counter (rather than a ref-flag) guarantees a
  // re-render and a fresh effect run even when `open` was already true.
  const [focusGridTick, setFocusGridTick] = useState(0);
  useEffect(() => {
    if (focusGridTick === 0) return;
    const dialog = refs.floating.current;
    const focusable = dialog?.querySelector<HTMLButtonElement>('[role="gridcell"][tabindex="0"]');
    focusable?.focus();
  }, [focusGridTick, refs.floating]);

  // #666: same tick pattern for the minute-mode day pick — the time input
  // is `disabled` until the new value renders, so focus it after commit.
  const [focusTimeTick, setFocusTimeTick] = useState(0);
  useEffect(() => {
    if (focusTimeTick === 0) return;
    document.getElementById(`${inputId}-time`)?.focus();
  }, [focusTimeTick, inputId]);

  const commit = useCallback(
    (raw: string) => {
      typedRef.current = false;
      if (raw.trim() === '') {
        setValue(null);
        return null;
      }
      const parsed = granularity === 'minute' ? parseDateTime(raw, locale) : parseDate(raw, locale);
      if (parsed != null && !isDateOutOfRange(parsed, min, max, isDateDisabled)) {
        setValue(parsed);
        return parsed;
      }
      setDraft(formattedValue); // revert
      return null;
    },
    [granularity, locale, min, max, isDateDisabled, setValue, formattedValue],
  );

  // Focus / pointer targets that count as "still inside" the picker. The
  // embedded <TimeField> renders its clock into document.body (a SIBLING
  // portal — not a descendant of refs.floating), so it's matched by its
  // data attribute; otherwise moving into the clock would close the calendar
  // mid-interaction.
  const isInsidePicker = useCallback(
    (el: EventTarget | null) =>
      el instanceof Node &&
      (wrapperRef.current?.contains(el) ||
        refs.floating.current?.contains(el) ||
        (el instanceof Element && el.closest('[data-timefield-popover="true"]') != null)),
    [refs.floating],
  );

  const isInPopover = useCallback(
    (el: Element) =>
      refs.floating.current?.contains(el) || el.closest('[data-timefield-popover="true"]') != null,
    [refs.floating],
  );

  // #684: a tour pointing into the picker (calendar or trigger) doesn't
  // dismiss it when its card takes focus or its layer is pressed.
  const isTourHolding = useCallback(
    (el: EventTarget | null) => isTourHeld(el, refs.floating.current, wrapperRef.current),
    [refs.floating],
  );

  // Close paths (trigger blur, outside click, Tab-away) can land on the same
  // tick; the first to claim the close wins, the rest no-op.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  const claimClose = useCallback(() => {
    if (!openRef.current) return false;
    openRef.current = false;
    return true;
  }, []);
  // No typed-draft commit here: every way of leaving the trigger already
  // committed it (blur / ArrowDown), so a stale draft can't land late.
  const finishClose = useCallback((refocusTrigger: boolean) => {
    if (!inputRef.current) return; // unmounted meanwhile
    setOpen(false);
    if (refocusTrigger) inputRef.current.focus();
  }, []);

  const handleInputBlur = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      const covered = isCovered();
      // Leaving the trigger for anywhere — including into the grid or the
      // time input — commits a typed date, so the popover then works on it.
      if (typedRef.current) commit(draft);
      // Defer so focus transitions to a sibling inside the wrapper (clear
      // button, open-calendar button) — or programmatic focus into the
      // portaled popover (ArrowDown into the grid) — can complete before
      // we check `document.activeElement`. The popover uses
      // `onMouseDown={preventDefault}` to keep input focus on grid clicks;
      // this defer handles keyboard-driven focus moves.
      window.setTimeout(() => {
        const active = document.activeElement;
        if (!isInsidePicker(active) && !isTourHolding(active) && !covered && claimClose())
          finishClose(false);
      }, 0);
      onBlur?.(e);
    },
    [commit, draft, claimClose, finishClose, onBlur, isInsidePicker, isTourHolding, isCovered],
  );

  const handleInputFocus = useCallback(
    (e: FocusEvent<HTMLInputElement>) => {
      onFocus?.(e);
    },
    [onFocus],
  );

  const handleInputClick = useCallback(() => {
    if (!disabled) setOpen(true);
  }, [disabled]);

  const handleInputKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        // Commit a typed date now (not on the blur that follows) so the grid
        // opens — and takes focus — on it.
        if (typedRef.current) {
          const typed = commit(draft);
          if (typed) setCursor(typed);
        }
        setOpen(true);
        // Bump the tick to schedule a focus-into-grid on the next commit.
        // Going through a state-driven effect (rather than `setTimeout(0)`)
        // is deterministic for jsdom, which otherwise races `waitFor`
        // against the macrotask queue and yields intermittent failures.
        setFocusGridTick((t) => t + 1);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(draft);
        setOpen(false);
      }
      if (e.key === 'Escape' && open) {
        // Already handled by an inner surface's capture listener on this
        // same press (the embedded clock) — one layer per press (#274).
        if (overlayStack.wasEscapeConsumed(e.nativeEvent)) return;
        e.preventDefault();
        setOpen(false);
        inputRef.current?.focus();
      }
    },
    [commit, draft, open],
  );

  // #274: Escape must close the calendar from ANYWHERE while open — the
  // input-scoped handler above is dead once focus moves into the grid via
  // ArrowDown (a pre-existing gap), and hosts now yield Escape to open
  // floating surfaces, which would otherwise leave the press doing nothing.
  // Capture phase to beat focused widgets (matches TimeField). Defers to an
  // open embedded TimeField clock (closing the calendar would unmount it
  // mid-press) and to a dialog over the calendar (DS-142).
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key !== 'Escape') return;
      // Another surface already closed on this press — one layer per press.
      if (overlayStack.wasEscapeConsumed(e)) return;
      if (!overlayStack.isTopFloating(floatingId)) return;
      e.preventDefault();
      overlayStack.consumeEscape(e); // hosts yield even if we ran first (#274)
      setOpen(false);
      inputRef.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, floatingId]);

  const handleSelect = useCallback(
    (next: Date) => {
      let withTime = next;
      if (granularity === 'minute') {
        if (value != null) {
          withTime = combineDateAndTime(next, value.getHours(), value.getMinutes());
        } else {
          // Default time = 00:00, rounded to keep step-aligned invariant
          // (no-op for any sensible step; explicit for clarity).
          const rounded = roundTimeToStep(0, 0, timeStep);
          withTime = combineDateAndTime(next, rounded.hours, rounded.minutes);
        }
      }
      setValue(withTime);
      // The pick wins over half-typed trigger text. The setDraft only matters
      // for a same-day pick (value unchanged, so the draft re-sync effect
      // doesn't run); any other pick re-syncs the draft via that effect.
      typedRef.current = false;
      setDraft(formattedValue);
      if (granularity === 'minute') {
        // #666: stay open and hand off to the time input; Enter / Escape /
        // outside click close as usual.
        setFocusTimeTick((t) => t + 1);
        return;
      }
      setOpen(false);
      inputRef.current?.focus();
    },
    [granularity, value, setValue, timeStep, formattedValue],
  );

  const handleClear = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      typedRef.current = false; // discard typed text — one onChange(null)
      // Focus in the popover (kept there by keepTriggerFocus): blur it first so
      // TimeField's commit is deferred past this re-render and sees the
      // cleared value — Clear wins over a typed time.
      const active = document.activeElement;
      if (active instanceof HTMLElement && isInPopover(active)) active.blur();
      setDraft('');
      setValue(null);
      inputRef.current?.focus();
    },
    [setValue, isInPopover],
  );

  // ✕ / 📅 never move focus on mousedown while focus is in the picker (or it's
  // open): half-typed trigger text isn't blur-committed, and no browser
  // (Safari / Firefox-mac don't focus clicked buttons) gets a focus-out that
  // closes the popover before the click. The click handlers do the rest.
  const keepTriggerFocus = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      if (openRef.current || isInsidePicker(document.activeElement)) e.preventDefault();
    },
    [isInsidePicker],
  );

  const handleToggle = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (claimClose()) {
        // Close on the next tick, like an outside click, so the embedded
        // TimeField's commit lands first. Safari / Firefox-mac don't focus a
        // clicked button: focus may still be in the popover (blur it so
        // TimeField commits) or already blurred with that commit pending.
        const active = document.activeElement;
        if (active instanceof HTMLElement && isInPopover(active)) active.blur();
        window.setTimeout(() => finishClose(true), 0);
        return;
      }
      // Open, with focus in the input so the popover's ArrowDown contract
      // works and the input is ready for typing.
      setOpen(true);
      inputRef.current?.focus();
    },
    [isInPopover, claimClose, finishClose],
  );

  // Click outside closes (separate from blur to handle the case where
  // focus moved into the grid via mouse, then user clicks somewhere else).
  // Uses `pointerdown` + capture phase to match Popover/DropdownMenu/Tooltip.
  useEffect(() => {
    if (!open) return;
    const handler = (e: PointerEvent) => {
      if (isInsidePicker(e.target) || isTourHolding(e.target) || !claimClose()) return;
      const active = document.activeElement;
      // #666: focus in the popover (e.g. a time typed into the embedded
      // TimeField) — blur it so TimeField's deferred focus-out commit runs,
      // then close on the next tick, after that commit.
      if (active instanceof HTMLElement && isInPopover(active)) {
        active.blur();
        window.setTimeout(() => finishClose(false), 0);
      } else {
        finishClose(false);
      }
    };
    document.addEventListener('pointerdown', handler, true);
    return () => document.removeEventListener('pointerdown', handler, true);
  }, [open, isInsidePicker, isTourHolding, isInPopover, claimClose, finishClose]);

  // #272: inside a Modal/Drawer the popover's base z (--z-popover, below
  // --z-modal) paints it behind the host — elevate when the trigger sits in
  // an overlay, exactly like Select/Popover/DropdownMenu.
  const inOverlay = useInOverlay(wrapperRef, open);
  const coveredStyle = useCoveredStyle(floatingId);

  const showClear = clearable && value != null && !disabled;

  const setWrapperRef = useCallback(
    (node: HTMLDivElement | null) => {
      wrapperRef.current = node;
      refs.setReference(node);
    },
    [refs],
  );

  return (
    <div
      ref={setWrapperRef}
      className={clsx(
        styles.wrapper,
        styles[`size-${size}`],
        invalid && styles.invalid,
        disabled && styles.disabled,
        className,
      )}
    >
      <input
        {...rest}
        ref={mergeRefs(inputRef, ref)}
        id={inputId}
        type="text"
        className={styles.input}
        value={draft}
        onChange={(e) => {
          typedRef.current = true;
          setDraft(e.target.value);
        }}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        onClick={handleInputClick}
        onKeyDown={handleInputKeyDown}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="dialog"
        aria-expanded={open}
        placeholder={placeholder ?? formatHint}
        autoComplete="off"
      />
      {showClear && (
        <button
          type="button"
          className={styles.clearButton}
          aria-label={t('datePicker.clear')}
          onMouseDown={keepTriggerFocus}
          onClick={handleClear}
        >
          <X size={ICON_SIZE_FOR[size]} />
        </button>
      )}
      <button
        type="button"
        className={styles.openButton}
        aria-label={t('datePicker.openCalendar')}
        onMouseDown={keepTriggerFocus}
        onClick={handleToggle}
        disabled={disabled}
      >
        <CalendarIcon size={ICON_SIZE_FOR[size]} />
      </button>
      {name && (
        <input
          type="hidden"
          name={name}
          value={value ? (granularity === 'minute' ? toIsoDateTime(value) : toIsoDate(value)) : ''}
        />
      )}
      {open &&
        createPortal(
          <div
            ref={refs.setFloating}
            style={{ ...floatingStyles, ...coveredStyle }}
            className={styles.popover}
            data-in-overlay={inOverlay ? '' : undefined}
            role="dialog"
            aria-modal="false"
            aria-label={t('datePicker.openCalendar')}
            onMouseDown={(e) => e.preventDefault()} // keep input focus on grid click
            onBlur={(e) => {
              // #666: focus left the popover (Tab past its last stop — it's
              // portaled to the end of body) — close and return focus to the
              // trigger so Tab continues in page order. React bubbles this from the
              // TimeField clock portal too. Deferred so TimeField's own
              // deferred focus-out commit lands first. A disconnected target
              // means the focused node was unmounted (clock closing; only
              // real browsers fire blur for that), not a focus move.
              const target = e.target;
              const covered = isCovered();
              window.setTimeout(() => {
                const active = document.activeElement;
                if (
                  target.isConnected &&
                  !isInsidePicker(active) &&
                  !isTourHolding(active) &&
                  !covered &&
                  claimClose()
                ) {
                  finishClose(!isCovered());
                }
              }, 0);
            }}
            onKeyDown={(e) => {
              // #666: Enter in the time input (TimeField commits first, its
              // clock closed) finishes the pick. Rows in the clock bubble here
              // through the React tree too, hence the target check. Deferred so
              // TimeField re-renders with its commit before losing focus —
              // otherwise its blur re-commits from a stale closure.
              if (
                e.key === 'Enter' &&
                (e.target as HTMLElement).id === `${inputId}-time` &&
                !document.querySelector('[data-timefield-popover="true"]')
              ) {
                window.setTimeout(() => {
                  setOpen(false);
                  inputRef.current?.focus();
                }, 0);
              }
            }}
          >
            <DatePickerGrid
              cursor={cursor}
              value={value}
              onCursorChange={setCursor}
              onSelect={handleSelect}
              min={min}
              max={max}
              isDateDisabled={isDateDisabled}
              locale={locale}
            />
            {granularity === 'minute' && (
              <div className={styles.timeRow}>
                <label className={styles.timeLabel} htmlFor={`${inputId}-time`}>
                  {t('datePicker.timeLabel')}
                </label>
                <TimeField
                  size="sm"
                  id={`${inputId}-time`}
                  value={value ? { hours: value.getHours(), minutes: value.getMinutes() } : null}
                  step={timeStep}
                  hourCycle={hourCycle}
                  locale={locale}
                  disabled={value == null || disabled}
                  aria-label={t('datePicker.timeLabel')}
                  onChange={(time) => {
                    // Cleared meanwhile → Clear wins; the time is dropped.
                    const current = valueRef.current;
                    if (current == null) return;
                    setValue(combineDateAndTime(current, time.hours, time.minutes));
                  }}
                />
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
});
