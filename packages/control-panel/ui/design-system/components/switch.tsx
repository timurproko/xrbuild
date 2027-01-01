import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { tip } from './tooltip.tsx';
import { join } from './types.ts';

export interface SwitchSides { off?: string; on?: string; reversed?: boolean }

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'role'> {
  /** Words either side of the track instead of On and Off. */
  sides?: SwitchSides | null;
  /** The track alone, with no state word: for a table cell or a dense strip of controls that already says what it switches. */
  bare?: boolean;
  /** Text after a bare track (a word a script keeps in step with the state). */
  children?: ReactNode;
  /** The input element, for a script that keeps the switch in step with a pending save. */
  ref?: Ref<HTMLInputElement>;
  /** The hover hint of the whole switch. */
  hint?: string;
  /** Keep an open action hint under the pointer while a click changes its wording. */
  keepHintOnClick?: boolean;
  /** Classes of the wrapper, beside the input's own `className`. */
  wrapperClassName?: string;
}

/**
 * A switch. By default it names its state on its right, On or Off; `sides` gives it labels of its own instead and `bare`
 * draws the track alone. The stylesheet shows whichever of the two words matches `:checked`, so the word follows a click
 * and a value set by script alike, with no redraw. Controlled with `checked` and `onChange`, or uncontrolled with `defaultChecked`.
 *
 * Only the track takes the pointer: the hover border, the pointer cursor and a click. The words beside it and the space
 * around them do nothing, so the switch is never inside a `<label>`, which would pass its own hover and clicks, over the
 * whole row, to the input. Its field is a `div` that names it with `aria-label` or `aria-labelledby`.
 */
export function Switch({ sides, bare, hint, keepHintOnClick, wrapperClassName, className, children, ...input }: SwitchProps) {
  const control = <input type="checkbox" role="switch" className={className} {...input} />;
  const tooltip = { ...tip(hint), 'data-tooltip-click-update': keepHintOnClick && hint ? '' : undefined };
  if (bare) return <span className={join('ds-switch', wrapperClassName)} {...tooltip}>{control}{children}</span>;
  if (!sides) {
    return (
      <span className={join('ds-switch ds-switch-on-off', wrapperClassName)} {...tooltip}>
        {control}
        <span className="ds-switch-state" data-state="on" aria-hidden="true">On</span>
        <span className="ds-switch-state" data-state="off" aria-hidden="true">Off</span>
      </span>
    );
  }
  const side = (which: 'on' | 'off', text?: string) => text ? <span className="ds-switch-side" data-side={which} aria-hidden="true">{text}</span> : null;
  const [left, right] = sides.reversed ? [side('on', sides.on), side('off', sides.off)] : [side('off', sides.off), side('on', sides.on)];
  return <span className={join('ds-switch ds-switch-sides', sides.reversed && 'ds-switch-reversed', wrapperClassName)} {...tooltip}>{left}{control}{right}</span>;
}
