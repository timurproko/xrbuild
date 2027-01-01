import type { HTMLAttributes } from 'react';
import { join } from './types.ts';

export interface StepDotsProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** How many parts the step has. */
  count: number;
  /** The part in progress, from 0, or -1 before the first; the parts before it are done. */
  current: number;
  /** A part that failed, drawn in the error colour. */
  failed?: number;
  /** Shows only these parts of the row, for a row that does not fit: the current step's own dots. */
  only?: { from: number; count: number };
}

/** A row of dots for the parts of one step: those done, the current one and those to come. It reads as "Part 2 of 4". */
export function StepDots({ count, current, failed, only, className, ...rest }: StepDotsProps) {
  return <div {...rest} className={join('ds-step-dots', className)}>
    <span className="ds-visually-hidden">{current < 0 ? `${count} parts` : `Part ${current + 1} of ${count}`}</span>
    {Array.from({ length: count }, (_, part) => part).filter(part => !only || (part >= only.from && part < only.from + only.count)).map(part =>
      <span key={part} className="ds-step-dot" aria-hidden="true" data-state={part === failed ? 'failed' : part < current ? 'done' : part === current ? 'current' : undefined} />)}
  </div>;
}
