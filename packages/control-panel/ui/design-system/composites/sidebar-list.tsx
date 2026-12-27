// The sidebar list every page draws: the Apps list, the installed plugins and the Settings filters share this markup.
// Callers own selection, ordering, data and events; these components own the structure and its classes.
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { Badge, join, ScrollArea, type Tone } from '../components/index.ts';
import { EmptyState } from './index.ts';

/**
 * The scrolling list column of a sidebar. `ref` lets a caller keep its scroll position across a redraw. `compact` draws
 * plain one-line rows, for a long list of names.
 */
export function SidebarList({ children, compact, ...rest }: { children?: ReactNode; compact?: boolean } & HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }) {
  return <ScrollArea {...rest} className={join('ds-workspace-sidebar-content ds-sidebar-list nav-list', compact && 'ds-sidebar-list--compact', rest.className)}>{children}</ScrollArea>;
}

export function SidebarSection({ heading, children }: { heading?: string; children?: ReactNode }) {
  return <section className="ds-sidebar-list-section">
    {heading == null ? null : <h2 className="ds-sidebar-list-label"><span className="ds-sidebar-list-label-text">{heading}</span></h2>}
    <div className="ds-sidebar-list-items">{children}</div>
  </section>;
}

/** One row. `details` rows hold their own stripe, icon and text spans (`SidebarRowContent`); plain rows hold text. */
export function SidebarItem({ details = false, className, children, ...rest }: { details?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={join('ds-sidebar-list-item ds-focus-inset', details && 'ds-sidebar-list-item--details', className)}>{children}</button>;
}

/** The add action closing a list. */
export function SidebarAdd({ className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={join('ds-add-action ds-focus-inset', className)}>{children}</button>;
}

export function SidebarEmpty({ children }: { children: ReactNode }) {
  return <EmptyState className="ds-sidebar-list-empty">{children}</EmptyState>;
}

export function SidebarStatusBadge({ children, tone, tooltip, activity }: { children: ReactNode; tone: Tone; tooltip?: string; activity?: string }) {
  return <span className="published"><Badge tone={tone} className="pub-mark" data-activity={activity} data-tooltip={tooltip}>{children}</Badge></span>;
}

/** The shared status dot, normally in a sidebar corner, or inline after a label. Only app run phases may pulse. */
export function SidebarStatusDot({ phase, label, plugin, inline }: { phase: string; label: string; plugin?: boolean; inline?: boolean }) {
  const dot = <span className={join('run-dot', plugin && 'plugin-issue', phase)} role={inline ? 'img' : undefined}
    data-tooltip={plugin ? label : undefined} title={plugin ? undefined : label} aria-label={label} data-react-island={plugin ? undefined : ''} />;
  return inline ? dot : <span className="pill">{dot}</span>;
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
