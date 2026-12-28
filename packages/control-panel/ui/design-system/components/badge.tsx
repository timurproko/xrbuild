import type { HTMLAttributes, ReactNode } from 'react';
import { join, type Tone } from './types.ts';

// The stylesheet names the amber tone `busy`; callers say `warn`.
const CLASS: Record<Tone, string> = { neutral: 'neutral', none: 'none', ok: 'ok', warn: 'busy', busy: 'busy', err: 'err', rebuild: 'rebuild', live: 'live', run: 'run' };

/** A state badge: a pill whose tone says ok, warning, error or a quiet status. */
export function Badge({ tone = 'neutral', variant, className, children, ...rest }: { tone?: Tone; variant?: 'soft'; children?: ReactNode } & HTMLAttributes<HTMLSpanElement>) {
  return <span className={join('state', CLASS[tone], variant === 'soft' && 'state--soft', className)} {...rest}>{children}</span>;
}
