import { drawInto } from './draw.tsx';

type ProjectText = { name: string; meta: string };
let disposeRows: (() => void)[] = [];

export function hideProjectText() {
  for (const dispose of disposeRows) dispose();
  disposeRows = [];
}

export function showProjectText(nav: Element, texts: Map<string, ProjectText>) {
  const rows = nav.querySelectorAll<HTMLElement>('.proj[data-id] .text[data-react-root]');
  disposeRows = Array.from(rows, row => {
    const id = row.closest<HTMLElement>('.proj')!.dataset.id!;
    const text = texts.get(id)!;
    return drawInto(row, <><div className="name">{text.name}</div>{text.meta ? <div className="meta">{text.meta}</div> : null}</>);
  });
}
