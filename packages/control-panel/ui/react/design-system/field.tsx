import type { ReactNode } from 'react';
import { Help } from './text.tsx';
import { join } from './types.ts';

/** A labelled control. `as="div"` groups controls that each carry their own label, so hovering one never lights another. */
export function Field({ label, hint, error, as: Tag = 'label', children, className }:
  { label: ReactNode; hint?: string; error?: string | null; as?: 'label' | 'div'; children: ReactNode; className?: string }) {
  return <Tag className={join('xrb-field-label', className)}>{label}{children}{hint ? <Help>{hint}</Help> : null}{error ? <Help error>{error}</Help> : null}</Tag>;
}
