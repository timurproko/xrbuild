import type { HTMLAttributes } from 'react';
import { join } from '../components/index.ts';

/** The quiet note a list, log or card shows when it has nothing to list. `error` tones it as a problem. */
export function EmptyState({ as: Tag = 'div', error, variant, className, ...rest }: { as?: 'div' | 'p'; error?: boolean; variant?: 'plain' } & HTMLAttributes<HTMLElement>) {
  return <Tag className={join('empty-note', variant === 'plain' && 'ds-empty-plain', error && 'errors', className)} {...rest} />;
}
