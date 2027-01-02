import type { ReactNode } from 'react';
import { Help } from './text.tsx';
import { join } from './types.ts';

/**
 * A labelled control. `as="div"` groups controls that each carry their own label, so hovering one never lights another,
 * and frames a `Switch`, which answers only on its track. Compact controls can sit in a standard-height row without
 * making the whole row interactive.
 */
export function Field({ label, hint, hintAsWritten, error, as: Tag = 'label', children, className, id, hidden }:
  { label: ReactNode; hint?: string; hintAsWritten?: boolean; error?: string | null; as?: 'label' | 'div'; children: ReactNode; className?: string; id?: string; hidden?: boolean }) {
  return <Tag id={id} hidden={hidden} className={join('ds-field-label', className)}>{label}{children}{hint ? <Help asWritten={hintAsWritten}>{hint}</Help> : null}{error ? <Help error>{error}</Help> : null}</Tag>;
}
