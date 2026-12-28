import { useLayoutEffect, useRef } from 'react';
import { drawInto } from '../../design-system/components/draw.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import { fitProjectFooter } from '../../design-system/composites/sidebar-footer-fit.ts';
import { SidebarList } from '../../design-system/composites/sidebar-list.tsx';
import { SidebarTabs } from './sidebar-tabs.tsx';
import { SidebarProjectList } from './sidebar-project-list.tsx';
import type { SidebarModel } from '../../state/models/sidebar-model.ts';
import type { SidebarTabsModel, Body, ProjectActions } from '../../state/models/sidebar-model.ts';

let disposeShell: (() => void) | null = null;

function SidebarShell() {
  const { model } = useStore(panelStore.sidebar);
  const ref = useRef<HTMLDivElement>(null);
  const add = model?.add ?? null;
  useLayoutEffect(() => {
    const list = ref.current;
    const nav = list?.parentElement;
    const footer = nav?.querySelector<HTMLElement>('.ds-sidebar-list-footer');
    if (!add || !nav || !list || !footer) return;
    return fitProjectFooter(nav, list, footer);
  });
  if (!model) return null;
  const { tabs, body, problems, actions, onNewProject } = model;
  return <>
    <SidebarTabs {...tabs} />
    <SidebarList ref={ref}><SidebarProjectList body={body} problems={problems} actions={actions} /></SidebarList>
    {add ? <div className="ds-sidebar-list-footer"><button type="button" id={add} className="ds-add-action ds-focus-inset " onClick={onNewProject}>+ New project</button></div> : null}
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
