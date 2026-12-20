import { drawInto } from './draw.tsx';

let disposeNames: (() => void)[] = [];

export function hideSectionNames() {
  for (const dispose of disposeNames) dispose();
  disposeNames = [];
}

export function showSectionNames(nav: Element, names: Map<number, string>) {
  const labels = nav.querySelectorAll<HTMLElement>('.sec[data-sec] .sec-name[data-react-root]');
  disposeNames = Array.from(labels, label => {
    const index = Number(label.closest<HTMLElement>('.sec')!.dataset.sec);
    return drawInto(label, <>{names.get(index)}</>);
  });
}
