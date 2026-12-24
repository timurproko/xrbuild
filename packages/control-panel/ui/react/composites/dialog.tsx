import type { FormHTMLAttributes, ReactNode } from 'react';
import { Icon, join, type Attrs } from '../design-system/index.ts';

export interface DialogCloseProps {
  /** `button` for a dialog that closes by script; `submit` where a `<form method="dialog">` closes it. */
  type?: 'button' | 'submit';
  /** The close icon is drawn by the app's icon script (data-app-icon) instead of as the panel icon inside the button. */
  appIcon?: boolean;
  label?: string;
  /** The corner placement of the stylesheet's close button; off for one that sits in a row of corner actions. */
  corner?: boolean;
  attributes?: Attrs;
}

/** The corner close button every dialog repeats. */
export function DialogClose({ type = 'button', appIcon, label = 'Close', corner = true, attributes }: DialogCloseProps) {
  return <button type={type} {...(attributes as object)} className={join('xrb-dialog-close', corner && 'xrb-dialog-close-corner')} aria-label={label} data-app-icon={appIcon ? 'close' : undefined}>{appIcon ? null : <Icon name="close" />}</button>;
}

/** A dialog's header row: the heading content, then the corner close button. */
export function DialogHeader({ className, children, close }: { className?: string; children: ReactNode; close?: DialogCloseProps | null }) {
  return <div className={join('xrb-dialog-header', className)}>{children}{close === null ? null : <DialogClose {...close} />}</div>;
}

export interface DialogProps {
  title?: ReactNode;
  titleId?: string;
  titleTag?: 'h1' | 'h3';
  headerClassName?: string;
  close?: DialogCloseProps | null;
  /** Wraps the dialog's content in a form (a `method="dialog"` form closes the dialog on submit). */
  form?: FormHTMLAttributes<HTMLFormElement>;
  children?: ReactNode;
}

/** A dialog's content: the titled header with its corner close button, then the body. The `<dialog>` element belongs to the page. */
export function Dialog({ title, titleId, titleTag: Title = 'h3', headerClassName, close, form, children }: DialogProps) {
  const content = <><DialogHeader className={headerClassName} close={close}><Title id={titleId}>{title}</Title></DialogHeader>{children}</>;
  return form ? <form {...form}>{content}</form> : content;
}

/** The corner's row of actions when a dialog has more than its close button (a setup checklist's Refresh). */
export function DialogCornerActions({ children }: { children: ReactNode }) {
  return <span className="xrb-dialog-corner-actions">{children}</span>;
}
