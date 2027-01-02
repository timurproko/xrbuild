import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { join } from './types.ts';

export type ItemProps = Omit<HTMLAttributes<HTMLDivElement>, 'title'> & {
  /** The stripe's colour: ok, warn, err, neutral, test, or the accent for any other word. */
  tone: string;
  /** A second line under the title. */
  detail?: ReactNode;
  /** The value on the right (a badge, an action). */
  value?: ReactNode;
  /** A line under the value. */
  note?: ReactNode;
  /** What spans the row under both columns (a job's output). */
  body?: ReactNode;
  /** Where an animation that was under way resumes after a redraw, in milliseconds. */
  elapsed?: number | null;
  tooltip?: string;
} & ({ title: ReactNode; message?: never } | { title?: never; /** Regular, wrapping copy instead of a list title. */ message: ReactNode });

/** A list row: a coloured stripe, a title with a detail line, a value with a note and an optional body. */
export function Item({ tone, className, title, message, detail, value, note, body, elapsed, tooltip, ...rest }: ItemProps) {
  return (
    <div {...rest} className={join('item', `tone-${tone}`, className)} data-ds-animation-elapsed={elapsed ?? undefined} data-tooltip={tooltip || undefined}>
      <span className="stripe" />
      <div className="main">{message !== undefined ? <div className="item-message">{message}</div> : <div className="title">{title}</div>}{detail ? <div className="detail">{detail}</div> : null}</div>
      <div className="aside">{value ? <div className="value">{value}</div> : null}{note ? <div className="detail">{note}</div> : null}</div>
      {body ? <div className="body">{body}</div> : null}
    </div>
  );
}

/** A message in a controls stack, with the shared notice spacing rather than ordinary list spacing. */
export function Notice({ className, tone = 'warn', ...props }: Omit<ItemProps, 'tone' | 'title' | 'message'> & { tone?: 'info' | 'ok' | 'warn' | 'err' | 'neutral'; message: ReactNode }) {
  return <Item role="status" tone={tone} {...props} className={join('ds-notice-row', className)} />;
}

/** The column that stacks Item rows one under another. `output` is a list of runs, each with its output under it (Jobs,
 *  Debug test results, the Update review): pill or number and actions share the top line and the time (`job-time`) sits
 *  on the output's summary line, or alone on that line in a row without output. */
export function ItemList({ className, output, ...rest }: HTMLAttributes<HTMLDivElement> & { ref?: Ref<HTMLDivElement>; output?: boolean }) {
  return <div {...rest} className={join('list', output && 'ds-output-list', className)} />;
}
