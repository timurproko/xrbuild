import type { ButtonHTMLAttributes, HTMLAttributes, Ref } from 'react';
import { join } from './types.ts';

export interface SegmentedProps extends HTMLAttributes<HTMLDivElement> {
  /** Names the group for assistive technology. */
  label: string;
  /** Stretches the buttons across the whole width, each the same size. */
  fill?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** A row of joined buttons where one is chosen; put `SegmentedButton`s inside. */
export function Segmented({ label, fill, className, ...group }: SegmentedProps) {
  return <div {...group} className={join('xrb-segmented', fill && 'xrb-segmented-fill', className)} role="group" aria-label={label} />;
}

export interface SegmentedButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  /** The chosen option, drawn by the stylesheet from aria-pressed. */
  selected?: boolean;
}

export function SegmentedButton({ selected, ...button }: SegmentedButtonProps) {
  return <button type="button" {...button} aria-pressed={selected} />;
}
