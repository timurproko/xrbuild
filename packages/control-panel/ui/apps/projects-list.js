// Apps page script: projects-list.
import { hideSidebarShell, showSidebarShell } from '../react/sidebar-shell.tsx';
import { hideSidebarRecovery, showSidebarRecovery } from '../react/sidebar-recovery.tsx';
import { shared } from './core.js';
import { activePublicationJob, effectivePublicationStatus, projectRunning, refreshPackageSetup, selected } from './detail.js';
import { $, state } from './core.js';
import { allProjects, emptyUserProjectWorkspace, loadProjects, newProject, setView } from './loading.js';
import { action, api, iconSrc, keepProjectIcons, report } from './api.js';
import { archiveProject, openMenu } from './menus.js';
import { renderDetail } from './workflow.js';
import { renderRun, runPhase } from './host-run.js';
import { renameSection, sectionDragHandlers, showSectionMenu } from './sections.js';



// ---- projects list ------------------------------------------------------------------------

/**
 * A project's publication tag: local queued/running work wins over effective remote state. The work is named quietly
 * (publishing, queued…), never in the style of a running app: the card's run badge means only that the app runs.
 */
const PUBLICATION_ACTIVITY = { publish: 'publishing', update: 'publishing', activate: 'activating', 'delete-release': 'deleting', unpublish: 'unpublishing' };

// The card's tags are written like the shared status chips (Ready, Fullscreen): a capital first letter, the rest as is.
const chipLabel = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function publishedMark(p) {
  const publicationJob = activePublicationJob(p.id);
  if (publicationJob) {
    const activity = publicationJob.state === 'queued' ? 'queued' : PUBLICATION_ACTIVITY[publicationJob.operation] ?? 'publishing';
    return { tone: 'neutral', activity, label: chipLabel(activity) };
  }
  const selectedPublisher = p.manifest?.publication?.publisher;
  const statuses = new Map();
  if (selectedPublisher) statuses.set(selectedPublisher,
    p.publicationDestinations?.[selectedPublisher]?.status ?? p.publication?.status ?? p.publicationStandalone?.status ?? null);
  for (const [publisher, destination] of Object.entries(p.publicationDestinations ?? {})) {
    if (!statuses.has(publisher)) statuses.set(publisher, destination?.status ?? null);
  }
  const states = selectedPublisher || statuses.size
    ? [...statuses].map(([publisher, status]) => effectivePublicationStatus(p, publisher, status)?.state)
    : [p.publicationStandalone?.status?.state, p.publication?.status?.state];
  const live = states.includes('published');
  if (!live && !states.includes('failed')) return null;
  return live
    ? { tone: 'ok', label: 'Live' }
    : { tone: 'busy', label: 'Live', tooltip: 'Published, not reachable: the site does not serve it' };
}


export let inventoryDragId = null;

const clearProjectDragMarks = (root = document) => root.querySelectorAll('.dragging, .drop-before, .drop-after, .drop-into, .xrb-drop-target').forEach((element) => element.classList.remove('dragging', 'drop-before', 'drop-after', 'drop-into', 'xrb-drop-target'));


function startProjectDrag(id, event) {
  const button = event.currentTarget;
  inventoryDragId = id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', id);
  requestAnimationFrame(() => button.classList.add('dragging'));
}


function endProjectDrag() {
  inventoryDragId = null;
  clearProjectDragMarks($('#projects'));
}


function wireInventoryDrag(nav) {
  const draggedProject = () => allProjects().find((project) => project.id === inventoryDragId);
  return {
    onDragOver: (event) => {
      const tab = event.currentTarget;
      const project = draggedProject();
      if (!(project && !project.running && (tab.dataset.view === 'archive') !== project.archived)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      tab.classList.add('xrb-drop-target');
    },
    onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove('xrb-drop-target'); },
    onDrop: action(async (event) => {
      event.preventDefault();
      const id = inventoryDragId || event.dataTransfer.getData('text/plain');
      const view = event.currentTarget.dataset.view;
      clearProjectDragMarks(nav);
      inventoryDragId = null;
      const project = allProjects().find((item) => item.id === id);
      if (!project || project.running || (view === 'archive') === project.archived) return;
      await archiveProject(id, view);
    }),
  };
}


let stopWatchingProjectFooter;

function watchProjectFooter(nav, list, footer) {
  const button = footer.firstElementChild;
  const gauge = document.createElement('span');
  gauge.className = 'project-sidebar-cap';
  gauge.setAttribute('aria-hidden', 'true');
  nav.append(gauge);
  const rows = [...list.querySelectorAll('.proj, .xrb-sidebar-list-empty, .unregistered')];
  const headings = [...list.querySelectorAll('.xrb-sidebar-list-label')];
  const tallest = elements => elements.reduce((height, element) => Math.max(height, element.getBoundingClientRect().height), 0);
  const fit = () => {
    // The gauge measures the pinned height cap even when the sidebar is in normal page flow.
    const style = getComputedStyle(nav);
    const layout = list.getBoundingClientRect().top - nav.getBoundingClientRect().top
      + parseFloat(style.borderBottomWidth) + parseFloat(style.getPropertyValue('--card-inline'));
    const available = gauge.getBoundingClientRect().height - layout - button.getBoundingClientRect().height;
    const pin = available >= tallest(rows) + tallest(headings);
    if (pin === footer.isConnected) return;
    const focused = document.activeElement === button;
    nav.toggleAttribute('data-project-footer-inline', !pin);
    if (pin) { list.after(footer); footer.append(button); }
    else { list.append(button); footer.remove(); }
    if (focused) {
      if (document.activeElement !== button) button.focus({ preventScroll: true });
      if (!pin) button.scrollIntoView({ block: 'nearest' });
    }
  };
  fit();
  let frame = null;
  const observer = new ResizeObserver(() => {
    // Moving the footer resizes observed elements, so fit outside ResizeObserver delivery.
    if (frame !== null) return;
    frame = requestAnimationFrame(() => { frame = null; fit(); });
  });
  for (const element of [nav, gauge, button, ...rows, ...headings]) observer.observe(element);
  return () => {
    observer.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
  };
}


function selectProject(id) {
  const changedProject = state.selected !== id;
  state.selected = id;
  const project = selected();
  if (changedProject && project?.packaging?.setupSupported) void refreshPackageSetup(project).catch(report);
  // A hit from the other list switches the view, so closing the search shows it in place.
  const view = state.archived.some((p) => p.id === id) ? 'archive' : 'projects';
  if (view !== state.view) { state.view = view; localStorage.setItem('panel.view', view); }
  state.fieldErrors = {};
  localStorage.setItem('panel.selected', state.selected);
  renderProjects();
  renderDetail(true);
  renderRun();
}


function showProjectMenu(id, event) {
  const project = allProjects().find((p) => p.id === id);
  if (!project) return;
  event.preventDefault();
  openMenu(event.clientX, event.clientY, project.id);
}

export function renderProjects(forceRename = false) {
  if (state.renaming && !forceRename) return;  // live updates must not throw away a name being typed
  const nav = $('#projects');
  const focused = document.activeElement?.classList.contains('xrb-search-input') ? document.activeElement : null;
  const caret = focused ? [focused.selectionStart, focused.selectionEnd] : null;
  const scroll = nav.querySelector('.nav-list')?.scrollTop ?? 0;
  stopWatchingProjectFooter?.();
  stopWatchingProjectFooter = undefined;
  hideSidebarShell();
  nav.removeAttribute('data-project-footer-inline');
  const archive = state.view === 'archive';
  const query = state.search?.trim().toLowerCase() ?? '';
  const searching = query !== '';
  const item = (p) => {
    const m = p.manifest;
    const phase = projectRunning(p) || p.running ? runPhase() : '';
    const pill = !m ? { kind: 'error' } : projectRunning(p) || p.running ? (phase ? { kind: 'running', phase } : null) : searching && p.archived ? { kind: 'archived' } : null;
    return {
      id: p.id, kind: m?.kind ?? 'app', selected: p.id === state.selected, draggable: !searching,
      icon: iconSrc(p), name: m?.name ?? p.id, meta: !m ? 'manifest has errors' : p.origin === 'bundled' ? 'embedded' : '',
      nameEdit: shared.projectNameEdit?.id === p.id ? shared.projectNameEdit.edit : undefined,
      pill, publication: m ? publishedMark(p) : null,
    };
  };
  if (!state.projectsLoaded) {
    // Nothing is known yet: no tabs or counts. A failed first load says so and offers Retry instead of an empty list.
    if (!state.projectsLoadError) { hideSidebarRecovery(); nav.replaceChildren(); return; }
    showSidebarRecovery(nav, state.projectsLoadError, action(async () => { state.projectsLoadError = null; renderProjects(); await loadProjects(); }));
    return;
  }
  hideSidebarRecovery();
  let body, add = null;
  if (emptyUserProjectWorkspace() && !state.layout.sections.length) {
    body = { kind: 'empty', text: 'No project yet.' };
    add = 'empty-projects';
  } else if (searching) {
    // Every word must appear in the name or the id; live projects first, then archived ones.
    const words = query.split(/\s+/);
    const hits = allProjects().filter((p) => {
      const text = `${p.manifest?.name ?? ''} ${p.id}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    body = hits.length ? { kind: 'rows', rows: hits.map(item) } : { kind: 'empty', text: 'Nothing matches.' };
  } else if (archive) {
    body = state.archived.length ? { kind: 'rows', rows: state.archived.map(item) } : { kind: 'empty', text: 'Nothing is archived yet.' };
  } else {
    // The developer's sections (xrb-panel.json), then "Unsorted" for projects in none of them.
    const editable = state.projects;
    const byId = new Map(editable.map((p) => [p.id, p]));
    const placed = new Set();
    const secs = state.layout.sections.map((s, index) => ({
      name: s.name, index,
      items: s.items.filter((id) => byId.has(id)).map((id) => { placed.add(id); return byId.get(id); }),
    }));
    const unsorted = editable.filter((p) => !placed.has(p.id));
    if (unsorted.length) secs.push({ name: 'Unsorted', index: -1, items: unsorted });
    // The layout already excludes orphan folders. Saved empty sections are drop targets.
    body = { kind: 'sections', sections: secs.map((s) => ({ name: s.name, index: s.index, rows: s.items.map(item), nameEdit: shared.sectionNameEdit?.index === s.index ? shared.sectionNameEdit.edit : undefined })), unregistered: state.unregistered };
    add = 'new-project';
  }
  const empty = emptyUserProjectWorkspace();
  showSidebarShell(nav, {
    tabs: {
      empty, search: state.search, view: state.view, activeCount: state.projects.length, archiveCount: state.archived.length,
      onView: (view) => { if (view !== state.view) setView(view); }, onOpenSearch: openSearch, onCloseSearch: closeSearch,
      onSearch: (value) => { state.search = value; renderProjects(); },
      ...wireInventoryDrag(nav),
      onOpenFirst: () => nav.querySelector('.nav-list .proj')?.click(),
    },
    body, problems: state.projectProblems, add, onNewProject: action(newProject),
    actions: {
      onSelect: selectProject, onMenu: showProjectMenu,
      onDragStart: startProjectDrag, onDragEnd: endProjectDrag,
      onSectionRename: action(renameSection), onSectionMenu: showSectionMenu,
      ...sectionDragHandlers(nav),
      onCreateManifest: action(async (id) => {
        const project = await api('POST', '/api/projects/create', { id });
        state.selected = project.id;
        await loadProjects();
      }),
    },
  });
  keepProjectIcons(nav);
  const list = nav.querySelector('.nav-list');
  if (add) stopWatchingProjectFooter = watchProjectFooter(nav, list, nav.querySelector('.xrb-sidebar-list-footer'));
  list.scrollTop = scroll;
  const input = nav.querySelector('.xrb-search-input');
  if (input && caret) { input.focus(); input.setSelectionRange(...caret); }  // live updates re-render while typing
}


// Opening and closing the search: the selected tab's underline stretches across the row into the
// search field's line (and shrinks back onto the tab), while the row's content fades in.
function openSearch() {
  state.search = '';
  renderProjects();
  $('#projects .xrb-search-input').focus();
}


function closeSearch() {
  state.search = null;
  renderProjects();
}

export function init() {

}
