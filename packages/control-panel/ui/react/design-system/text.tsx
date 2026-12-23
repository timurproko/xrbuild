import type { HTMLAttributes, ReactNode } from 'react';
import { sentenceText } from '../../design-system.js';
import { join } from './types.ts';

export type TextVariant = 'body' | 'label' | 'help' | 'mono';
export type TextTone = 'default' | 'muted' | 'error';

const VARIANT: Record<TextVariant, string | false> = { body: false, label: 'label', help: 'xrb-help', mono: 'mono' };

/** Text in one of the design system's roles; the stylesheet owns its size, weight and colour. */
export function Text({ variant = 'body', tone = 'default', as: Tag = 'span', className, children, ...rest }:
  { variant?: TextVariant; tone?: TextTone; as?: 'span' | 'p' | 'div'; children?: ReactNode } & HTMLAttributes<HTMLElement>) {
  return <Tag {...rest} className={join(VARIANT[variant], tone === 'muted' && 'muted', tone === 'error' && 'field-error', className)}>{children}</Tag>;
}

/** Help or error text under a control, worded as a sentence as enhanceHelpText words it elsewhere. */
export function Help({ children, error, as: Tag = 'span', className, ...rest }: { children?: string | null; error?: boolean; as?: 'span' | 'p'; className?: string } & HTMLAttributes<HTMLElement>) {
  return <Tag {...rest} className={join('xrb-help', error && 'field-error', className)}>{sentenceText(children ?? '')}</Tag>;
}
