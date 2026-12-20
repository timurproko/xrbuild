import { drawInto } from './draw.tsx';

let disposeRows: (() => void)[] = [];

export function hideUnregisteredRows() {
  for (const dispose of disposeRows) dispose();
  disposeRows = [];
}

export function showUnregisteredRows(nav: Element, ids: string[]) {
  const rows = nav.querySelectorAll<HTMLElement>('.unregistered[data-react-root]');
  disposeRows = Array.from(rows, (row, index) => drawInto(row, <>
    {ids[index]}<span className="spacer" /><button className="small" data-create={ids[index]}>Create manifest</button>
  </>));
}
