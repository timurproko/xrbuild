import type { ButtonHTMLAttributes, HTMLAttributes, Ref } from 'react';
import { IconButton } from './icon.tsx';
import { join } from './types.ts';

export interface CodeBlockProps extends HTMLAttributes<HTMLPreElement> {
  /** `code` is the inset block for fixed text; `log` is the scrolling block a job's output goes in. */
  variant?: 'code' | 'log';
  /** Adds the copy action in the corner: `label` names it and the rest goes to the button. */
  copy?: { label: string; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'>;
  /** Fixes the block to a short height that scrolls; it applies to the block beside a `copy` action. */
  area?: boolean;
  ref?: Ref<HTMLPreElement>;
}

/** Monospace text in an inset block, with an optional button that copies it. */
export function CodeBlock({ variant = 'code', copy, area, className, ...pre }: CodeBlockProps) {
  const block = <pre {...pre} className={join(variant === 'code' ? 'ds-code-block' : 'log', className)} />;
  if (!copy) return block;
  const { label, className: copyClass, ...button } = copy;
  return (
    <div className={join('ds-copy-block', area && 'ds-copy-block-area')}>
      <IconButton {...button} icon="copy" className={join('ds-copy-action', copyClass)} label={label} />
      {block}
    </div>
  );
}
