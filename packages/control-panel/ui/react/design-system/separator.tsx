import { join } from './types.ts';

/** A thin rule between groups. Decorative unless it divides a toolbar, then it is announced as a separator. */
export function Separator({ orientation = 'horizontal', decorative = true, className }: { orientation?: 'horizontal' | 'vertical'; decorative?: boolean; className?: string }) {
  return <span className={join('xrb-separator', className)} data-orientation={orientation} {...(decorative ? { role: 'none' } : { role: 'separator', 'aria-orientation': orientation })} />;
}
