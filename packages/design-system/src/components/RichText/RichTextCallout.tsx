// RichTextCallout.tsx — read-only callout chrome: tone icon (or the block's
// emoji) plus a visually hidden tone label, so colour is never the only signal.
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

/** INTERNAL. Read-only `<aside>` for a callout block; `children` is its rendered body. */
export function RichTextCallout({
  tone,
  icon,
  children,
}: {
  tone: CalloutTone;
  icon?: string;
  children: ReactNode;
}) {
  const t = useTranslation();
  return (
    // role="note": a callout is advisory content, not an (unnamed) complementary landmark.
    <aside role="note" data-tone={tone}>
      <span data-callout-icon="" aria-hidden="true">
        {icon ?? TONE_ICONS[tone]}
      </span>
      <div data-callout-body="">
        <VisuallyHidden>{t(`richText.calloutTone.${tone}`)}</VisuallyHidden>
        {children}
      </div>
    </aside>
  );
}
