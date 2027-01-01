import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { join, type Tone } from './types.ts';

// The stylesheet names the amber tone `busy`; callers say `warn`.
const CLASS: Record<Tone, string> = { neutral: 'neutral', none: 'none', ok: 'ok', warn: 'busy', busy: 'busy', err: 'err', rebuild: 'rebuild', live: 'live', run: 'run' };

/** A state badge: a pill whose tone says ok, warning, error or a quiet status. */
export function Badge({ tone = 'neutral', variant, className, children, action, ...rest }: {
  tone?: Tone; variant?: 'soft'; children?: ReactNode; action?: { run(): void; busy?: boolean }
} & HTMLAttributes<HTMLSpanElement>) {
  const classes = join('state', CLASS[tone], variant === 'soft' && 'state--soft', className);
  if (action) return <button type="button" className={classes} {...rest as ButtonHTMLAttributes<HTMLButtonElement>}
    aria-disabled={action.busy || undefined} aria-busy={action.busy || undefined}
    onClick={() => { if (!action.busy) action.run(); }}>{children}</button>;
  return <span className={classes} {...rest}>{children}</span>;
}

/** A count after a heading or tab label, such as Archive's: the small round pill the tab strip, folding sections, tables
 * and the Update list's headings share. */
export function Count({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={join('ds-tab-count', className)} {...rest} />;
}
