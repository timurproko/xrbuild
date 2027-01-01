import { flushSync } from 'react-dom';
import { createRootMount } from '../../shared/mount.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import { fitProjectFooter } from '../../design-system/composites/sidebar-footer-fit.ts';
import { SidebarList } from '../../design-system/composites/sidebar-list.tsx';
import { SidebarTabs } from './sidebar-tabs.tsx';
import { SidebarProjectList } from './sidebar-project-list.tsx';
import type { SidebarModel } from '../../state/models/sidebar-model.ts';

const mount = createRootMount();
let footerFit: ReturnType<typeof fitProjectFooter> | null = null;
let shellHost: HTMLElement | null = null;
let addAction: SidebarModel['add'] = null;

function SidebarShell() {
  const { model } = useStore(panelStore.sidebar);
  if (!model) return null;
  const { tabs, body, problems, actions, add, onNewProject } = model;
  return <>
    <SidebarTabs {...tabs} />
    <SidebarList><SidebarProjectList body={body} problems={problems} actions={actions} /></SidebarList>
    {add ? <div className="ds-sidebar-list-footer"><button type="button" id={add} className="ds-add-action ds-focus-inset " onClick={onNewProject}>+ New project</button></div> : null}
  </>;
}

function releaseFooter() {
  footerFit?.dispose();
  footerFit = null;
}

export function hideSidebarShell() {
  releaseFooter();
  mount.hide();
  panelStore.sidebar.publish(null);
  shellHost = null;
  addAction = null;
}

export function showSidebarShell(nav: HTMLElement, model: SidebarModel) {
  if (shellHost !== nav) hideSidebarShell();
  // The fitter can move the footer out of its React parent. Return it before React removes it.
  if (addAction !== model.add) releaseFooter();
  flushSync(() => panelStore.sidebar.publish(model));
  mount.showOnce(nav, <SidebarShell />);
  shellHost = nav;
  addAction = model.add;
  if (!addAction) return;
  if (footerFit) footerFit.update();
  else {
    const list = nav.querySelector<HTMLElement>('.nav-list');
    const footer = nav.querySelector<HTMLElement>('.ds-sidebar-list-footer');
    if (list && footer) footerFit = fitProjectFooter(nav, list, footer);
  }
}
