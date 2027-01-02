import type { HTMLAttributes, LiHTMLAttributes, ReactNode } from 'react';
import { Badge, Button, Card, CardHeading, CollapseButton, Flex, join, tip, type Tone } from '../components/index.ts';
import { PREREQUISITE_STATUS } from '../status-words.ts';

/** A row's state pill: its word, its tone and, where the word alone does not say why, a tooltip that does. */
export interface PrerequisitePill { text: string; tone: Tone; tooltip?: string }

/** The pill of one of the standard states (Ready, Not ready, Failed, Refreshing), with an optional tooltip. */
export const prerequisitePill = (state: keyof typeof PREREQUISITE_STATUS, tooltip?: string): PrerequisitePill =>
  ({ text: PREREQUISITE_STATUS[state].word, tone: PREREQUISITE_STATUS[state].tone, ...tooltip ? { tooltip } : {} });

/** The pill of a row whose job runs, named by that job (Installing, Downloading 42%), in the running tone. */
export const workingPill = (text: string): PrerequisitePill => ({ text, tone: PREREQUISITE_STATUS.working.tone });

/** A row's state as drawn at the right edge of every row. */
export function PrerequisiteStatus({ pill, ...rest }: { pill: PrerequisitePill } & HTMLAttributes<HTMLSpanElement>) {
  return <Badge tone={pill.tone} {...tip(pill.tooltip)} {...rest}>{pill.text}</Badge>;
}

/** A row's button: as high as the pills, the setup button MANO's Install uses. */
export const PrerequisiteButton = ({ children, className, ...rest }: Parameters<typeof Button>[0]) =>
  <Button className={join('ds-setup-install', className)} {...rest}><span>{children}</span></Button>;

export interface PrerequisiteRowProps extends Omit<LiHTMLAttributes<HTMLLIElement>, 'children'> {
  /** What is needed, on the left; never followed by its state. */
  label: ReactNode;
  /** What makes it ready, before the state: a button, with a license or terms link before it where one applies. */
  action?: ReactNode;
  /** The state at the right edge: a PrerequisiteStatus, or a live badge such as the Quest's. */
  status: ReactNode;
  /** Why the last attempt failed, under the row, whole. */
  reason?: string | null;
  /** What a row that waits for something other than its own button needs first, under the row, whole. */
  note?: string | null;
}

/**
 * One line of Prerequisites: the item's name, then its button and its state pill at the right edge; a failure's reason,
 * or what the row waits for, under it. Where the name would get too narrow to read, the button and pill go under it.
 */
export function PrerequisiteRow({ label, action, status, reason, note, className, ...rest }: PrerequisiteRowProps) {
  const under = reason || note;
  return (
    <li className={join('ds-setup-step', className)} {...rest}>
      <span className="ds-setup-label">{label}</span>
      <Flex as="span" gap={12} wrap={false} className="ds-setup-actions">{action}{status}</Flex>
      {under ? <small className={join('ds-setup-reason ds-help', reason && 'field-error')}>{under}</small> : null}
    </li>
  );
}

export interface PrerequisitesCardProps {
  /** The card's ids: `<idPrefix>-title`, `<idPrefix>-body`, and its chevron's `data-collapse`. */
  idPrefix: string;
  /** The list's accessible name, such as Before Play. */
  listLabel: string;
  collapsed: boolean;
  onToggle(): void;
  /** What the folded heading sums up, such as 2 of 3 Ready. */
  summary?: readonly PrerequisitePill[];
  children: ReactNode;
}

/** The Prerequisites card: a heading with a chevron that folds it to its summary pills, over one line per prerequisite. */
export function PrerequisitesCard({ idPrefix, listLabel, collapsed, onToggle, summary = [], children }: PrerequisitesCardProps) {
  return (
    <Card className="ds-card-fold" collapsible collapsed={collapsed} aria-labelledby={`${idPrefix}-title`} data-prerequisites={idPrefix}>
      <CardHeading>
        <h2 id={`${idPrefix}-title`}>Prerequisites</h2>
        {collapsed && summary.length > 0 ? <Flex as="span" className="ds-card-heading-summary" wrap={false} style={{ gap: 'var(--ds-space-chip)' }} data-prerequisite-summary="">
          {summary.map(pill => <Badge key={pill.text} tone={pill.tone}>{pill.text}</Badge>)}
        </Flex> : null}
        <CollapseButton name={idPrefix} controls={`${idPrefix}-body`} collapsed={collapsed} onToggle={onToggle} label="prerequisites" />
      </CardHeading>
      <ul id={`${idPrefix}-body`} hidden={collapsed} className="ds-setup-checks ds-setup-even ds-prerequisite-rows" aria-label={listLabel}>{children}</ul>
    </Card>
  );
}
