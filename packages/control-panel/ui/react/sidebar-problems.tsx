import { drawInto } from './draw.tsx';

let disposeRows: (() => void)[] = [];

export function hideProjectProblems() {
  for (const dispose of disposeRows) dispose();
  disposeRows = [];
}

export function showProjectProblems(nav: Element, problems: string[]) {
  const rows = nav.querySelectorAll<HTMLElement>('.errors[data-react-root]');
  disposeRows = Array.from(rows, (row, index) => drawInto(row, <>{problems[index]}</>));
}
