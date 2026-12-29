// Empty interface to start — components add their keys as they migrate.
// Each leaf is either a string (static), a function (parameterized), or a
// readonly string array (months / weekdays).
//
// As components migrate, they extend this interface with their own namespace,
// e.g. `alert: { dismiss: string }`. Both en.ts and ru.ts must then populate
// the new keys.
import type { PaletteColor } from '../palette';
import type { LiquidTagSnippetId } from '../components/LiquidEditor/liquidTags';

export interface Messages {
  alert: {
    /** aria-label on the Alert's dismiss (×) button. */
    dismiss: string;
  };
  appLayout: {
    /** aria-label on the overlay sidebar dialog (mobile drawer). It has no
     * Drawer.Header, so without this the dialog would be unnamed. */
    sidebar: string;
  };
  banner: {
    /** aria-label on the Banner's dismiss (×) button. */
    dismiss: string;
    /**
     * Visually hidden tone label read before a Banner's text ("Warning: …").
     * A banner sits in app chrome, out of the page's context, so its tone
     * must be spoken, not only shown by icon + colour.
     */
    tone: {
      info: string;
      success: string;
      warning: string;
      /** Spoken as "Error" — "Danger:" reads oddly aloud. */
      danger: string;
    };
  };
  confirmationPopover: {
    /**
     * Announced from a polite live region while an async confirm is in flight.
     *
     * The pending state used to reach a screen reader not at all: no
     * `aria-busy`, no region, and the spinner explicitly `aria-hidden`. The
     * user activated Confirm and got silence until the popover closed (#497).
     */
    pending: string;
    /** Label on the secondary "Cancel" button inside the confirmation popover. */
    cancel: string;
    /** Label on the primary "Confirm" button inside the confirmation popover. */
    confirm: string;
  };
  dateTile: {
    /** DateTile relative word (also in its accessible name) for the current day. */
    today: string;
    /** DateTile relative word for the next day. */
    tomorrow: string;
    /** DateTile relative word for the previous day. */
    yesterday: string;
    /** DateTile word for a range that contains today. */
    ongoing: string;
  };
  mediaTile: {
    /**
     * Function leaf — the selection checkbox's accessible-name fallback when
     * `selectLabel` is omitted and `title` is a string: `name` is the title
     * ("Select report.pdf").
     */
    selectNamed: (params: { name: string }) => string;
    /** Selection checkbox's accessible-name fallback when there is no string `title` to name it. */
    select: string;
  };
  image: {
    /**
     * Visible text + aria-label fallback shown when an image fails to load.
     * Also the whole accessible name of a fixed-`size` Image's icon-only error
     * tile, appended to `alt` as `"{alt}: {loadError}"` — that tile has no
     * visible text to carry it (#538).
     */
    loadError: string;
    /** Label on the retry button in the broken-image placeholder (fluid Image only). */
    retry: string;
  };
  lightbox: {
    /** Default aria-label for the gallery dialog. */
    label: string;
    /** aria-label on the previous-image chevron. */
    previous: string;
    /** aria-label on the next-image chevron. */
    next: string;
    /** aria-label on the close (×) button. */
    close: string;
    /** aria-label on the download action for a PDF/document item. */
    download: string;
    /** Stage message when a document's source can't be safely previewed. */
    previewUnavailable: string;
  };
  otpInput: {
    /**
     * Default accessible name for the whole `role="group"` wrapper, used when
     * the consumer supplies neither `aria-label` nor `aria-labelledby`.
     * Unlike PhoneInput, a default is supplied deliberately: six boxes each
     * named "Digit 1 of 6" inside an unnamed group is not usable, and there
     * is one obvious name for this control.
     */
    groupLabel: string;
    /** Per-box accessible name in `numeric` mode. */
    digit: (params: { index: number; total: number }) => string;
    /** Per-box accessible name in `alphanumeric` mode. */
    character: (params: { index: number; total: number }) => string;
  };
  input: {
    /** Accessible name of the `<Input suggestions>` listbox. */
    suggestions: string;
  };
  numberField: {
    /** aria-label on NumberField's − button. */
    decrease: string;
    /** aria-label on NumberField's + button. */
    increase: string;
  };
  passwordInput: {
    /** aria-label on the show-password toggle when the password is hidden. */
    show: string;
    /** aria-label on the hide-password toggle when the password is visible. */
    hide: string;
    /** Live-region copy announced when caps-lock is detected. */
    capsLockOn: string;
    /** Live-region copy announced when a non-ASCII keystroke is detected. */
    wrongLayoutOn: string;
  };
  passwordStrengthMeter: {
    /** Label rendered when the strength score is "weak". */
    weak: string;
    /** Label rendered when the strength score is "fair". */
    fair: string;
    /** Label rendered when the strength score is "strong". */
    strong: string;
    /** Label rendered when the strength score is "very strong". */
    veryStrong: string;
  };
  switch: {
    /**
     * Announced from a polite live region while `loading` is true. Same
     * reasoning as `pillMenu.busy` — the switch keeps its name and the
     * change is announced instead.
     */
    busy: string;
  };
  progress: {
    /**
     * `aria-valuetext` for an INDETERMINATE `Progress` / `CircularProgress`
     * when the consumer passes no `aria-label`.
     *
     * An indeterminate bar has no `aria-valuenow` — its meaning lives entirely
     * in `aria-valuetext`, so this string is the only thing a screen reader
     * has to go on. It was hardcoded English in both components, which meant a
     * Russian consumer heard "Loading…" (#503). Note this is a value
     * description, not the accessible name: the name is whatever `aria-label`
     * the consumer passes, and may be absent.
     */
    indeterminate: string;
  };
  qrCode: {
    /**
     * Default accessible name for the code, used when the consumer passes no
     * `aria-label`. Deliberately generic: a screen-reader user cannot scan the
     * image, so only the consumer knows what it points at.
     */
    label: string;
    /**
     * Describes what clicking the code does. Set as `title`, which with an
     * `aria-label` present is exposed as the accessible DESCRIPTION rather
     * than the name — so it explains the toggle without renaming the control
     * (Rule 10 forbids that) and doubles as a tooltip for mouse users.
     */
    invertHint: string;
    /**
     * Shown in place of the code when the value is empty or too long to
     * encode. Rendered as visible text AND used as the accessible name via
     * name-from-content — do not also set `aria-label`. A consumer-supplied
     * `aria-label` is prefixed to it as visible content instead, so the name
     * reads "<their name> — <this>" and identifies WHICH code failed.
     */
    error: string;
  };
  codeBlock: {
    /** Accessible name + tooltip of the icon-only copy button. */
    copy: string;
    /** Announced from the polite live region after a successful copy. */
    copied: string;
    /** Announced when the clipboard write rejects or the Clipboard API is missing. */
    copyFailed: string;
    /** Accessible name + tooltip of the icon-only wrap toggle (`aria-pressed`). */
    wrap: string;
    /** Header label when there is no `title` and the language is not a known one. */
    plainText: string;
  };
  codeInput: {
    /** Accessible name of the suggestion list. */
    suggestions: string;
  };
  diffView: {
    /** Accessible name of the diff table when no header label is shown. */
    tableLabel: string;
    /** Hidden text on an added row, read before its content. */
    added: string;
    /** Hidden text on a removed row, read before its content. */
    removed: string;
    /** Empty-state text when the diff has no hunks. */
    noChanges: string;
    /** Hidden column header of the old-line-number gutter. */
    oldLine: string;
    /** Hidden column header of the new-line-number gutter. */
    newLine: string;
    /** Hidden column header of the change (+/-) column. */
    change: string;
    /** Hidden column header of the line text column. */
    text: string;
    /** Function leaf — hunk header; `from`/`to` are old/new range strings, e.g. "Lines 12–15 → 12–17". */
    hunk: (params: { from: string; to: string }) => string;
    /** Function leaf — hunk header without line ranges; `index` is the 1-based hunk number. */
    hunkUnnumbered: (params: { index: number }) => string;
    /** Range side with zero lines (pure insertion or deletion). */
    none: string;
    /** Function leaf — header label joining the old and new side labels. */
    labels: (params: { from: string; to: string }) => string;
  };
  tableOfContents: {
    /** Accessible name of the `<nav>`, its visible heading, and the collapsed summary. */
    label: string;
  };
  slider: {
    /** Accessible-name suffix for the first thumb in a range slider. */
    minimum: string;
    /** Accessible-name suffix for the second thumb in a range slider. */
    maximum: string;
  };
  calendar: {
    /** Label on the "Today" jump button in the header. */
    today: string;
    /** Empty-state copy for agenda view when the visible window has no events. */
    agendaEmpty: string;
    /** Time-gutter copy for all-day / multi-day events in agenda view. */
    allDay: string;
    /** 12 long month names, January–December (indexed by `Date#getMonth()`). */
    months: readonly [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    /**
     * 7 short weekday names in Mon–Sun order (indexed 0=Mon ... 6=Sun for the
     * library's internal helpers; consumers typically don't read this directly).
     */
    weekdaysShort: readonly [string, string, string, string, string, string, string];
    /** aria-label on the prev chevron when month view is active. */
    previousMonth: string;
    /** aria-label on the next chevron when month view is active. */
    nextMonth: string;
    /** aria-label on the prev chevron when week view is active. */
    previousWeek: string;
    /** aria-label on the next chevron when week view is active. */
    nextWeek: string;
    /** aria-label on the prev chevron when day view is active. */
    previousDay: string;
    /** aria-label on the next chevron when day view is active. */
    nextDay: string;
    /** aria-label on the prev chevron when agenda view is active. */
    previousAgenda: string;
    /** aria-label on the next chevron when agenda view is active. */
    nextAgenda: string;
    /** Function leaf — `aria-label` template for the "+N more events" overflow chip. */
    moreEvents: (params: { count: number }) => string;
    /** VISIBLE overflow chip text, distinct from `moreEvents`, which names it for AT. */
    moreEventsShort: (params: { count: number }) => string;
    /** Segmented-control label for the month view. */
    viewMonth: string;
    /** Segmented-control label for the week view. */
    viewWeek: string;
    /** Segmented-control label for the day view. */
    viewDay: string;
    /** Segmented-control label for the agenda view. */
    viewAgenda: string;
    /** Column header for the resource-day-view lane holding events with no matching resource. */
    unassigned: string;
    /** Keyboard drag instructions, referenced by every draggable event block. */
    dragInstructions: string;
    /**
     * Live-region text while a drag proposes a new slot, and when a move is
     * accepted. `time` is the whole proposed slot, already formatted as a
     * range (e.g. "9:00 AM – 10:00 AM"), not a single instant.
     */
    dragMovedTo: (params: { event: string; time: string }) => string;
    /** Live-region text while a resize proposes a new end, and when one is accepted. */
    dragEndsAt: (params: { event: string; time: string }) => string;
    /** Live-region text when a placement is refused, by `canDropEvent` or by the drop handler. */
    dragRefused: (params: { event: string }) => string;
    /** Live-region text when a gesture is already against the edge of what the bounds allow. */
    dragAtEdge: (params: { event: string }) => string;
    /** Live-region text when a gesture ended exactly where it started, unrefused. */
    dragUnchanged: (params: { event: string }) => string;
    /** Live-region text when a gesture was abandoned (pointer cancelled, window blurred). */
    dragCancelled: (params: { event: string }) => string;
  };
  dateStrip: {
    /** aria-label of the previous-week icon button. */
    previousWeek: string;
    /** aria-label of the next-week icon button. */
    nextWeek: string;
    /** Function leaf — VISIBLE availability count on a day tile ("9 free"); also used in the tile's name. */
    free: (params: { count: number }) => string;
    /** Availability text of a day with no free times; the tile is disabled. */
    noTimes: string;
    /** Function leaf — a day tile's accessible name: long date + availability ("Wednesday, October 7, 9 free"). */
    day: (params: { date: string; availability: string }) => string;
    /** Function leaf — polite announcement after the week changes; `range` is e.g. "October 12 – 18". */
    range: (params: { range: string }) => string;
  };
  slotGrid: {
    /** Default empty state when no group has any slot. */
    empty: string;
  };
  datePicker: {
    /** Visible label / aria-label for the "Today" jump button. */
    today: string;
    /** aria-label for the ✕ clear button shown when a value is set. */
    clear: string;
    /** aria-label for the calendar-toggle button on the right of the input. */
    openCalendar: string;
    /** aria-label for the previous-month chevron in the popover header. */
    previousMonth: string;
    /** aria-label for the next-month chevron in the popover header. */
    nextMonth: string;
    /** aria-label for the range-start input (DateRangePicker dual-input). */
    rangeStart: string;
    /** aria-label for the range-end input (DateRangePicker dual-input). */
    rangeEnd: string;
    /** Visible label / aria-label for the time input rendered in `granularity="minute"` mode. */
    timeLabel: string;
    /** aria-label for the hours listbox column inside the `<TimeField>` popover. */
    timeHoursLabel: string;
    /** aria-label for the minutes listbox column inside the `<TimeField>` popover. */
    timeMinutesLabel: string;
    /** aria-label for the `<TimeField>` chevron toggle (opens the hour/minute lists). */
    timeOpenList: string;
    /** Visible label on the "Now" quick-pick button in the `<TimeField>` popover footer. */
    timeNow: string;
    /** aria-label for the AM/PM listbox column (12-hour cycle only). */
    timePeriodLabel: string;
    /** Row label for AM in the `<TimeField>` 12-hour period column. */
    timePeriodAm: string;
    /** Row label for PM in the `<TimeField>` 12-hour period column. */
    timePeriodPm: string;
    /** Placeholder for the `<TimeField>` text input in 24-hour cycle (e.g. `HH:mm`). */
    timePlaceholder24: string;
    /** Placeholder for the `<TimeField>` text input in 12-hour cycle (e.g. `h:mm AM/PM`). */
    timePlaceholder12: string;
    /** Day field in the empty date input's format hint (e.g. `DD` in `DD/MM/YYYY`). */
    placeholderDay: string;
    /** Month field in the empty date input's format hint (e.g. `MM` in `DD/MM/YYYY`). */
    placeholderMonth: string;
    /** Year field in the empty date input's format hint (e.g. `YYYY` in `DD/MM/YYYY`). */
    placeholderYear: string;
  };
  dateRangePicker: {
    /** Visible label / aria-label for the start-time input in `granularity="minute"` mode. */
    startTimeLabel: string;
    /** Visible label / aria-label for the end-time input in `granularity="minute"` mode. */
    endTimeLabel: string;
  };
  dataTable: {
    /** aria-label for the select-all checkbox in the header. */
    selectAll: string;
    /** aria-label for a row's selection checkbox. */
    selectRow: (params: { row: string }) => string;
    /** aria-label for a row's selection checkbox when the table supplies `getRowLabel`. */
    selectRowNamed: (params: { label: string }) => string;
    /** aria-label for a row's expansion toggle. */
    expandRow: (params: { row: string }) => string;
    /** aria-label for a row's expansion toggle when the table supplies `getRowLabel`. */
    expandRowNamed: (params: { label: string }) => string;
    /** aria-label for a column header's drag-to-reorder grip. */
    dragReorder: (params: { name: string }) => string;
    /** Same control on a column with no label of its own — never speaks `column.id`. */
    dragReorderUnnamed: string;
    /** Accessible label for the row-expansion toggle column header. */
    rowExpansion: string;
    /** Accessible label for the pinned-rows section / tbody. */
    pinnedRows: string;
    /** Default empty-state copy when no rows are rendered. */
    empty: string;
    /**
     * Announced from a polite live region while `loading` is true. `aria-busy`
     * on the table is not enough on its own — no mainstream screen reader
     * speaks `busy` on a non-live element, so the table would go from silent
     * to populated with nothing said.
     *
     * Gated on the SKELETON's visibility, not the raw `loading` prop: a table
     * configured `skeletonDelay={300}` has decided a 200ms load is not worth
     * showing anything for, and announcing it would be louder than the UI.
     * Background refetches over already-rendered rows stay silent for the same
     * reason — nothing visually changes, so nothing is announced.
     */
    loading: string;
    /**
     * Announced when the skeleton resolves. Without it the table goes from
     * "Loading rows…" to populated with nothing said — the same half-finished
     * shape `loading` exists to fix. Carries no row count on purpose: a count
     * needs three plural forms in ru for a number the user can read off the
     * table itself.
     */
    loaded: string;
    /**
     * Accessible name for a column's resize handle, interpolated with the
     * column label. The handle used to reuse the column header verbatim, which
     * did two wrong things at once: a keyboard user tabbing to it heard
     * "Name, separator" with no hint that it resizes, and — because the handle
     * is a NAMED DESCENDANT of the columnheader — the header's own name
     * computed as "Name Name".
     */
    resizeColumn: (params: { name: string }) => string;
    /** Same control on a column with no label of its own — never speaks `column.id`. */
    resizeColumnUnnamed: string;
    /** Accessible name for a column header whose author gave it no label. */
    unlabelledColumn: string;
    /**
     * Announced when a load resolves to nothing. Distinct from `empty`, which
     * is the VISIBLE empty-state copy: reusing that string put the same text
     * on screen and in the live region, so a name query for the empty state
     * matched twice. Announcing "Rows loaded" over an empty table was the bug
     * this replaces.
     */
    loadedEmpty: string;
    /**
     * Visible label on `ColumnVisibilityTrigger`'s button. It was a default
     * parameter value (`label = 'Columns'`) until #537 — still an inlined
     * English string under Hard rule 9, just one that hides in the signature
     * rather than in the markup, so a ru-locale consumer who passed no `label`
     * read an English trigger.
     */
    columns: string;
  };
  /**
   * Screen-reader copy for every dnd-kit drag surface in the library — Kanban,
   * Sortable, SortableGroup, DataTable column reorder and the RichTextEditor
   * block gutter. Passed to `<DndContext accessibility={…}>` so dnd-kit's
   * hard-coded English defaults never reach a live region.
   *
   * `item` and `container` are human labels the component resolves at the call
   * site (a card's text, a column header, a list's `aria-label`); `index` and
   * `total` are 1-based slot positions. Nothing here bakes in data.
   */
  drag: {
    /** Visually-hidden keyboard instructions, announced when a draggable takes focus. */
    instructions: string;
    /** Fallback name for a `Sortable.Handle` the consumer gave no `aria-label`. */
    handleLabel: string;
    /** Announced when a drag starts. */
    pickedUp: (params: { item: string }) => string;
    /** Announced when the drop slot changes, in a single-list component (Sortable, DataTable). */
    movedOver: (params: { item: string; index: number; total: number }) => string;
    /** Announced when the drop slot changes, in a multi-list component (Kanban, SortableGroup). */
    movedOverIn: (params: {
      item: string;
      index: number;
      total: number;
      container: string;
    }) => string;
    /** Announced when the drag is over a named status zone inside a list (Kanban). */
    movedOverZone: (params: { item: string; zone: string; container: string }) => string;
    /** Announced on a committed drop into a named status zone. */
    droppedInZone: (params: { item: string; zone: string; container: string }) => string;
    /** Announced while the drag is over a status zone that refuses it; releasing there cancels. */
    zoneUnavailable: (params: { item: string; zone: string; container: string }) => string;
    /** Announced while the drag is over no drop target at all. */
    movedOutside: (params: { item: string }) => string;
    /** Announced on a committed drop in a single-list component. */
    dropped: (params: { item: string; index: number; total: number }) => string;
    /** Announced on a committed drop into a named list. */
    droppedIn: (params: {
      item: string;
      index: number;
      total: number;
      container: string;
    }) => string;
    /** Announced when a release resolves to no slot, so nothing moved. */
    droppedNowhere: (params: { item: string }) => string;
    /**
     * Announced on a committed drop by a surface that has no numbered slots to
     * report — the RichTextEditor block gutter drags against the document flow,
     * not a list of droppables.
     */
    moved: (params: { item: string }) => string;
    /**
     * Announced on Escape, and on a release the component itself rejects — a
     * Kanban card let go outside the board is a cancel, not a drop.
     */
    cancelled: (params: { item: string }) => string;
    /** Stand-in for `item` when the component has no human label for what is being dragged. */
    unnamed: string;
    /** Stand-in for `container` when a list has no accessible name; `index` is 1-based. */
    unnamedContainer: (params: { index: number; total: number }) => string;
  };
  dashboardCanvas: {
    /** aria-label for the canvas root region. */
    canvas: string;
    /** aria-label on a section's collapse toggle when expanded (click collapses it); interpolates the section title. */
    sectionCollapse: (params: { title: string }) => string;
    /** aria-label on a section's collapse toggle when collapsed (click expands it); interpolates the section title. */
    sectionExpand: (params: { title: string }) => string;
    /** aria-roledescription for item cells in edit mode. */
    itemRole: string;
    /** Visually-hidden keyboard instructions referenced by aria-describedby (edit mode). */
    instructions: string;
    /** Instructions variant for readOnly canvases — collapse toggles are the only interaction. */
    instructionsReadOnly: string;
    /** Live announcement when an item is picked up for a keyboard move. */
    pickedUp: string;
    /** Live announcement after a picked item steps one cell (1-based column/row); `container` names the section while moving inside one. */
    movedTo: (params: { x: number; y: number; container?: string }) => string;
    /** Live announcement when a picked item is dropped. */
    dropped: string;
    /** Live announcement when a keyboard move is cancelled. */
    cancelled: string;
    /** Live announcement after a Shift+arrow resize (the engine-clamped size, in grid units). */
    resized: (params: { w: number; h: number }) => string;
    /** Live announcement when Shift+ArrowUp/Down is pressed on an `autoHeight` item (its height is not resizable). */
    autoHeightResize: string;
    /** Live announcement after a section band moves (1-based position). */
    sectionMoved: (params: { title: string; position?: number }) => string;
    /** Live announcement when a picked item crosses into a section. */
    enteredSection: (params: { title: string }) => string;
    /** Live announcement when a picked item crosses into the top-level grid. */
    enteredTopLevel: string;
    /** Hint inside an empty section body while a move (drag or keyboard pick) is in flight. */
    dropHint: string;
  };
  avatar: {
    /**
     * Presence status, folded into the avatar's accessible name (#506).
     * Colour alone carried this before, which WCAG 1.4.1 does not allow —
     * and OKLab separation, which the token gate measures, is blind to
     * colour-vision deficiency.
     */
    presence: {
      online: string;
      busy: string;
      away: string;
      offline: string;
    };
    /** Accessible name of a standalone AgentAvatar that acts for a member. */
    agent: {
      onBehalfOf: (params: { agent: string; member: string }) => string;
      onBehalfOfFormer: (params: { agent: string }) => string;
    };
  };
  personDisplay: {
    /** Visible prefix before the member an agent acts for ("for Ada"). */
    onBehalfOfPrefix: string;
    /** Visible text when the member was erased. */
    onBehalfOfFormer: string;
  };
  chatLauncher: {
    /** aria-label on the chat panel's header close (×) button. */
    close: string;
  };
  chatBubble: {
    /** Visually hidden prefix naming the speaker of a member bubble; a colon follows. */
    member: string;
    /** Visually hidden prefix naming the speaker of an assistant bubble; a colon follows. */
    assistant: string;
    /** Visually hidden text of a pending (typing) bubble. */
    pending: string;
  };
  avatarGroup: {
    /** aria-label on the overflow chip: how many avatars are not shown. */
    overflow: (params: { count: number }) => string;
  };
  optionsPicker: {
    /** aria-label for a group's expand/collapse toggle. */
    toggleGroup: (params: { label: string }) => string;
    /** Placeholder and aria-label for the filter (search) input. */
    filter: string;
    /** Label for the apply button. */
    apply: string;
    /** Label for the cancel button. */
    cancel: string;
    /** Copy shown when the filter query has no matches. */
    noMatches: string;
    /** Live-region + row text while an async `loadOptions` request is in flight. */
    statusLoading: string;
    /** Live-region + row text when `loadOptions` rejects. */
    loadFailed: string;
    /** Retry button in the async error row. */
    retry: string;
    /** Async-mode multi footer: how many values the draft holds. */
    selectedCount: (params: { count: number }) => string;
  };
  emojiPicker: {
    /** Placeholder + aria-label for the emoji search input. */
    search: string;
    /** Accessible label for the emoji listbox surface. */
    label: string;
    /** Section header for the recently-used emoji (the `recent` prop). */
    recent: string;
    /** Copy shown when the search query matches no emoji. */
    noResults: string;
    /** Localized section headers, keyed by `EmojiCategoryId`. */
    category: {
      /** Smileys & emotion section. */
      smileys: string;
      /** Hand-gesture section. */
      gestures: string;
      /** People & body section. */
      people: string;
      /** Animals & nature section. */
      animals: string;
      /** Food & drink section. */
      food: string;
      /** Activities & events section. */
      activities: string;
      /** Travel & places section. */
      travel: string;
      /** Objects section. */
      objects: string;
      /** Symbols section. */
      symbols: string;
      /** Flags section. */
      flags: string;
    };
  };
  pagination: {
    /** Visible label on the previous-page button. */
    previous: string;
    /** Visible label on the next-page button. */
    next: string;
    /** aria-label on the previous-page button. */
    previousAriaLabel: string;
    /** aria-label on the next-page button. */
    nextAriaLabel: string;
    /** aria-label on the wrapping `<nav>` element. */
    ariaLabel: string;
    /** Function leaf — aria-label template for a non-current page button. */
    pageAriaLabel: (params: { page: number }) => string;
    /** Function leaf — aria-label template for the current-page button. */
    currentPageAriaLabel: (params: { page: number }) => string;
  };
  select: {
    /** Visible text of the create-new row in a creatable Select. */
    createOption: (params: { label: string }) => string;
    /** aria-label on a multi-select chip's remove control. */
    removeChip: (params: { label: string }) => string;
    /** aria-label on the clear-selection (×) button inside Select. */
    clear: string;
    /** Placeholder for the search input in searchable Selects. */
    search: string;
    /** Copy shown when the Select listbox has no options matching the filter. */
    noOptions: string;
    /** Row text while an async `loadOptions` request is in flight. */
    loading: string;
    /** Row text when `loadOptions` rejects. */
    loadFailed: string;
    /** Retry control inside the error row. */
    retry: string;
    /** Empty-state copy when a search query matched nothing. */
    noResultsFor: (params: { query: string }) => string;
    /**
     * Announced from ONE live region the Select root owns, replacing the
     * per-row `aria-live` the three state rows used to carry.
     *
     * Those rows put `aria-live` on `<li role="presentation">`, and the region
     * mounted together with its text — which most screen readers do not
     * announce. That is the defect, and it stands on its own.
     *
     * A previous version of this note added that ARIA's presentational-role
     * conflict resolution would discard the `presentation` and expose the rows
     * as list items, an `aria-required-children` deviation. Spec-wise that is
     * arguable and axe-core flags it statically, but a reviewer measured
     * Chromium and it does NOT happen inside a `role="listbox"`: every such
     * `<li>` is exposed as role=none and ignored, with `aria-live`, with
     * `aria-label`, even with `tabindex`. Conflict resolution does fire in a
     * plain `<ul>`. Stated precisely rather than dropped, because the wrong
     * version was cited in four other files. The error row took a third route
     * with `role="alert"` on an `<li>` (#495).
     */
    statusLoading: string;
    /** Accessible name for a multi-select trigger, listing what is currently selected. */
    selectedPrefix: (params: { labels: string }) => string;
    /** Accessible name for a chips trigger with nothing selected yet. */
    openSelect: string;
  };
  phoneInput: {
    /** aria-label for the country picker Select. */
    countryLabel: string;
    /** Search placeholder inside the country picker. */
    countrySearch: string;
    /** aria-label for the national-number Input. */
    numberLabel: string;
    /** Placeholder in the national-number Input. */
    numberPlaceholder: string;
  };
  currencySelect: {
    /** Placeholder on the trigger when no currency is selected. */
    placeholder: string;
    /** Search placeholder for a currency picker with a text input (used by MoneyInput's internal picker). */
    search: string;
  };
  moneyInput: {
    /** aria-label for the currency picker (composed with the group label). */
    currencyLabel: string;
    /** aria-label for the amount Input. */
    amountLabel: string;
  };
  colorPicker: {
    /**
     * `aria-valuetext` for the saturation/brightness square, announced on
     * every keyboard adjustment of a `role="application"` element — so it was
     * arguably the most-spoken untranslated string in the library (#492).
     */
    saturationBrightnessValue: (params: { s: number; v: number }) => string;
    /** aria-label for the SV (saturation × brightness) square. */
    saturationBrightness: string;
    /** aria-label for the hue slider. */
    hue: string;
    /** aria-label for the hex value input. */
    hexValue: string;
    /** aria-label for the preset color swatch row. */
    presetColors: string;
    /** aria-label fallback for the default ColorPicker trigger button. */
    triggerLabel: string;
    /**
     * Function leaf — complete accessible-name template for the default ColorPicker
     * trigger. `label` is the resolved trigger purpose and `value` is the normalized
     * uppercase HEX value currently selected.
     */
    triggerAccessibleLabel: (params: { label: string; value: string }) => string;
  };
  iconPicker: {
    /** Default accessible purpose for the IconPicker trigger. */
    triggerLabel: string;
    /** Default purpose in colour mode (`color` passed); names the trigger and dialog. */
    triggerLabelWithColor: string;
    /** Visible heading naming the colour radiogroup in colour mode. */
    colorLabel: string;
    /** Visible heading naming the icon radiogroup in colour mode. */
    iconLabel: string;
  };
  /** Localized names for every categorical palette colour (`PaletteColor`). */
  palette: Record<PaletteColor, string>;
  drawer: {
    /** aria-label for the Drawer header's close button. */
    close: string;
  };
  fileUpload: {
    /** aria-label/title on the success Check icon in FileUpload's item list. */
    done: string;
    /** Fallback aria-label on the dropzone when `dropzoneLabel` is a ReactNode. */
    upload: string;
    /** Visible drag-hint copy inside the dropzone. */
    dragHint: string;
    /** Function leaf — aria-label template for the per-row uploading `<Progress>`. */
    uploadingAriaLabel: (params: { name: string }) => string;
    /**
     * Batch progress, announced from ONE region the FileUpload root owns.
     *
     * Per-row regions were the obvious shape and the wrong one: twelve files
     * resolving inside two seconds is twelve announcements. Counts are
     * formatted as `n / total` rather than "n files" so neither locale needs
     * plural agreement (#502).
     */
    batchUploading: (params: { done: number; total: number }) => string;
    /** Batch outcome, announced once the last transfer settles. */
    batchSettled: (params: { done: number; total: number; failed: number }) => string;
    /**
     * Remove-control name for a row that FAILED. The failure was plain text in
     * a non-focusable `<li>`, and the row's only focusable control was named
     * "Remove {file}" — so a user tabbing there later learned nothing about it.
     */
    removeFailedAriaLabel: (params: { name: string }) => string;
    /** Function leaf — aria-label template for the per-row remove (×) button. */
    removeAriaLabel: (params: { name: string }) => string;
  };
  flowCanvas: {
    /** aria-label for the canvas region when the consumer supplies none. */
    canvasLabel: string;
    /** Visually-hidden keyboard instructions referenced by aria-describedby. */
    instructions: string;
    /**
     * Instructions variant for readOnly canvases — navigation, open, and zoom
     * only; the editing cheat-sheet would contradict actual behavior.
     */
    instructionsReadOnly: string;
    /** aria-roledescription for node elements. */
    nodeRole: string;
    /** aria-roledescription for edge elements. */
    edgeRole: string;
    /** aria-label for the zoom-in control. */
    zoomIn: string;
    /** aria-label for the zoom-out control. */
    zoomOut: string;
    /** aria-label for the zoom-to-fit control. */
    zoomToFit: string;
    /** aria-label for an edge: "From X to Y". */
    edgeLabel: (params: { from: string; to: string }) => string;
    /** Live announcement when node focus moves. */
    nodeFocused: (params: { label: string; index: number; total: number }) => string;
    /** Live announcement when edge focus moves (E cycling). */
    edgeFocused: (params: { from: string; to: string; index: number; total: number }) => string;
    /** Live announcement when keyboard connect mode starts. */
    connectStart: (params: { label: string }) => string;
    /** Live announcement when the connect target changes. */
    connectTarget: (params: { label: string }) => string;
    /** Live announcement when an arrow press finds no valid target while connecting. */
    connectNoTarget: string;
    /** Live announcement when a connection is requested. */
    connectDone: (params: { from: string; to: string }) => string;
    /** Live announcement when connect mode is cancelled. */
    connectCancelled: string;
    /** Live announcement when keyboard rewire of the SOURCE endpoint starts (`Shift+R`). */
    rewireStartSource: string;
    /** Live announcement when keyboard rewire of the TARGET endpoint starts (`R`). */
    rewireStartTarget: string;
    /** Live announcement when an edge endpoint is rewired to a new node. */
    rewireDone: (params: { from: string; to: string }) => string;
    /** Live announcement after a node is moved (drag or keyboard nudge). */
    nodeMoved: (params: { label: string }) => string;
    /** Live announcement when the selection is cleared. */
    selectionCleared: string;
    /** Live announcement when the focused node/edge left the graph and focus returned to the canvas. */
    focusReturned: string;
    /** Live announcement after zooming. */
    zoomLevel: (params: { percent: number }) => string;
    /** aria-label for the maximize (enter-fullscreen) toggle. */
    enterFullscreen: string;
    /** aria-label for the restore (exit-fullscreen) toggle. */
    exitFullscreen: string;
    /** aria-label for the consumer controls toolbar (top-left slot). */
    controlsLabel: string;
    /** Live announcement when the canvas is maximized. */
    maximized: string;
    /** Live announcement when the canvas is restored from maximize. */
    restored: string;
  };
  imageCrop: {
    /** Shown in place of the image when it fails to load. */
    loadError: string;
    /** Reset-crop button label. */
    reset: string;
    /** Accessible name of the crop group. */
    label: string;
    /** Accessible name of the aspect-ratio switcher. */
    aspectRatio: string;
    /** Screen-reader description of pointer and keyboard controls. */
    keyboardHint: string;
    /** Current crop area announced as the viewport's value (rounded source px). */
    areaValue: (params: { x: number; y: number; width: number; height: number }) => string;
  };
  kanban: {
    /** aria-label for the Kanban scroll container (the board itself). */
    board: string;
    /**
     * Stand-in name for a column in drag announcements when the consumer gave
     * `<Kanban.Column>` no `aria-label`; `index` is 1-based in board order.
     */
    unnamedColumn: (params: { index: number; total: number }) => string;
  };
  modal: {
    /** aria-label for the Modal header's close button. */
    close: string;
  };
  tour: {
    /** Tour footer: advance to the next step. */
    next: string;
    /** Tour footer: go back one step. */
    back: string;
    /** Tour footer: end the tour early (`onFinish('skipped')`). */
    skip: string;
    /** Tour footer: last-step button, unless the consumer passes `doneLabel`. */
    done: string;
    /** Visible progress line on the Tour card. `current` is 1-based. */
    progress: (params: { current: number; total: number }) => string;
    /** Announced via a live region while a step's target hasn't mounted yet. */
    waiting: string;
    /** Visible hint on a click-to-continue step (`advanceOn: 'click'`). */
    clickHint: string;
  };
  toast: {
    /** aria-label for an individual toast's dismiss button. */
    dismiss: string;
    /** aria-label for the toast region (ToastViewport). */
    notifications: string;
  };
  stagePath: {
    /** Visually hidden state word after a done stage's label ("Lead, completed"). */
    completed: string;
    /** Visually hidden state word after an upcoming stage's label ("Negotiation, upcoming"). */
    upcoming: string;
  };
  breadcrumb: {
    /** aria-label fallback for the `<nav>` wrapping a Breadcrumb. */
    ariaLabel: string;
  };
  filterChip: {
    /** aria-label fallback for the per-chip dismiss (×) button. */
    dismiss: string;
  };
  entityChip: {
    /**
     * State word rendered visually hidden inside an `unavailable` `EntityChip`,
     * so the state reaches assistive tech instead of being carried by the muted
     * colour alone. It joins a LINKED chip's accessible name
     * ("Appointment (unavailable)"); a target-less chip is `role=generic`,
     * which has no accessible name, so there it is read as chip content.
     * Include the surrounding punctuation — other locales may want different
     * marks than English's parentheses.
     */
    unavailable: string;
    /**
     * Visually-hidden state word for a `loading` `EntityChip`. `aria-busy` is a
     * global ARIA state, so unlike `aria-disabled` it is valid on the chip's
     * role-less span and browsers do expose it — but no mainstream screen
     * reader reliably conveys `busy` on a non-live element, and the ellipsis is
     * `aria-hidden`. The label reached the user; the STATE did not. Include the
     * surrounding punctuation.
     *
     * Note this makes a loading chip's accessible name CHANGE when it resolves.
     * That is the cost of announcing a transient state at all; the alternative
     * is a consumer-owned `aria-live` region, which the chip cannot provide.
     */
    loading: string;
  };
  dashboardWidget: {
    /** Visually hidden prefix of a KPI trend going up ("Increase"). */
    trendUp: string;
    /** Visually hidden prefix of a KPI trend going down ("Decrease"). */
    trendDown: string;
    /** Visually hidden prefix of a flat KPI trend ("No change"). */
    trendFlat: string;
    /** Visually hidden body text while `loading` (read when browsing the widget; not a live region). */
    loading: string;
  };
  stat: {
    /** Visually hidden text in a StatTile's value slot while its StatGroup is `loading` (read when browsing; not a live region). */
    loading: string;
    /** Visually hidden text beside the "—" shown when a StatTile's `value` is null/undefined. */
    noData: string;
  };
  chart: {
    /** EmptyState title when every value is null/zero and no `emptyMessage` is given. */
    empty: string;
    /** Accessible description of the focusable plot area (its name is the chart label); says arrow keys inspect values and that the data table lists every value (screen readers in browse mode use the table). */
    keyboardHint: string;
    /** Header of the data table's first (category) column. */
    category: string;
    /** Data-table cell text for a null value. */
    noData: string;
    /** @deprecated Unused since the data table's notes column took `notes`; kept so existing overrides still type-check. */
    markers: string;
    /** Header of the data table's notes column (the labels of the markers and annotations on each category). */
    notes: string;
    /** Header of the data table's details column (the strings `details` returns for each category). */
    details: string;
    /** Appended to `keyboardHint` when range selection is enabled: says Space selects the inspected category and Shift+arrows select a range. */
    rangeHint: string;
    /** Appended to `keyboardHint` when `zoomGestures` is on: says the plus and minus keys zoom. */
    zoomHint: string;
    /** Label of the header button that zooms the plot to the selected range. */
    zoomToSelection: string;
    /** Label of the header button that leaves the zoomed range and shows every category. */
    resetZoom: string;
    /** Live announcement of a selected range of categories. */
    selected: (params: { from: string; to: string }) => string;
    /** Live announcement of a selection of a single category. */
    selectedOne: (params: { category: string }) => string;
    /** Live announcement when the selection is cleared. */
    selectionCleared: string;
    /** Zoomed range of categories: part of the plot's description and appended to the data-table caption while zoomed. */
    zoomed: (params: { from: string; to: string }) => string;
    /** Zoom to a single category: part of the plot's description and appended to the data-table caption while zoomed. */
    zoomedOne: (params: { category: string }) => string;
  };
  funnelChart: {
    /** Accessible description of the focusable plot (its name is the chart label); says arrow keys inspect stages and that the data table lists every value. */
    keyboardHint: string;
    /** Header of the data table's stage column. */
    stage: string;
    /** Header of the data table's value column and the tooltip's value row label. */
    value: string;
    /** Header of the data table's step-conversion column (this stage / previous stage). */
    stepConversion: string;
    /** Header of the data table's share column (this stage / first stage). */
    shareOfFirst: string;
    /** A ratio relative to a named stage, e.g. "40% of Proposal" (tooltip, announcement). `percent` is already formatted. */
    ofStage: (params: { percent: string; stage: string }) => string;
    /** Data-table cell for an undefined ratio (first stage's step, or a previous stage of 0). */
    noData: string;
    /** Header of the vertical layout's visible step-conversion column ("vs previous"). */
    vsPrevious: string;
  };
  donutChart: {
    /** Accessible description of the focusable ring (its name is the chart label); says arrow keys inspect segments and that the data table lists every value. */
    keyboardHint: string;
    /** Appended to the ring's description when segments are activatable (`onSegmentClick`): says Enter opens the inspected segment. */
    activateHint: string;
    /** Default centre caption under the total when `centerLabel` is not given. */
    total: string;
    /** Header of the data table's segment column. */
    segment: string;
    /** Header of the data table's value column and the tooltip's value row label. */
    value: string;
    /** Header of the data table's share column (segment / total) and the tooltip's share line. */
    share: string;
    /** EmptyState title when there are no segments or every value is 0 and `emptyMessage` is not given. */
    empty: string;
  };
  scatterChart: {
    /** Accessible description of the focusable plot (its name is the chart label); says arrow keys walk the points in order of x and that the data table lists every value. */
    keyboardHint: string;
    /** Header of the data table's series column. */
    series: string;
    /** Header of the size column and the size name in the tooltip/announcement when `sizeLabel` is not given. */
    size: string;
    /** Header of the data table's column of point labels (`ScatterPoint.label`). */
    pointLabel: string;
  };
  heatmap: {
    /** Accessible description of the focusable grid (its name is the heatmap label); says arrows move by cell, Home/End within a row, Ctrl+Home/End to the corners, and that the data table lists every value. */
    keyboardHint: string;
    /** Text of a cell with no value (`null`): its announcement, tooltip and data-table cell, and the legend entry for empty cells ("No data"). */
    noData: string;
  };
  sparkline: {
    /** Accessible name of a Sparkline with data: label plus the series summary. */
    summary: (params: {
      label: string;
      first: string;
      last: string;
      min: string;
      max: string;
    }) => string;
    /** Accessible name of a Sparkline with no finite values. */
    noData: (params: { label: string }) => string;
  };
  treeView: {
    /** Name and text of a level whose children are loading, and of an overflow row while it loads more ("Loading…"); also announced when a user-triggered load is slow. */
    loading: string;
    /** Name and text of a level whose children failed to load ("Couldn't load"); also announced. */
    loadError: string;
    /** Action appended to the error row's name and text when `onRetry` is passed ("Retry"). */
    retry: string;
    /** Description of a `view="chart"` tree: how the arrow keys move. */
    chartHint: string;
    /** `aria-description` of a tree with `onMove`: the keyboard move shortcuts. */
    moveHint: string;
    /** Announced when Ctrl/Cmd+Shift+Up is at the first sibling. */
    moveBoundaryUp: string;
    /** Announced when Ctrl/Cmd+Shift+Down is at the last sibling. */
    moveBoundaryDown: string;
    /** Announced when Ctrl/Cmd+Shift+Right has no previous sibling to move into. */
    moveBoundaryIn: string;
    /** Announced when Ctrl/Cmd+Shift+Left is already at the root level. */
    moveBoundaryOut: string;
    /** Announced when `canDrop` vetoes a keyboard move. */
    moveRefused: string;
    /** Announced after a move into a parent at a known position. */
    movedInto: (params: {
      name: string;
      parent: string;
      position: number;
      total: number;
    }) => string;
    /** Announced after a move into a parent at an unknown position. */
    movedIntoNoPosition: (params: { name: string; parent: string }) => string;
    /** Announced after a move to the root level at a known position. */
    movedToRoot: (params: { name: string; position: number; total: number }) => string;
    /** Announced after a move to the root level at an unknown position. */
    movedToRootNoPosition: (params: { name: string }) => string;
    /** Announced while a pointer drag hovers the drop slot above `target` ("Setup: before FAQ"). */
    dragOverBefore: (params: { name: string; target: string }) => string;
    /** Announced while a pointer drag hovers the drop slot below `target`. */
    dragOverAfter: (params: { name: string; target: string }) => string;
    /** Announced while a pointer drag hovers `target` itself, to drop into it. */
    dragOverInside: (params: { name: string; target: string }) => string;
    /** `aria-description` of a row with `rowActions`: the shortcut that opens its menu. */
    actionsHint: string;
    /** Tooltip of a row's "⋯" button that opens its actions menu ("More actions for Sales"). */
    moreActions: (params: { label: string }) => string;
  };
  catalogPicker: {
    /** Placeholder + aria-label of the catalog search input. */
    search: string;
    /** Accessible name of the category pill group. */
    categories: string;
    /** Label of the first category pill that shows every item. */
    all: string;
    /** Function leaf — visible + announced result count ("12 results"). */
    resultCount: (params: { count: number }) => string;
    /** Empty-state title when search/category match nothing. */
    noMatches: string;
  };
  pillMenu: {
    /**
     * Function leaf — the trigger's accessible name: `label` is the consumer's
     * `label` prop (or `defaultLabel`), `name` the current value's name
     * ("Change status: In progress", "Change type: Bug").
     */
    change: (params: { label: string; name: string }) => string;
    /** What the value is when the consumer passes no `label` — keeps "Change status". */
    defaultLabel: string;
    /**
     * Announced from a polite live region while a value change is in flight.
     * The trigger's `aria-busy` is inert to screen readers, and the name is
     * deliberately NOT mutated here: the user is focused on the control they
     * just activated, so this is a change to announce, not a property of the
     * thing they arrived at.
     */
    busy: string;
  };
  pageHeader: {
    /** aria-label fallback for `<PageHeader.BackButton>`. */
    back: string;
  };
  rail: {
    /** aria-label on the CollapseToggle button when the rail is collapsed (pressing it expands). */
    expand: string;
    /** aria-label on the CollapseToggle button when the rail is expanded (pressing it collapses). */
    collapse: string;
    /** Default aria-label on the rail's wrapping `<nav>` landmark. */
    navigation: string;
    /**
     * aria-label prefix on a linkable `<Rail.Group>`'s chevron button while the
     * group is closed. Interpolated with the group's own label at the call site
     * (`Expand Deals`).
     */
    expandGroup: string;
    /**
     * aria-label prefix on a linkable `<Rail.Group>`'s chevron button while the
     * group is open. Interpolated with the group's own label at the call site
     * (`Collapse Deals`).
     */
    collapseGroup: string;
  };
  topBar: {
    /** Default aria-label on the wrapping `<header>` landmark. */
    label: string;
    /** Default aria-label on the `<TopBar.Search>` input when neither `aria-label` nor `placeholder` is set. */
    search: string;
    /** Default `emptyMessage` of the `<TopBar.Search>` results panel; also announced. */
    searchEmpty: string;
    /** Loading row of the `<TopBar.Search>` results panel; also announced. */
    searchLoading: string;
    /** Live-region result count of the `<TopBar.Search>` results panel. */
    searchResults: (params: { count: number }) => string;
  };
  toolWindows: {
    /** aria-label on the ToolWindows tool strip on the inline-start edge. */
    startStrip: string;
    /** aria-label on the ToolWindows tool strip on the inline-end edge. */
    endStrip: string;
    /** aria-label on a ToolWindows panel's icon-only Hide button, naming the tool (`Hide Catalog`). */
    hide: (params: { label: string }) => string;
    /** aria-label prefix on a panel/main splitter, followed by the tool's label (`Resize Catalog`). */
    resize: string;
    /** aria-label on the splitter between the two bottom panels. */
    resizeSplit: string;
  };
  field: {
    /** Marker appended to a Field's label when the field is optional. */
    optional: string;
  };
  liquidEditor: {
    /** Toolbar button label that opens the tag-insert menu. */
    insertTag: string;
    /** One-line description shown under each Insert tag menu item, keyed by snippet id. */
    tagDescription: Record<LiquidTagSnippetId, string>;
    /** Toolbar button label that opens the variable-insert menu. */
    insertVariable: string;
    /** Empty-state copy when there are no variables to insert / suggest. */
    noVariables: string;
    /** Label for the preview pane + its show/hide toggle. */
    preview: string;
    /** Copy shown in the preview pane while the consumer is rendering. */
    previewRendering: string;
    /** Copy shown in the preview pane when rendering failed. */
    previewError: string;
    /** Function leaf — footer warning naming an unknown variable. */
    unknownVariable: (params: { name: string }) => string;
    /** Default aria-label on the editor textarea when none is supplied. */
    editorLabel: string;
    /** aria-label on the autocomplete suggestion listbox. */
    suggestions: string;
    /** Muted tag marking a collection (array) variable in menus. */
    collectionTag: string;
  };
  richText: {
    /** Function leaf — aria-label on an inline-image trigger (`onImageActivate`).
     * `name` is the image's alt, else its file name; may be empty. */
    openImage: (params: { name: string }) => string;
    /** Accessible name of a checklist checkbox whose item text is empty. */
    checklistItem: string;
    /** Function leaf — default `title` of an embed iframe without its own title: "<provider>: <url>". */
    embedTitle: (params: { provider: string; url: string }) => string;
    /** Function leaf — privacy-mode placeholder button: loads the third-party embed on click. */
    embedLoad: (params: { provider: string }) => string;
    /** Privacy-mode note under the placeholder button. */
    embedPrivacyNote: string;
    /** Hidden accessible name of a read-only toggle whose summary line is empty. */
    toggleUntitled: string;
    /** "Table": a read-only table's scroll region name, the editor's table toolbar name, and the toolbar dropdown / slash-menu item. */
    table: string;
    /** Visually hidden name of a read-only table header cell with no text (never an unnamed header). */
    tableEmptyHeader: string;
    /** Visually hidden label that opens a callout, so its tone is not carried by colour alone. */
    calloutTone: {
      /** `info` callout (GitHub alert NOTE). */
      info: string;
      /** `success` callout (GitHub alert TIP). */
      success: string;
      /** `neutral` callout (GitHub alert IMPORTANT). */
      neutral: string;
      /** `warning` callout (GitHub alert WARNING). */
      warning: string;
      /** `danger` callout (GitHub alert CAUTION). */
      danger: string;
    };
  };
  richTextEditor: {
    /** Status indicator text: every change has reached the app's transport. */
    synced: string;
    /** Status indicator text: the transport is (re)connecting. */
    connecting: string;
    /** Status indicator text (short, visible): no connection. */
    offline: string;
    /** Follows `offline` in the announcement and accessible text: edits are kept and sync on reconnect. */
    offlineHint: string;
    /** Function leaf — status area's accessible text listing the other people editing (quote names, don't inflect them). */
    othersEditing: (params: { names: readonly string[] }) => string;
    /** An `uploading` attachment whose uploader has left the document. */
    uploadInterrupted: string;
    /** Default aria-label for the editable region when none is supplied. */
    editorLabel: string;
    /** aria-label on the formatting toolbar (`role="toolbar"`). */
    toolbar: string;
    /** aria-label on the block-type dropdown trigger. */
    blockType: string;
    /** Block-type menu item + trigger label for a normal paragraph. */
    paragraph: string;
    /** Block-type menu item + trigger label for a level-1 heading. */
    heading1: string;
    /** Block-type menu item + trigger label for a level-2 heading. */
    heading2: string;
    /** Block-type menu item + trigger label for a level-3 heading. */
    heading3: string;
    /** Block-type menu item + trigger label for a blockquote. */
    blockquote: string;
    /** Block-type menu item + trigger label for a code block. */
    codeBlock: string;
    /** Block-type menu item that inserts a divider (horizontal rule) at the caret. */
    divider: string;
    /** Block-type trigger label when the selection spans mixed block types. */
    mixed: string;
    /** aria-label on the bold mark toggle button. */
    bold: string;
    /** aria-label on the italic mark toggle button. */
    italic: string;
    /** aria-label on the underline mark toggle button. */
    underline: string;
    /** aria-label on the strikethrough mark toggle button. */
    strike: string;
    /** aria-label on the inline-code mark toggle button. */
    inlineCode: string;
    /** aria-label of the language picker shown on a focused code block. */
    codeLanguage: string;
    /** aria-label on a collapsed toggle block's chevron button (click expands it). */
    toggleExpand: string;
    /** aria-label on an expanded toggle block's chevron button (click collapses it). */
    toggleCollapse: string;
    /** Language-picker option for a code block with no language. */
    plainText: string;
    /** aria-label on the bullet-list toggle button. */
    bulletList: string;
    /** aria-label on the numbered-list toggle button. */
    orderedList: string;
    /** aria-label on the checklist toggle button; also the block menu's "Turn into" item. */
    checklist: string;
    /** aria-label on the toolbar Link button. */
    link: string;
    /** Emoji-insert toolbar button. */
    emoji: string;
    /** Label (aria) for the URL field in the link bubble. */
    linkUrl: string;
    /** Placeholder for the URL field in the link bubble. */
    linkUrlPlaceholder: string;
    /** Apply button in the link bubble. */
    linkApply: string;
    /** Remove-link button in the link bubble (shown when editing a link). */
    linkRemove: string;
    /** Accessible name for the link bubble's form group. */
    linkEditorLabel: string;
    /** aria-label on the toolbar Undo button. */
    undo: string;
    /** aria-label on the toolbar Redo button. */
    redo: string;
    /** Accessible name for the mentions autocomplete listbox. */
    mentionsLabel: string;
    /** Empty-state row when no mention candidates match. */
    mentionsEmpty: string;
    /** Accessible name of the `/` insert-block menu (listbox). */
    slashMenuLabel: string;
    /** Slash-menu group heading: text blocks. */
    slashGroupText: string;
    /** Slash-menu group heading: lists. */
    slashGroupLists: string;
    /** Slash-menu group heading: images and files. */
    slashGroupMedia: string;
    /** Slash-menu group heading: code, divider and other blocks. */
    slashGroupAdvanced: string;
    /** Slash-menu disabled option shown when nothing matches the typed query. */
    slashNoMatches: string;
    /** Slash-menu item that opens the upload picker for an image. */
    slashImage: string;
    /** Slash-menu item that opens the upload picker for a file. */
    slashFile: string;
    /** Slash-menu hint under "Paragraph". */
    slashParagraphHint: string;
    /** Slash-menu hint under "Heading 1". */
    slashHeading1Hint: string;
    /** Slash-menu hint under "Heading 2". */
    slashHeading2Hint: string;
    /** Slash-menu hint under "Heading 3". */
    slashHeading3Hint: string;
    /** Slash-menu hint under "Quote". */
    slashQuoteHint: string;
    /** Slash-menu hint under "Code block". */
    slashCodeHint: string;
    /** Slash-menu hint under "Bullet list". */
    slashBulletHint: string;
    /** Slash-menu hint under "Numbered list". */
    slashNumberedHint: string;
    /** Slash-menu hint under "Checklist". */
    slashChecklistHint: string;
    /** Slash-menu hint under "Divider". */
    slashDividerHint: string;
    /** Slash-menu hint under "Image". */
    slashImageHint: string;
    /** Slash-menu hint under "File". */
    slashFileHint: string;
    /** aria-label on the block "insert below" (＋) gutter button. */
    blockInsert: string;
    /** ⠿ block-menu item that inserts a divider below the block. */
    blockInsertDivider: string;
    /** aria-label on the block actions (⠿) gutter handle. */
    blockActions: string;
    /** "Turn into" submenu label in the block menu. */
    blockTurnInto: string;
    /** "Duplicate" item in the block menu. */
    blockDuplicate: string;
    /** "Move up" item in the block menu. */
    blockMoveUp: string;
    /** "Move down" item in the block menu. */
    blockMoveDown: string;
    /** "Delete" item in the block menu. */
    blockDelete: string;
    /** Container block name: toolbar block dropdown, "Turn into" and slash-menu item. */
    callout: string;
    /** Collapsible container block name: toolbar block dropdown, "Turn into" and slash-menu item. */
    toggle: string;
    /** Slash-menu hint under "Callout". */
    slashCalloutHint: string;
    /** Slash-menu hint under "Toggle". */
    slashToggleHint: string;
    /** Slash-menu hint under "Table". */
    slashTableHint: string;
    /** ⠿ block-menu item that inserts a table below the block. */
    blockInsertTable: string;
    /** Table toolbar: add a row above the caret's row. */
    tableAddRowAbove: string;
    /** Table toolbar: add a row below the caret's row. */
    tableAddRowBelow: string;
    /** Table toolbar: add a column to the left of the caret's column (physical; in RTL that is after it). */
    tableAddColumnLeft: string;
    /** Table toolbar: add a column to the right of the caret's column (physical; in RTL that is before it). */
    tableAddColumnRight: string;
    /** Table toolbar: delete the caret's row (the last one deletes the table). */
    tableDeleteRow: string;
    /** Table toolbar: delete the caret's column (the last one deletes the table). */
    tableDeleteColumn: string;
    /** Table toolbar toggle (aria-pressed): the first row is a header row. */
    tableHeaderRow: string;
    /** Table toolbar: delete the whole table. */
    tableDelete: string;
    /** aria-label of a column-resize separator on column `n`'s inline-end border (1-based). */
    tableResizeColumn: (params: { n: number }) => string;
    /**
     * Announced (polite live region) when a table cell rectangle is selected or resized: `count`
     * cells, `from` / `to` its top-left / bottom-right corners as column letter + row ("B1").
     */
    tableCellsSelected: (params: { count: number; from: string; to: string }) => string;
    /** Block-menu item on a callout / toggle that lifts its blocks out and removes it. */
    unwrap: string;
    /** Block-menu submenu on a callout: its tone. */
    calloutTone: string;
    /** Callout tone option `info`. */
    toneInfo: string;
    /** Callout tone option `success`. */
    toneSuccess: string;
    /** Callout tone option `warning`. */
    toneWarning: string;
    /** Callout tone option `danger`. */
    toneDanger: string;
    /** Callout tone option `neutral`. */
    toneNeutral: string;
    /** Block-menu item on a callout that opens the emoji picker for its icon; also the picker's accessible name. */
    calloutIcon: string;
    /** Button in the callout icon picker that removes the icon. */
    removeIcon: string;
    /** aria-label on the toolbar upload button. */
    upload: string;
    /** Spinner aria-label while a file uploads. */
    uploadingFile: string;
    /** Error-state label when an upload fails. */
    uploadFailed: string;
    /** Retry action on a failed upload. */
    uploadRetry: string;
    /** Remove action on a failed upload. */
    uploadRemove: string;
    /** Block-menu item: turn a link-only paragraph into a link preview card. */
    showAsCard: string;
    /** Block-menu item: turn a link-only paragraph into a provider embed. */
    embed: string;
    /** Block-menu item: turn a link card or embed back into a link paragraph. */
    showAsLink: string;
    /** Block-menu item: re-resolve a link card's preview snapshot. */
    refreshPreview: string;
    /** Live-region text while a link preview resolves. */
    previewLoading: string;
    /** Live-region text when a link preview could not be resolved (the link stays). */
    previewFailed: string;
    /** aria-label of the chooser shown after pasting a lone URL into an empty paragraph. */
    pasteOptions: string;
    /** Live-region hint when the paste chooser opens (it does not take focus). */
    pasteOptionsHint: string;
    /** Paste chooser item: keep the pasted URL as a link. */
    pasteAsLink: string;
    /** Paste chooser item: turn the pasted URL into a link preview card. */
    pasteAsCard: string;
    /** Paste chooser item: turn the pasted URL into a provider embed. */
    pasteAsEmbed: string;
    /** "Configure" block-menu item label + config-popover aria-label. */
    attachmentConfigure: string;
    /** Alt-text field label. */
    attachmentAlt: string;
    /** Alignment group label. */
    attachmentAlign: string;
    /** Align-left button aria-label. */
    attachmentAlignLeft: string;
    /** Align-center button aria-label. */
    attachmentAlignCenter: string;
    /** Align-right button aria-label. */
    attachmentAlignRight: string;
    /** Width slider label. */
    attachmentWidth: string;
    /** Reset-width button. */
    attachmentWidthReset: string;
    /** Image resize-handle tooltip. */
    attachmentResize: string;
    /** Replace-file button. */
    attachmentReplace: string;
    /** Open-in-new-tab link. */
    attachmentOpen: string;
    /** Download-file link. */
    attachmentDownload: string;
    /** aria-label on the Text-color toolbar button / block submenu + the text-color menu's group label. */
    textColor: string;
    /** aria-label on the Highlight toolbar button / block submenu + the highlight menu's group label. */
    highlight: string;
    /** aria-label on the Default/clear color badge (resets to the default color). */
    colorClear: string;
    /** aria-label on the gray default color badge. */
    colorGray: string;
    /** aria-label on the red palette color badge. */
    colorRed: string;
    /** aria-label on the coral palette color badge. */
    colorCoral: string;
    /** aria-label on the orange palette color badge. */
    colorOrange: string;
    /** aria-label on the amber palette color badge. */
    colorAmber: string;
    /** aria-label on the gold palette color badge. */
    colorGold: string;
    /** aria-label on the yellow palette color badge. */
    colorYellow: string;
    /** aria-label on the olive palette color badge. */
    colorOlive: string;
    /** aria-label on the lime palette color badge. */
    colorLime: string;
    /** aria-label on the green palette color badge. */
    colorGreen: string;
    /** aria-label on the emerald palette color badge. */
    colorEmerald: string;
    /** aria-label on the mint palette color badge. */
    colorMint: string;
    /** aria-label on the teal palette color badge. */
    colorTeal: string;
    /** aria-label on the cyan palette color badge. */
    colorCyan: string;
    /** aria-label on the sky palette color badge. */
    colorSky: string;
    /** aria-label on the blue palette color badge. */
    colorBlue: string;
    /** aria-label on the navy palette color badge. */
    colorNavy: string;
    /** aria-label on the indigo palette color badge. */
    colorIndigo: string;
    /** aria-label on the violet palette color badge. */
    colorViolet: string;
    /** aria-label on the lavender palette color badge. */
    colorLavender: string;
    /** aria-label on the purple palette color badge. */
    colorPurple: string;
    /** aria-label on the plum palette color badge. */
    colorPlum: string;
    /** aria-label on the fuchsia palette color badge. */
    colorFuchsia: string;
    /** aria-label on the magenta palette color badge. */
    colorMagenta: string;
    /** aria-label on the pink palette color badge. */
    colorPink: string;
    /** aria-label on the rose palette color badge. */
    colorRose: string;
    /** aria-label on the brown palette color badge. */
    colorBrown: string;
    /** aria-label on the taupe palette color badge. */
    colorTaupe: string;
    /** aria-label on the slate palette color badge. */
    colorSlate: string;
    /** aria-label on the stone palette color badge. */
    colorStone: string;
    /** aria-label on the charcoal palette color badge. */
    colorCharcoal: string;
  };
  relativeDateInput: {
    /** Point anchor option: today (start of the current day). */
    today: string;
    /** Point anchor option: the current moment (only with `allowNow`). */
    now: string;
    /** Function leaf — a period-boundary anchor option ("End of next quarter"). */
    boundary: (params: {
      edge: 'start' | 'end';
      scope: 'this' | 'last' | 'next';
      period: 'week' | 'month' | 'quarter' | 'year';
    }) => string;
    /**
     * Function leaf — a unit option, agreeing with the current amount `n`
     * ("1 day" / "7 days"; ru «1 день» / «2 дня» / «5 дней»). `n` is 0 while the amount is invalid.
     */
    units: (params: { unit: 'd' | 'w' | 'm' | 'y' | 'h' | 'min'; n: number }) => string;
    /** Function leaf — a whole calendar period option ("This week", "Last quarter"). */
    calendarPeriod: (params: {
      scope: 'this' | 'last' | 'next';
      period: 'week' | 'month' | 'quarter' | 'year';
    }) => string;
    /** Function leaf — a period-to-date option ("Month to date"). */
    periodToDate: (params: { period: 'week' | 'month' | 'quarter' | 'year' }) => string;
    /** Range kind options. */
    kinds: {
      /** Rolling window ending now: "Past · 30 · days" (`last:30d`). */
      past: string;
      /** Rolling window starting now: "Coming · 7 · days" (`next:7d`). */
      coming: string;
      /** A whole week/month/quarter/year: this, last or next. */
      calendar: string;
      /** The current period up to today. */
      toDate: string;
    };
    /** Label of the "Exact date" switch (point mode). */
    exactDate: string;
    /** aria-label on the exact-date DatePicker. */
    date: string;
    /** aria-label on the offset sign select (+ / −). */
    sign: string;
    /** aria-label on the numeric amount input. */
    amount: string;
    /** aria-label on the unit select. */
    unit: string;
    /** aria-label on the point anchor select. */
    anchor: string;
    /** aria-label on the range kind select. */
    kind: string;
    /** aria-label on the range period select. */
    period: string;
    /** Function leaf — inline error under an out-of-range or non-integer amount. */
    errorRange: (params: { min: number; max: number }) => string;
    /** Function leaf — muted note when the incoming `value` doesn't parse. */
    unrecognised: (params: { value: string }) => string;
  };
}

/**
 * Locale code. The package ships `en` (built in) and `ru` (pass `messages={ru}`);
 * any other code works with your own `Messages` catalog.
 */
export type Locale = 'en' | 'ru' | (string & {});

/**
 * Recursive deep-partial. Preserves function leaves untouched (a partial
 * override of a function leaf would be meaningless) and treats arrays as
 * atomic (the consumer either replaces the whole array or leaves the default).
 */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends (...args: never[]) => unknown
    ? T[K]
    : T[K] extends readonly unknown[]
      ? T[K]
      : T[K] extends object
        ? DeepPartial<T[K]>
        : T[K];
};

type Leaf = string | ((...args: never[]) => string) | readonly string[];

/**
 * All valid dotted message keys derived from the `Messages` interface.
 *
 * While `Messages` is empty this resolves to `never` — `t()` accepts no keys
 * until components start populating the interface. Each new namespace
 * automatically widens the `MessageKey` union with no extra plumbing.
 */
export type MessageKey<T = Messages> = T extends Leaf
  ? ''
  : {
      [K in keyof T & string]: T[K] extends Leaf ? K : `${K}.${MessageKey<T[K]>}`;
    }[keyof T & string];
