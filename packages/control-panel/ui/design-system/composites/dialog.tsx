import { useLayoutEffect, useRef, type FormHTMLAttributes, type HTMLAttributes, type MouseEventHandler, type ReactNode } from 'react';
import { Icon, join, type Attrs } from '../components/index.ts';

export interface DialogCloseProps {
  /** `button` for a dialog that closes by script; `submit` where a `<form method="dialog">` closes it. */
  type?: 'button' | 'submit';
  /** The close icon is drawn by the app's icon script (data-app-icon) instead of as the panel icon inside the button. */
  appIcon?: boolean;
  label?: string;
  /** The corner placement of the stylesheet's close button; off for one that sits in a row of corner actions. */
  corner?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  attributes?: Attrs;
}

/** The corner close button every dialog repeats. */
export function DialogClose({ type = 'button', appIcon, label = 'Close', corner = true, onClick, attributes }: DialogCloseProps) {
  return <button type={type} onClick={onClick} {...(attributes as object)} className={join('ds-dialog-close', corner && 'ds-dialog-close-corner')} aria-label={label} data-app-icon={appIcon ? 'close' : undefined}>{appIcon ? null : <Icon name="close" />}</button>;
}

/** A dialog's header row: the heading content, then the corner close button. */
export function DialogHeader({ className, children, close }: { className?: string; children: ReactNode; close?: DialogCloseProps | null }) {
  return <div className={join('ds-dialog-header', className)}>{children}{close === null ? null : <DialogClose {...close} />}</div>;
}

export interface DialogProps {
  title?: ReactNode;
  titleId?: string;
  titleAttributes?: HTMLAttributes<HTMLHeadingElement>;
  titleTag?: 'h1' | 'h3';
  headerClassName?: string;
  close?: DialogCloseProps | null;
  description?: ReactNode;
  descriptionAttributes?: HTMLAttributes<HTMLParagraphElement>;
  error?: ReactNode;
  /** Optional live status while controls are disabled. The action button itself keeps its ordinary disabled face. */
  busyAnnouncement?: string;
  actions?: ReactNode;
  /** Large tools keep their own layout, but use the same header and close control. */
  customLayout?: boolean;
  /** Keep the header and actions fixed while long content scrolls inside the frame. */
  scrollBody?: boolean | 'stable';
  /** Optional fixed controls (for example tabs) between the title and scrollable content. */
  toolbar?: ReactNode;
  /** Wraps the dialog's content in a form (a `method="dialog"` form closes the dialog on submit). */
  form?: FormHTMLAttributes<HTMLFormElement>;
  children?: ReactNode;
}

/** The shared small dialog frame. The caller owns the native `<dialog class="ds-dialog ds-dialog-small">`. */
export function Dialog({ title, titleId, titleAttributes, titleTag: Title = 'h3', headerClassName, close, description, descriptionAttributes, error, busyAnnouncement, actions, customLayout, scrollBody, toolbar, form, children }: DialogProps) {
  const formRef = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    const element = formRef.current, dialog = element?.closest('dialog');
    if (!element || !dialog || customLayout) return;
    const focusField = () => {
      if (!dialog.open) return;
      const editable = [...element.querySelectorAll<HTMLElement>('input:not([type=hidden]), select, textarea, [contenteditable=true], .dropdown-btn')]
        .find(node => !node.matches(':disabled, [readonly], [aria-disabled=true]') && !node.closest('[hidden], [inert]') && node.getClientRects().length > 0);
      if (editable && dialog.ownerDocument.activeElement !== editable) editable.focus({ preventScroll: true });
    };
    // React's autoFocus may run while the native dialog is still closed. Match the first editable field when it opens.
    const observer = new MutationObserver(focusField);
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    focusField();
    return () => observer.disconnect();
  }, [!!form, customLayout]);
  const content = <>
    <DialogHeader className={headerClassName} close={close}><Title {...titleAttributes} id={titleId ?? titleAttributes?.id}>{title}</Title></DialogHeader>
    {description == null ? null : <DialogDescription {...descriptionAttributes}>{description}</DialogDescription>}
    {toolbar}
    {scrollBody && !customLayout ? <div className="ds-dialog-scroll-body">{children}</div> : children}
    {error ? <DialogError>{error}</DialogError> : null}
    {actions}
    {busyAnnouncement === undefined ? null : <span className="ds-visually-hidden" role="status">{busyAnnouncement}</span>}
  </>;
  const frame = customLayout ? undefined : join('ds-dialog-frame', !!scrollBody && 'ds-dialog-scroll-frame', scrollBody === 'stable' && 'ds-dialog-stable-frame');
  return form ? <form {...form} ref={formRef} className={join(frame, form.className)}>{content}</form> : frame ? <div className={frame}>{content}</div> : content;
}

export function DialogDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p {...props} className={join('ds-dialog-description muted', className)} />;
}

/** The same error text works under a field or as a line in the frame. */
export function DialogError({ as: Tag = 'p', className, ...props }: HTMLAttributes<HTMLElement> & { as?: 'p' | 'span' }) {
  return <Tag role="alert" {...props} className={join('ds-help field-error ds-dialog-error-line', className)} />;
}

/** Buttons keep their order and the primary action goes last. */
export function DialogActions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={join('ds-dialog-actions', className)} />;
}

/** The corner's row of actions when a dialog has more than its close button (a setup checklist's Refresh). */
export function DialogCornerActions({ children }: { children: ReactNode }) {
  return <span className="ds-dialog-corner-actions">{children}</span>;
}
