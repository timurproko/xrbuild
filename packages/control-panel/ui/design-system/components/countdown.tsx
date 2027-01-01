import { useEffect, useState, type HTMLAttributes } from 'react';
import { join } from './types.ts';

/**
 * The whole seconds left until a deadline, counted each second. `until` is a time on another clock (a server's), and
 * `offset` is that clock minus this page's, so a page opened late or drawn slowly still shows the true time left.
 * Undefined while there is no deadline; 0 once it has passed.
 */
export function useCountdown(until: number | undefined, offset = 0): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === undefined) return;
    let timer = 0;
    const tick = () => {
      const at = Date.now(), left = until - (at + offset);
      setNow(at);
      // Wake when the shown second changes, not on a fixed beat that drifts against it.
      if (left > 0) timer = window.setTimeout(tick, left % 1000 || 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [until, offset]);
  return until === undefined ? undefined : Math.max(0, Math.ceil((until - (now + offset)) / 1000));
}

export interface CountdownProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Whole seconds left, above zero. */
  seconds: number;
  /** The wait can end sooner than this: the label says "at most" instead of "left". */
  upTo?: boolean;
  /** The test window's size: 28 px, with no label, since a wait that can end sooner simply ends. */
  large?: boolean;
}

/** The time left of a timed wait as m:ss with its label. A timer is never spoken each second. */
export function Countdown({ seconds, upTo, large, className, ...rest }: CountdownProps) {
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return <span role="timer" {...rest} className={join('ds-countdown', large && 'ds-countdown-large', className)}>
    <span className="ds-countdown-time">{time}</span>{!large && <span className="ds-countdown-label">{upTo ? 'at most' : 'left'}</span>}
  </span>;
}
