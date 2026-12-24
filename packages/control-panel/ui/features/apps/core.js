// Apps page script: core.
import { mountAppRunHeader } from './app-run-header.js';
import { mountSidebarSplitter } from '../../design-system/design-system.js';
import { mountAskDialog } from './ask-dialog.tsx';
import { mountIconStudioDialog } from './icon-studio-dialog.tsx';
import { mountJobProgressDialog } from './job-progress-dialog.tsx';
import { requestedNavigation } from '../shell/navigation.js';
import { panelStore } from '../../state/panel-store.ts';


export const $ = (sel) => document.querySelector(sel);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const projectUrl = (id) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`;

export let initialNavigationRequest;
export let state;

export function init() {

// Plugins and Settings show the running app's status and Stop; on Apps the app's own header run control does.
mountAppRunHeader(document.querySelector('header.top'));

// Apps, Plugins and Settings share one resizable sidebar width (drag the gap beside it, as on Hands).
for (const id of ['dashboard', 'plugins-manager', 'global-settings']) mountSidebarSplitter(document.getElementById(id));

mountAskDialog($('#ask'));

mountIconStudioDialog($('#studio'));

mountJobProgressDialog($('#job-progress'));

initialNavigationRequest = requestedNavigation(location.href);


state = panelStore.initialize(initialNavigationRequest);
}
