import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Media } from './media.tsx';
import { join } from './types.ts';

export interface MediaCardProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'name'> {
  /** What is drawn edge to edge in the picture: an image, a poster or a drawing. */
  picture?: ReactNode;
  /** The words in the picture when there is nothing to draw, such as a file that cannot be read. */
  empty?: string;
  /** Small icons on one dark backing in the top right corner. */
  marks?: ReactNode;
  /** A short fact in the bottom right corner, such as a length. */
  corner?: ReactNode;
  name: string;
  /** One fact after the name, at the row's end. */
  meta?: string;
  /** The card that is open, or was opened last. */
  current?: boolean;
  /** The picture's shape as a CSS aspect ratio; every card in a grid shares it. */
  ratio?: string;
}

/** A card that opens a recording or other media: its picture edge to edge, corner marks over it, and its name and one fact below. */
export function MediaCard({ picture, empty, marks, corner, name, meta, current, ratio = '16 / 9', className, ...button }: MediaCardProps) {
  return <button type="button" {...button} className={join('ds-media-card', className)} aria-current={current ? 'true' : undefined}>
    <Media className="ds-media-card-picture" style={{ aspectRatio: ratio }} empty={empty}>
      {picture}
      {marks ? <span className="ds-media-card-mark" data-corner="top-right">{marks}</span> : null}
      {corner ? <span className="ds-media-card-mark" data-corner="bottom-right">{corner}</span> : null}
    </Media>
    <span className="ds-media-card-line"><span className="ds-media-card-name">{name}</span>{meta ? <span className="ds-media-card-meta">{meta}</span> : null}</span>
  </button>;
}
