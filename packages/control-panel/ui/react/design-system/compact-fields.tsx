import { Fragment, type HTMLAttributes, type Key, type ReactNode } from 'react';
import { join } from './types.ts';

/** One field of a field grid. `compact` marks a switch or a number stepper: a field narrow enough to share a column. */
export interface GridField { key: Key; compact: boolean; node: ReactNode }

/**
 * Two or three compact fields sharing one column of a field grid (`.settings-grid`, `.xrb-field-grid`) in equal cells.
 * A column too narrow for all of them wraps the last onto the next line.
 */
export function CompactFields({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={join('xrb-compact-fields', className)} {...rest}>{children}</div>;
}

/** How many fields each column holds for a run of `count` compact fields: as few columns as hold three each, filled evenly. */
function compactColumns(count: number): number[] {
  const columns = Math.ceil(count / 3);
  return Array.from({ length: columns }, (_, column) => Math.floor(count / columns) + (column < count % columns ? 1 : 0));
}

/**
 * A field grid's children in the list's order. Each run of consecutive compact fields shares columns, two or three to a
 * column (four make two pairs, never three and one alone); a lone compact field and every other field take a column each.
 */
export function packFields(fields: GridField[]): ReactNode[] {
  const cells: ReactNode[] = [];
  for (let start = 0; start < fields.length;) {
    let end = start;
    while (end < fields.length && fields[end]!.compact) end++;
    if (end === start) { cells.push(<Fragment key={fields[start]!.key}>{fields[start]!.node}</Fragment>); start++; continue; }
    for (const size of compactColumns(end - start)) {
      const group = fields.slice(start, start + size);
      start += size;
      cells.push(size === 1 ? <Fragment key={group[0]!.key}>{group[0]!.node}</Fragment>
        : <CompactFields key={`compact-${String(group[0]!.key)}`}>{group.map(field => <Fragment key={field.key}>{field.node}</Fragment>)}</CompactFields>);
    }
  }
  return cells;
}
