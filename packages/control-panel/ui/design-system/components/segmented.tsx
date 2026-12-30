import type { ButtonHTMLAttributes, HTMLAttributes, Ref } from 'react';
import { join } from './types.ts';

export interface SegmentedProps extends HTMLAttributes<HTMLDivElement> {
  /** Names the group for assistive technology. */
  label: string;
  /** Stretches the buttons across the whole width, each the same size. */
  fill?: boolean;
  /** Something else fixes the choice (the selected Debug test runs on one platform): the buttons are disabled and the
   * chosen one still reads as chosen at full strength. */
  locked?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** A row of joined buttons where one is chosen; put `SegmentedButton`s inside. */
export function Segmented({ label, fill, locked, className, ...group }: SegmentedProps) {
  return <div {...group} className={join('ds-segmented', fill && 'ds-segmented-fill', locked && 'ds-segmented-locked', className)} role="group" aria-label={label} />;
}

export interface SegmentedButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  /** The chosen option, drawn by the stylesheet from aria-pressed. */
  selected?: boolean;
}

export function SegmentedButton({ selected, ...button }: SegmentedButtonProps) {
  return <button type="button" {...button} aria-pressed={selected} />;
}
