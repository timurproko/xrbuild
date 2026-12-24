import type { HTMLAttributes } from 'react';
import { join } from '../design-system/index.ts';

/** The quiet note a list, log or card shows when it has nothing to list. `error` tones it as a problem. */
export function EmptyState({ as: Tag = 'div', error, className, ...rest }: { as?: 'div' | 'p'; error?: boolean } & HTMLAttributes<HTMLElement>) {
  return <Tag className={join('empty-note', error && 'errors', className)} {...rest} />;
}
