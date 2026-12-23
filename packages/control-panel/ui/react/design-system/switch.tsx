import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { tip } from './tooltip.tsx';
import { join } from './types.ts';

export interface SwitchSides { off?: string; on?: string; reversed?: boolean }

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'role'> {
  /** Words either side of the track instead of On and Off. */
  sides?: SwitchSides | null;
  /** The track alone, with no state word: for a row whose own label already says what it switches. */
  bare?: boolean;
  /** Text after a bare track (a word a script keeps in step with the state). */
  children?: ReactNode;
  /** The input element, for a script that keeps the switch in step with a pending save. */
  ref?: Ref<HTMLInputElement>;
  /** The hover hint of the whole switch. */
  hint?: string;
  /** Classes of the wrapper, beside the input's own `className`. */
  wrapperClassName?: string;
}

/**
 * A switch. By default it names its state on its right, On or Off; `sides` gives it labels of its own instead and `bare`
 * draws the track alone. The stylesheet shows whichever of the two words matches `:checked`, so the word follows a click
 * and a value set by script alike, with no redraw. Controlled with `checked` and `onChange`, or uncontrolled with `defaultChecked`.
 */
export function Switch({ sides, bare, hint, wrapperClassName, className, children, ...input }: SwitchProps) {
  const control = <input type="checkbox" role="switch" className={className} {...input} />;
  if (bare) return <label className={join('xrb-switch', wrapperClassName)} {...tip(hint)}>{control}{children}</label>;
  if (!sides) {
    return (
      <span className={join('xrb-switch xrb-switch-on-off', wrapperClassName)} {...tip(hint)}>
        {control}
        <span className="xrb-switch-state" data-state="on" aria-hidden="true">On</span>
        <span className="xrb-switch-state" data-state="off" aria-hidden="true">Off</span>
      </span>
    );
  }
  const side = (which: 'on' | 'off', text?: string) => text ? <span className="xrb-switch-side" data-side={which} aria-hidden="true">{text}</span> : null;
  const [left, right] = sides.reversed ? [side('on', sides.on), side('off', sides.off)] : [side('off', sides.off), side('on', sides.on)];
  return <span className={join('xrb-switch xrb-switch-sides', sides.reversed && 'xrb-switch-reversed', wrapperClassName)} {...tip(hint)}>{left}{control}{right}</span>;
}
