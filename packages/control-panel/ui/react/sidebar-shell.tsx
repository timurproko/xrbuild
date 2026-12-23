import { useLayoutEffect, useRef } from 'react';
import { drawInto } from './draw.tsx';
import { panelStore } from './panel-store.ts';
import { useStore } from './store.ts';
import { fitProjectFooter } from './sidebar-footer-fit.ts';
import { SidebarList } from './sidebar-list.tsx';
import { SidebarTabs, type SidebarTabsModel } from './sidebar-tabs.tsx';
import { SidebarProjectList, type Body, type ProjectActions } from './sidebar-project-list.tsx';

export type SidebarModel = { tabs: SidebarTabsModel; body: Body; problems: string[]; add: 'empty-projects' | 'new-project' | null; actions: ProjectActions; onNewProject: () => void };
let disposeShell: (() => void) | null = null;

function SidebarShell() {
  const { model } = useStore(panelStore.sidebar);
  const ref = useRef<HTMLDivElement>(null);
  const add = model?.add ?? null;
  useLayoutEffect(() => {
    const list = ref.current;
    const nav = list?.parentElement;
    const footer = nav?.querySelector<HTMLElement>('.xrb-sidebar-list-footer');
    if (!add || !nav || !list || !footer) return;
    return fitProjectFooter(nav, list, footer);
  });
  if (!model) return null;
  const { tabs, body, problems, actions, onNewProject } = model;
  return <>
    <SidebarTabs {...tabs} />
    <SidebarList ref={ref}><SidebarProjectList body={body} problems={problems} actions={actions} /></SidebarList>
    {add ? <div className="xrb-sidebar-list-footer"><button type="button" id={add} className="xrb-add-action xrb-focus-inset " onClick={onNewProject}>+ New project</button></div> : null}
  </>;
}

export function hideSidebarShell() {
  disposeShell?.();
  disposeShell = null;
}

export function showSidebarShell(nav: HTMLElement, model: SidebarModel) {
  nav.setAttribute('data-react-root', '');
  panelStore.sidebar.publish(model);
  const dispose = drawInto(nav, <SidebarShell />);
  disposeShell = () => {
    dispose();
    nav.removeAttribute('data-react-root');
  };
}
