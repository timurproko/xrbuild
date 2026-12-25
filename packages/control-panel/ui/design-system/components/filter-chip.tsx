import { useRef, type ButtonHTMLAttributes } from 'react';
import { join } from './types.ts';

export interface FilterChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed' | 'children'> {
  /** Shown beside the count; a chip without one draws a coloured indicator and needs `aria-label`. */
  label?: string;
  /** Colours the indicator and count: `warn` or `error`, or a source's own tone word. */
  tone?: string;
  count: number;
  /** Whether the kind of entry the chip stands for is shown. */
  pressed: boolean;
}

function Count({ value }: { value: number }) {
  // The chip keeps room for the most digits it has shown, so a row of chips never shifts as counts grow.
  const digits = useRef(1);
  const text = String(value);
  digits.current = Math.max(digits.current, text.length);
  return <span className="n xrb-filter-count" data-digits={digits.current} style={{ minWidth: `${digits.current}ch` }}>{text}</span>;
}

/** A pressed or released chip with a count that shows or hides one kind of entry in a list. */
export function FilterChip({ label, tone, count, pressed, className, ...button }: FilterChipProps) {
  return (
    <button type="button" {...button} className={join(className, 'xrb-filter-chip')} aria-pressed={pressed} data-tone={tone || undefined}>
      {label ? <span className="xrb-filter-label">{label}</span> : <span className="ico xrb-filter-indicator" aria-hidden="true"></span>}
      <Count value={count} />
    </button>
  );
}
