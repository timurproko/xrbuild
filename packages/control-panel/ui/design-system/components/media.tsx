import type { HTMLAttributes } from 'react';
import { join } from './types.ts';

export interface MediaProps extends HTMLAttributes<HTMLDivElement> {
  /** The words over the stage while no feed is connected; omit them while a feed is drawn into it. */
  empty?: string;
}

/** The 4:3 frame a camera feed, depth view or image is drawn into, with the words shown when there is none. */
export function Media({ empty, className, children, ...stage }: MediaProps) {
  return <div {...stage} className={join('xrb-media-stage', className)}>{children}{empty ? <div className="xrb-media-empty">{empty}</div> : null}</div>;
}
