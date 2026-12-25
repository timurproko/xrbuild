import type { DetailsHTMLAttributes, ReactNode } from 'react';
import { join } from './types.ts';

export interface DisclosureProps extends DetailsHTMLAttributes<HTMLDetailsElement> {
  summary: ReactNode;
}

/** A summary line that opens extra details under it. */
export function Disclosure({ summary, className, children, ...details }: DisclosureProps) {
  return <details {...details} className={join('xrb-disclosure', className)}><summary>{summary}</summary>{children}</details>;
}
