// icons.tsx — minimal inline SVG icons for the toolbar (the library ships no
// icon dependency). Sized 1em / currentColor so they inherit the Button.
import type { SVGProps } from 'react';

const base: SVGProps<SVGSVGElement> = {
  width: '1em',
  height: '1em',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
};

export function BoldIcon() {
  return (
    <svg {...base}>
      <path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z" />
    </svg>
  );
}
export function ItalicIcon() {
  return (
    <svg {...base}>
      <line x1="19" y1="4" x2="10" y2="4" />
      <line x1="14" y1="20" x2="5" y2="20" />
      <line x1="15" y1="4" x2="9" y2="20" />
    </svg>
  );
}
export function UnderlineIcon() {
  return (
    <svg {...base}>
      <path d="M6 3v7a6 6 0 0 0 12 0V3" />
      <line x1="4" y1="21" x2="20" y2="21" />
    </svg>
  );
}
export function StrikeIcon() {
  return (
    <svg {...base}>
      <line x1="4" y1="12" x2="20" y2="12" />
      <path d="M7.5 7a4 4 0 0 1 6.5-1.5M16.5 17a4 4 0 0 1-6.5 1.5" />
    </svg>
  );
}
export function CodeIcon() {
  return (
    <svg {...base}>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  );
}
export function BulletListIcon() {
  return (
    <svg {...base}>
      <line x1="9" y1="6" x2="20" y2="6" />
      <line x1="9" y1="12" x2="20" y2="12" />
      <line x1="9" y1="18" x2="20" y2="18" />
      <circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
export function OrderedListIcon() {
  return (
    <svg {...base}>
      <line x1="10" y1="6" x2="20" y2="6" />
      <line x1="10" y1="12" x2="20" y2="12" />
      <line x1="10" y1="18" x2="20" y2="18" />
      <path d="M4 6h1v3M4 9h2" strokeWidth="1.5" />
      <path d="M4 15h2v1l-2 2h2" strokeWidth="1.5" />
    </svg>
  );
}
export function ChecklistIcon() {
  return (
    <svg {...base}>
      <rect x="3" y="4" width="5" height="5" rx="1" />
      <path d="M3.5 17l1.5 1.5 3-3" />
      <line x1="11" y1="6.5" x2="21" y2="6.5" />
      <line x1="11" y1="17" x2="21" y2="17" />
    </svg>
  );
}
export function LinkIcon() {
  return (
    <svg {...base}>
      <path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07l-1.41 1.41" />
      <path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07l1.41-1.41" />
    </svg>
  );
}
export function UndoIcon() {
  return (
    <svg {...base}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-2" />
    </svg>
  );
}
export function RedoIcon() {
  return (
    <svg {...base}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9a5 5 0 0 0 0 10h2" />
    </svg>
  );
}
export function PlusIcon() {
  return (
    <svg {...base}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}
export function GripIcon() {
  return (
    <svg {...base}>
      <circle cx="9" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="18" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="6" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="18" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
export function SmileIcon() {
  return (
    <svg {...base}>
      <circle cx="12" cy="12" r="10" />
      <path d="M8 14s1.5 2 4 2 4-2 4-2" />
      <line x1="9" y1="9" x2="9.01" y2="9" />
      <line x1="15" y1="9" x2="15.01" y2="9" />
    </svg>
  );
}
// An "A" glyph above a solid color bar — the conventional text-color affordance.
export function TextColorIcon() {
  return (
    <svg {...base}>
      <path d="M5 17 12 5l7 12" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <rect x="4" y="20" width="16" height="2.5" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
// A marker/highlighter nib stroking a baseline — the conventional highlight
// affordance (pairs with the solid color bar at the bottom).
export function HighlightIcon() {
  return (
    <svg {...base}>
      <path d="M14 4 9 9l-3 6 3 3 6-3 5-5z" />
      <path d="m9 9 6 6" />
      <rect x="4" y="20" width="16" height="2.5" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function QuoteIcon() {
  return (
    <svg {...base}>
      <line x1="5" y1="5" x2="5" y2="19" />
      <line x1="10" y1="8" x2="20" y2="8" />
      <line x1="10" y1="16" x2="17" y2="16" />
    </svg>
  );
}
export function DividerIcon() {
  return (
    <svg {...base}>
      <line x1="3" y1="12" x2="21" y2="12" />
    </svg>
  );
}
export function ImageIcon() {
  return (
    <svg {...base}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="1.5" />
      <path d="m21 16-5-5-9 9" />
    </svg>
  );
}

// Lives in RichText because RichTextAttachment — which renders in the read-only
// viewer too — needs it, and RichText must not import from RichTextEditor
// (#509). Re-exported here so the toolbar's import site is unchanged.
export function CalloutIcon() {
  return (
    <svg {...base}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="8" y1="9" x2="8" y2="15" />
      <line x1="12" y1="10" x2="17" y2="10" />
      <line x1="12" y1="14" x2="17" y2="14" />
    </svg>
  );
}
export function ToggleIcon() {
  return (
    <svg {...base}>
      <polyline points="4 6 8 9 4 12" />
      <line x1="11" y1="9" x2="20" y2="9" />
      <line x1="11" y1="15" x2="20" y2="15" />
    </svg>
  );
}
export function TableIcon() {
  return (
    <svg {...base}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <line x1="3" y1="15" x2="21" y2="15" />
      <line x1="12" y1="4" x2="12" y2="20" />
    </svg>
  );
}
export { AttachFileIcon } from '../RichText/attachmentIcon';
