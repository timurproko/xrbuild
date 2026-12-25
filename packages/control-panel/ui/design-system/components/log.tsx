import type { HTMLAttributes, ReactNode } from 'react';
import { join } from './types.ts';

/** The list of console entries; give it `role="log"` where it is live. */
export function Log({ className, ...list }: HTMLAttributes<HTMLDivElement>) {
  return <div {...list} className={join('console', className)} />;
}

export interface LogEntryProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** `warn` or `err` tint the line; anything else is plain information. */
  level?: string;
  /** The badge naming where the line came from; empty draws none. */
  badge?: ReactNode;
  text: ReactNode;
  /** How many times the same line repeated; shown from 2. */
  count?: number;
  time: string;
}

/** One console line: its source, message and time. */
export function LogEntry({ level = '', badge, text, count = 1, time, className, ...rest }: LogEntryProps) {
  return (
    <div {...rest} className={join('entry', level, className)}>
      <span className="src">{badge ? <span className="badge">{badge}</span> : null}</span>
      <span className="msg">{text}{count > 1 ? <>{' '}<span className="count">×{count}</span></> : null}</span>
      <span className="time">{time}</span>
    </div>
  );
}
