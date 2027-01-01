import type { ReactNode } from 'react';
import { Count } from './badge.tsx';

interface DataColumn { label: string; title?: string; numeric?: boolean }

export function DataTable({ label, columns, count, showHeading = true, actions, children }: {
  label: string; columns: Array<string | DataColumn>; count: number; showHeading?: boolean; actions?: boolean; children: ReactNode;
}) {
  const headers = columns.map(column => typeof column === 'string' ? { label: column } : column);
  return <div className="ds-data-table-group">
    {showHeading ? <h3 className="label">{label} <Count>{count}</Count></h3> : null}
    <div className="ds-data-table-scroll"><table className="ds-data-table" aria-label={label} data-actions={actions || undefined}>
      <colgroup>{headers.map(column => <col key={column.label} data-numeric={column.numeric || undefined} />)}{actions ? <col /> : null}</colgroup>
      <thead><tr>{headers.map(column => <th key={column.label} scope="col" title={column.title} data-numeric={column.numeric || undefined}>{column.label}</th>)}
        {actions ? <th scope="col"><span className="ds-visually-hidden">Actions</span></th> : null}
      </tr></thead><tbody>{children}</tbody>
    </table></div>
  </div>;
}
