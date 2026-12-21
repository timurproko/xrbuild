import { drawInto } from './draw.tsx';
import { panelStore } from './panel-store.ts';
import { useStore } from './store.ts';
import { SidebarTabs, type SidebarTabsModel } from './sidebar-tabs.tsx';
import { SidebarProjectList, type Body, type ProjectActions } from './sidebar-project-list.tsx';

export type SidebarModel = { tabs: SidebarTabsModel; body: Body; problems: string[]; add: 'empty-projects' | 'new-project' | null; actions: ProjectActions; onNewProject: () => void };
let disposeShell: (() => void) | null = null;

function SidebarShell() {
  const { model } = useStore(panelStore.sidebar);
  if (!model) return null;
  const { tabs, body, problems, add, actions, onNewProject } = model;
  const searching = !tabs.empty && tabs.search !== null;
  return <>
    <div className={`nav-tabs xrb-tabs xrb-tabs-compact${searching ? ' xrb-search-bar' : ''}`} role={!tabs.empty && !searching ? 'tablist' : undefined} data-xrb-tabs-id={!tabs.empty ? 'project-inventory' : undefined} data-xrb-tabs-search={searching ? '' : undefined} data-react-enhance={!tabs.empty ? '' : undefined}>
      <SidebarTabs {...tabs} />
    </div>
    <div className="xrb-workspace-sidebar-content xrb-sidebar-list nav-list"><SidebarProjectList body={body} problems={problems} actions={actions} /></div>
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
  const footer = nav.querySelector<HTMLElement>('.xrb-sidebar-list-footer');
  const button = footer?.firstElementChild;
  disposeShell = () => {
    // React must find the footer under its original parent after the short-window layout moves it.
    if (footer && button && footer.parentElement !== nav) { footer.append(button); nav.append(footer); }
    dispose();
    nav.removeAttribute('data-react-root');
  };
}
