// The sidebar list every page draws: the Apps list, the installed plugins and the Settings filters share this markup.
// Callers own selection, ordering, data and events; these components own the structure and its classes.
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { join, ScrollArea } from '../components/index.ts';
import { EmptyState } from './index.ts';

/**
 * The scrolling list column of a sidebar. `ref` lets a caller keep its scroll position across a redraw. `compact` draws
 * plain one-line rows, for a long list of names.
 */
export function SidebarList({ children, compact, ...rest }: { children?: ReactNode; compact?: boolean } & HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }) {
  return <ScrollArea {...rest} className={join('xrb-workspace-sidebar-content xrb-sidebar-list nav-list', compact && 'xrb-sidebar-list--compact', rest.className)}>{children}</ScrollArea>;
}

export function SidebarSection({ heading, children }: { heading?: string; children?: ReactNode }) {
  return <section className="xrb-sidebar-list-section">
    {heading == null ? null : <h2 className="xrb-sidebar-list-label"><span className="xrb-sidebar-list-label-text">{heading}</span></h2>}
    <div className="xrb-sidebar-list-items">{children}</div>
  </section>;
}

/** One row. `details` rows hold their own stripe, icon and text spans (`SidebarRowContent`); plain rows hold text. */
export function SidebarItem({ details = false, className, children, ...rest }: { details?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={join('xrb-sidebar-list-item xrb-focus-inset', details && 'xrb-sidebar-list-item--details', className)}>{children}</button>;
}

/** The add action closing a list. */
export function SidebarAdd({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={join('xrb-add-action xrb-focus-inset', className)}>{children}</button>;
}

export function SidebarEmpty({ children }: { children: ReactNode }) {
  return <EmptyState className="xrb-sidebar-list-empty">{children}</EmptyState>;
}

/** A plugin's or filter's icon, name and meta line, as the Plugins and Settings rows show them. */
export function SidebarRowContent({ icon, name, meta, pill }: { icon: ReactNode; name: string; meta: string; pill?: ReactNode }) {
  return <>
    <span className="stripe" />
    {icon}
    <span className="text"><span className="name">{name}</span><span className="meta">{meta}</span></span>
    {pill}
  </>;
}
