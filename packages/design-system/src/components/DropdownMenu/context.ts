import { createContext, useContext, type RefObject } from 'react';

export interface RegisteredItem {
  id: string;
  ref: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  label: string;
  /** If this item is a SubTrigger, called when ArrowRight is pressed while it's the active item. Set by SubTrigger in later tasks. */
  openSubmenu?: () => void;
}

export interface DropdownMenuContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  triggerRef: React.MutableRefObject<HTMLElement | null>;
  /** This level's panel, set by its Content. */
  contentRef: React.MutableRefObject<HTMLDivElement | null>;
  contentId: string;
  openIntent: 'first' | 'last' | null;
  setOpenIntent: (intent: 'first' | 'last' | null) => void;
  registerItem: (item: RegisteredItem) => () => void;
  itemsRef: React.MutableRefObject<RegisteredItem[]>;
  activeIndex: number;
  setActiveIndex: (i: number) => void;
  /** Walks up the recursive context chain and closes every menu (root + all subs). Submenus override to chain. */
  closeAll: () => void;
  /** 0 = root menu, 1 = first-level submenu, etc. */
  depth: number;
  /** True when the menu tree is opened inside a Modal/Drawer overlay. Computed at the root from the root trigger, inherited by submenus. */
  inOverlay: boolean;
  /** The menu tree's floating-surface id (registered once at the root). Content panels gate their Escape on `overlayStack.isTopFloating(floatingId)` so the whole menu defers to a DEEPER surface — e.g. a ConfirmationPopover opened from an item (#280). Inherited by submenus. */
  floatingId: string;
  /** This level's own floating-surface id: the root's `floatingId`, or the submenu's. */
  levelId: string;
  /** Root's `anchorPoint`: position the root panel at this viewport point instead of the trigger. */
  anchorPoint?: { x: number; y: number } | null;
  /** Moves focus back where it belongs on close: the trigger (a sub: its SubTrigger), or the root's internal `returnFocusRef`. */
  returnFocus: () => void;
}

/**
 * Library-internal options for a root menu (not public API): a host that owns its own keyboard (TreeView's
 * Shift+F10) can ask for a keyboard open (`openIntent`) and return focus to another element on close.
 */
export interface DropdownMenuInternalOptions {
  /** Overrides the open intent of the next open: `'first'` focuses the first item, as a Trigger keyboard open does. */
  openIntent?: 'first' | 'last' | null;
  /** Element to focus on close instead of the Trigger. */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export const DropdownMenuInternalContext = createContext<DropdownMenuInternalOptions | null>(null);

export const DropdownMenuContext = createContext<DropdownMenuContextValue | null>(null);

export function useDropdownMenuContext(component: string): DropdownMenuContextValue {
  const ctx = useContext(DropdownMenuContext);
  if (!ctx) {
    throw new Error(`<DropdownMenu.${component}> must be used inside <DropdownMenu>`);
  }
  return ctx;
}

export interface GroupContextValue {
  labelId: string;
}

export const GroupContext = createContext<GroupContextValue | null>(null);

export interface RadioGroupContextValue {
  value: string;
  onValueChange: (value: string) => void;
}

export const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

export function useRadioGroupContext(component: string): RadioGroupContextValue {
  const ctx = useContext(RadioGroupContext);
  if (!ctx) {
    throw new Error(`<DropdownMenu.${component}> must be used inside <DropdownMenu.RadioGroup>`);
  }
  return ctx;
}

/** Provided by `<Sub>` so `<SubTrigger>` can read the PARENT context (where it registers as a menuitem) while still being inside the SUB's DropdownMenuContext provider. */
export const SubParentContext = createContext<DropdownMenuContextValue | null>(null);
