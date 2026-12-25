import type { HTMLAttributes } from 'react';
import { iconSvg } from '../design-system.js';
import { join, type XrbIconName } from './types.ts';

export interface StatProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  value: string;
  unit: string;
  /** How healthy the number is: `good`, `warn` or `bad`; any other word leaves it untinted. */
  tone?: string;
  icon?: XrbIconName;
}

/** A number with its unit, tinted by its tone. The stylesheet draws it inside a `.stats-dock`. */
export function Stat({ value, unit, tone, icon, className, ...rest }: StatProps) {
  return (
    <span {...rest} className={join('stat', tone, className)}>
      {icon ? <span className="stat-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(icon) }} /> : null}<b>{value}</b><small>{unit}</small>
    </span>
  );
}
