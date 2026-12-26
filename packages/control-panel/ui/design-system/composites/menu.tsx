import { useEffect, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import { IconButton, join, type XrbIconName } from '../components/index.ts';
import { menuKeyboard } from '../enhancers/menu-keyboard.js';
import { useFloatingMenu } from './use-floating-menu.ts';

type ItemProps = { tone?: 'danger'; checked?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>;

/** One row of a menu. `tone="danger"` is a destructive choice; `checked` makes it a choice among several (a radio row). */
export function MenuItem({ tone, checked, className, type = 'button', ...rest }: ItemProps) {
  return <button {...rest} type={type} role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} className={join(tone === 'danger' && 'danger-item', className) || undefined} />;
}

/** A menu row that opens an address instead of running a script. */
export function MenuLink({ className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} role="menuitem" className={className} />;
}

export interface MenuProps extends Omit<HTMLAttributes<HTMLDivElement>, 'onKeyDown'> {
  label: string;
  /** Escape closes the menu; arrow keys, Home and End move between its rows. */
  onClose?: () => void;
  ref?: Ref<HTMLDivElement>;
}

/** The menu panel: the container the shared menu rules style, with its keyboard behaviour. */
export function Menu({ label, onClose, className, children, ref, ...rest }: MenuProps) {
  return <div {...rest} ref={ref} className={join('menu ds-menu', className)} role="menu" aria-label={label} onKeyDown={event => menuKeyboard(event.nativeEvent, event.currentTarget, () => onClose?.())}>{children}</div>;
}

/** An icon button that opens a menu below it, aligned to its right edge, and closes it on a choice, Escape or a press outside. */
export function Popover({ icon, label, className, wrapperClassName, menuLabel = label, hiddenAtFirst, watch, children }:
  { icon: XrbIconName; label: string; className?: string; wrapperClassName?: string; menuLabel?: string; hiddenAtFirst?: boolean; watch?: unknown; children: (close: (focus?: boolean) => void) => ReactNode }) {
  const popover = useFloatingMenu<HTMLSpanElement>();
  // The menu follows its button again when what it lists changes (a tab moved in or out).
  useEffect(popover.place, [watch]);
  return (
    <span ref={popover.owner} className={wrapperClassName} hidden={hiddenAtFirst}>
      <IconButton ref={popover.button} icon={icon} className={className} label={label} aria-haspopup="menu" aria-expanded="false" data-no-tooltip="" onClick={popover.toggle} />
      <Menu ref={popover.menu} label={menuLabel} className="ds-popover-menu" hidden onClose={() => popover.close(true)}>{children(popover.close)}</Menu>
    </span>
  );
}
