import type { HTMLAttributes } from 'react';
import { join } from './types.ts';

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  /** `warning` is a plain boxed note; `error` is the red banner, which hides itself while empty. */
  tone?: 'warning' | 'error';
}

/** A boxed line that warns about or reports a problem. */
export function Alert({ tone = 'warning', className, ...rest }: AlertProps) {
  return <div {...rest} className={join(tone === 'error' ? 'xrb-error-banner' : 'warning', className)} />;
}
