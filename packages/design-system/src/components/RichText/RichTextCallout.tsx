// RichTextCallout.tsx — callout chrome: tone icon (or the block's emoji) plus the
// tone as text, so colour is never the only signal.
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, Lightbulb, XCircle } from 'lucide-react';
import type { CalloutTone } from './engine/model';
import { VisuallyHidden } from '../VisuallyHidden';
import { useTranslation } from '../../i18n';

// Alert's DEFAULT_ICONS per tone; neutral has no Alert counterpart.
const TONE_ICONS: Record<CalloutTone, ReactNode> = {
  info: <Info size={16} aria-hidden="true" />,
  success: <CheckCircle2 size={16} aria-hidden="true" />,
  warning: <AlertTriangle size={16} aria-hidden="true" />,
  danger: <XCircle size={16} aria-hidden="true" />,
  neutral: <Lightbulb size={16} aria-hidden="true" />,
};

/**
 * INTERNAL. `<aside>` for a callout block; `children` is its rendered body.
 * `containerId` = the editable variant: the icon is a non-editable island (no
 * caret position) and the tone names the note (`aria-label`) instead of a hidden
 * text label, which would be editable text. Chrome is marked `data-rich-text-chrome`
 * / `aria-hidden` so `fromHtml` skips it when the markup is copied.
 */
export function RichTextCallout({
  tone,
  icon,
  containerId,
  children,
}: {
  tone: CalloutTone;
  icon?: string;
  containerId?: string;
  children: ReactNode;
}) {
  const t = useTranslation();
  const label = t(`richText.calloutTone.${tone}`);
  const editable = containerId !== undefined;
  return (
    // role="note": a callout is advisory content, not an (unnamed) complementary landmark.
    <aside
      role="note"
      aria-label={editable ? label : undefined}
      data-container-id={containerId}
      data-tone={tone}
      data-icon={icon}
    >
      <span
        data-callout-icon=""
        aria-hidden="true"
        contentEditable={editable ? false : undefined}
        suppressContentEditableWarning
      >
        {icon ?? TONE_ICONS[tone]}
      </span>
      <div data-callout-body="">
        {!editable && <VisuallyHidden data-rich-text-chrome="">{label}</VisuallyHidden>}
        {children}
      </div>
    </aside>
  );
}
