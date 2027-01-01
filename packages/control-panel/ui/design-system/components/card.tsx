import type { HTMLAttributes, ReactNode } from 'react';
import { Count } from './badge.tsx';
import { join } from './types.ts';

export interface CollapseButtonProps {
  name: string;
  controls: string;
  collapsed: boolean;
  onToggle?(): void;
  label: string;
  id?: string;
  className?: string;
  /** The words of the accessible name and the hint, in the order fold and unfold: "Hide" and "Show" where a box says so. */
  verbs?: [fold: string, unfold: string];
  /** Attributes a script reads the chevron by (`data-layer-collapse`). */
  attributes?: Record<string, string | undefined>;
}

/** The chevron that folds a card or a list section; only it toggles, and the owner keeps the choice. */
export function CollapseButton({ name, controls, collapsed, onToggle, label, id, className, verbs = ['Collapse', 'Expand'], attributes }: CollapseButtonProps) {
  const verb = verbs[collapsed ? 1 : 0];
  return (
    <button type="button" id={id} className={join('ds-icon-button card-collapse', className)} data-collapse={name} aria-controls={controls} aria-expanded={!collapsed}
      aria-label={`${verb} ${label}`} data-tooltip={verb} {...attributes}
      onClick={onToggle}><span className="card-chevron" aria-hidden="true" /></button>
  );
}

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  as?: 'section' | 'div' | 'form';
  /** The card folds: the stylesheet reads `data-collapsible`, and `data-collapsed` while it is folded. */
  collapsible?: boolean;
  collapsed?: boolean;
  /** `tabs`: folded, the card shows one section and its tabs sit on the heading row. */
  collapseMode?: 'tabs';
  children?: ReactNode;
}

/** The bordered surface the panel's settings and workflow views sit on. */
export function Card({ as: Tag = 'section', className, collapsible, collapsed, collapseMode, children, ...rest }: CardProps) {
  return (
    <Tag {...rest} className={join('card', className)} data-collapsible={collapsible ? '' : undefined} data-collapse-mode={collapsible ? collapseMode : undefined}
      data-collapsed={collapsible && collapsed ? '' : undefined}>{children}</Tag>
  );
}

/** A card's heading row: the title, then what the owner puts on it (tabs, actions, the chevron). */
export function CardHeading({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={join('ds-card-heading', className)} data-collapse-heading="">{children}</div>;
}

export interface CollapsibleProps {
  /** Names the chevron (`data-collapse`). */
  name: string;
  /** What the chevron's accessible name folds: "Collapse builds". */
  label: string;
  headingId: string;
  /** The id of the body the chevron controls. */
  bodyId: string;
  className?: string;
  hidden?: boolean;
  collapsed: boolean;
  onToggle(): void;
  heading: ReactNode;
  /** How many rows the body holds, drawn after the heading; `countId` names it for a script that updates it. */
  count?: ReactNode;
  countId?: string;
  /** The body, drawn by the owner: a folded section hides it. */
  children: ReactNode;
}

/** A section with a heading and a chevron that folds the body under it. The owner keeps whether it is folded. */
export function Collapsible({ name, label, headingId, bodyId, className, hidden, collapsed, onToggle, heading, count, countId, children }: CollapsibleProps) {
  return (
    <section className={className} aria-labelledby={headingId} data-collapsible="" data-collapsed={collapsed ? '' : undefined} hidden={hidden}>
      <div className="collapse-heading" data-collapse-heading="">
        <h2 id={headingId}>{heading}{count === undefined ? null : <>{' '}<Count id={countId}>{count}</Count></>}</h2>
        <CollapseButton name={name} controls={bodyId} collapsed={collapsed} onToggle={onToggle} label={label} />
      </div>
      {children}
    </section>
  );
}
