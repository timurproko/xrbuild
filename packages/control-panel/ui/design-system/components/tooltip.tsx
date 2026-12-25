import type { ReactNode } from 'react';

/** A hover hint. The tooltip script moves `title` to this attribute on plain markup; a primitive writes it directly. */
export const tip = (text?: string | null): Record<string, string> => (text ? { 'data-xrb-tooltip-title': text } : {});

/** Wraps `children` so hovering or focusing them shows `text`; the tooltip script reads the attribute. */
export function Tooltip({ text, children, className }: { text?: string | null; children: ReactNode; className?: string }) {
  return <span className={className} {...tip(text)}>{children}</span>;
}
