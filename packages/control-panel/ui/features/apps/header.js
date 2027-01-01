// Apps page script: header.
import { mountSectionPrerender } from '../shell/section-prerender.js';
import { menuKeyboard, renderNavigationMenu, requestedNavigation, restartPanelInPlace, shouldReportNavigationError } from '../shell/navigation.js';
import { activityText, displayJobLines, failureSummary, mergeJobSnapshot, progressText, queuedJobText, sameJobInstance } from '../../shared/models/job-lines.ts';
import { setProgressTitle } from '../../design-system/design-system.js';
import { INSTALL_TITLES, installedItem } from '../../shared/models/install-window.ts';
import { CANCELLED, cancelledJob } from '../../shared/models/cancelled.ts';
import { rebuildHostInPlace, updateInPlace, jobLineProgress } from '../console/rebuild-dialog.ts';
import { followLog, installJobLogCopy, readJobLog } from '../../design-system/enhancers/job-log.js';
import { $, state } from './core.js';
import { renderPanelFreshness } from './host-run.js';
import { closeMenu, placeMenu } from './menus.js';
import { action, activity, api, report } from './api.js';
import { allProjects, loadHost } from './loading.js';
import { publishFromPage, refreshPackageSetup, selected, startSourceExport } from './detail.js';
import { PUBLISHER_JOB_TEXT, showPage } from '../plugins/plugin-manager.ts';
import { renderJobsSoon } from './debug.js';
import { renderDetail, workflowActions } from './workflow.js';
import { headsetRuntimeInstalling } from './headset-link.ts';



// ---- header -------------------------------------------------------------------------------

let navigationTools=[];

export function renderPanelNavigation(){
  renderNavigationMenu($('#panel-menu'),{origin:location.origin,tools:navigationTools,current:state.page,indicators:true});
  if(state.panel)renderPanelFreshness();
}


export async function loadNavigation() {
  const data=await api('GET','/api/navigation');navigationTools=data.tools??[];renderPanelNavigation();
  if(shouldReportNavigationError(data.error,state.panel))report(new Error(data.error));
  else if(data.error)console.warn(`[navigation] ${data.error}`);
}


export async function restartPanel() { closeMenu();await restartPanelInPlace(location.origin); }

export async function finishPackageSetup(job) {
  let check = finishedSetups.get(job.id);
  if (!check) {
    const p = allProjects().find((project) => project.id === job.projectId);
    check = p?.packaging?.setupSupported && p.packaging.platform === job.result?.platform
      ? refreshPackageSetup(p) : Promise.resolve(null);
    finishedSetups.set(job.id, check);
    if (finishedSetups.size > 30) finishedSetups.delete(finishedSetups.keys().next().value);
  }
  const status = await check;
  if (progressKind !== 'setup' || !sameJobInstance(job, progressJob()) || !$('#job-progress').open) return;
  // A single checklist step (result.step) succeeds on its own; the checklist it returns to shows what is still missing.
  if (job.state === 'done' && (!status || status.state === 'ready' || job.result?.step)) $('#job-progress').close();
  else if (job.state === 'done') {
    state.progressError = status.reason ?? 'Package tools are not ready after setup.';
    renderProgressDialog();
  }
}

export let progressKind = 'package';
let shownJob = null;

function progressJob() {
  const live = state.jobs.get(state.progressJobId);
  if (!shownJob || shownJob.id !== state.progressJobId) return live;
  if (sameJobInstance(shownJob, live)) shownJob = live;
  return shownJob;
}

export function finishRuntimeInstall(job) {
  if (progressKind !== 'headset-runtime' || !sameJobInstance(job, progressJob()) || !$('#job-progress').open) return;
  if (job.state === 'done') $('#job-progress').close();
  else renderProgressDialog();
}

/**
 * A publish always ends visibly, in the same job dialog as Build: while it runs its progress; then either the version
 * that is live and where it is reachable, or the reason it failed with Retry and the log.
 */
function publishedAddress(job) {
  const p = allProjects().find((project) => project.id === job?.projectId), publisher = p?.manifest?.publication?.publisher;
  const status = (publisher && p?.publicationDestinations?.[publisher]?.status) ?? p?.publication?.status ?? null;
  return job?.result?.url ?? status?.deployedUrl ?? status?.selectedUrl ?? null;
}

function renderPublishProgress(job, running, failed) {
  const queued = queuedJobText(job), version = job?.result?.version ?? null, url = publishedAddress(job);
  // A publish Cancel stopped while it waited in the queue reads Cancelled, never Published.
  const cancelled = !running && !failed && cancelledJob(job);
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed || cancelled ? 'failed' : 'done';
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : running ? 'Publishing' : failed ? 'Publish failed' : cancelled ? CANCELLED : 'Published', running ? jobLineProgress(job?.lines, job?.stage) : null);
  $('#job-progress-message').textContent = state.progressError || queued || (running ? activityText(job) ?? progressText(job) ?? 'Preparing the app…'
    : failed ? failureSummary(job?.error, 'See job output below.') : cancelled ? 'Stopped. Publish again when ready.'
      // An address ends the message with no full stop after it, as in a question: copying it takes no punctuation.
      : `${version ? `Version ${version} is live` : 'The app is live'}${url ? ` at ${url}` : '.'}`);
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(state.progressJobId)) { $('#job-progress-output').dataset.job = String(state.progressJobId); output.toEnd(); }
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : state.progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = true;
  $('#job-progress-retry').hidden = running || !failed;
  const cancel = $('#job-progress-cancel');
  cancel.hidden = !running; cancel.disabled = !job?.cancellable || !!job?.cancelling;
  $('#job-progress-close').hidden = running || failed;
  $('#job-progress-close').classList.add('primary');
  $('#job-progress-actions').classList.toggle('is-building', running);
  $('#job-progress-autoclose').closest('label').hidden = false;
  // Closing on success is the person's choice; the form then shows the live version and its address.
  if (job?.state === 'done' && $('#job-progress-autoclose').checked) $('#job-progress').close();
}

function renderPublisherProgress(job, running, failed) {
  const text = state.progressPublisher ?? PUBLISHER_JOB_TEXT['sign-in'], queued = queuedJobText(job);
  // An install names its item (from the job's name) under its title; whatever Cancel stopped reads Cancelled.
  const cancelled = !running && !failed && cancelledJob(job), item = text.item ? installedItem(job?.title) : '';
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed || cancelled ? 'failed' : 'done';
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : running ? text.running : failed ? text.failed : cancelled ? CANCELLED : text.done, running && text.item ? jobLineProgress(job?.lines, job?.stage, job?.counted) : null);
  $('#job-progress-message').textContent = state.progressError || queued || (running ? item ? `${item}…` : text.message : cancelled ? item || 'Stopped.' : failed ? failureSummary(job?.error, 'See job output below.') : text.success);
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(state.progressJobId)) { $('#job-progress-output').dataset.job = String(state.progressJobId); output.toEnd(); }
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : state.progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = true;
  $('#job-progress-retry').hidden = running || !failed;
  const cancel = $('#job-progress-cancel');
  cancel.hidden = !running; cancel.disabled = !job?.cancellable || !!job?.cancelling;
  $('#job-progress-close').hidden = running || failed;
  $('#job-progress-close').classList.add('primary');
  $('#job-progress-actions').classList.toggle('is-building', false);
  $('#job-progress-autoclose').closest('label').hidden = true;
}

export function renderProgressDialog() {
  const dialog = $('#job-progress');
  if (!dialog.open) return;
  const job = progressJob();
  const running = !state.progressError && (!job || job.state === 'running' || job.state === 'queued');
  const failed = !!state.progressError || job?.state === 'failed';
  const runtime = progressKind === 'headset-runtime';
  const setup = progressKind === 'setup' || runtime;
  const source = progressKind === 'source';
  $('#job-progress-retry').disabled = runtime && headsetRuntimeInstalling();
  if (progressKind === 'publish') return renderPublishProgress(job, running, failed);
  if (progressKind === 'publisher') return renderPublisherProgress(job, running, failed);
  // Whatever Cancel stopped reads Cancelled, never a success.
  const cancelled = !running && !failed && cancelledJob(job);
  $('#job-progress-status-icon').dataset.state = running ? 'running' : failed || cancelled ? 'failed' : 'done';
  // A running job's progress, from its own output, follows the title as in every progress dialog.
  const queued = queuedJobText(job);
  setProgressTitle($('#job-progress-title'), queued ? 'Queued' : cancelled ? CANCELLED : setup ? INSTALL_TITLES[running ? 'running' : failed ? 'failed' : 'done'] : running
    ? (source ? 'Exporting' : 'Building')
    : failed ? (source ? 'Source export failed' : 'Package build failed')
      : (source ? 'Source exported' : 'Package built'), running ? jobLineProgress(job?.lines, job?.stage, job?.counted) : null);
  // Under an install's title, the line names what it installs.
  const item = runtime ? 'XR Build Dev on the selected Quest' : setup ? installedItem(job?.title) || 'Package tools' : '';
  $('#job-progress-message').textContent = state.progressError || queued || (running
    // The description says what runs now (with its count), as the job's own lines report it; the log shows its progress.
    ? (setup ? `${item}…` : activityText(job) ?? progressText(job) ?? (source ? 'Preparing the source archive…' : 'Preparing the package…'))
    : cancelled ? item || (source ? 'Stopped. Export again when ready.' : 'Stopped. Build again when ready.')
    // A failure shows its short summary; the full error is the log's FAILED line.
    : job?.state === 'failed' ? failureSummary(job.error, 'See job output below.')
      : runtime ? 'Headset Run will use XR Build Dev automatically.' : setup ? 'You can build the package now.' : source ? 'The source archive is ready. Its output folder is open.' : 'The package is ready.');
  // The subtitle shows two lines at most; its tooltip keeps the whole message.
  $('#job-progress-message').title = $('#job-progress-message').textContent;
  // The whole log shows; it follows new lines only while scrolled to its end, with an arrow back to them otherwise.
  const output = followLog($('#job-progress-output'));
  if ($('#job-progress-output').dataset.job !== String(state.progressJobId)) { $('#job-progress-output').dataset.job = String(state.progressJobId); output.toEnd(); }
  // Each activity's progress lines show under one header line without their `<phase>: <activity>` prefix; the stored log keeps it.
  output.show(job?.lines?.length ? displayJobLines(job.lines).join('\n') : state.progressError || 'Waiting for output…');
  $('#job-progress-restart').hidden = running || !(job?.result?.restart || job?.result?.restartRequired);
  $('#job-progress-retry').hidden = running || !failed || !$('#job-progress-restart').hidden;
  const cancel = $('#job-progress-cancel');
  // Cancel is there from the first frame (disabled until the job exists and can be cancelled), so nothing jumps.
  cancel.hidden = !running;
  // While the job runs the bottom offers only Cancel (stop it); the corner X hides the dialog and the job keeps running.
  // The corner X closes the dialog in every state. A successful job also ends with one primary Close; a failure keeps
  // Retry or Restart instead.
  $('#job-progress-close').hidden = running || failed || !$('#job-progress-restart').hidden;
  $('#job-progress-close').classList.add('primary');
  cancel.disabled = !job?.cancellable || !!job?.cancelling;
  if (job?.cancelBlocked) cancel.dataset.tooltip = job.cancelBlocked; else delete cancel.dataset.tooltip;
  $('#job-progress-actions').classList.toggle('is-building', running && !setup);
  $('#job-progress-autoclose').closest('label').hidden = setup;
  if (!setup && job?.state === 'done' && $('#job-progress-autoclose').checked) dialog.close();
}

export function showProgressDialog(kind, job) {
  progressKind = kind;
  state.progressJobId = job?.id ?? null;
  state.progressError = null;
  shownJob = job ? mergeJobSnapshot(job, state.jobs.get(job.id)) : null;
  if (shownJob) state.jobs.set(shownJob.id, shownJob);
  $('#job-progress-actions').classList.toggle('is-building', kind !== 'setup' && kind !== 'headset-runtime' && (!job || job.state === 'running' || job.state === 'queued'));
  $('#job-progress').showModal();
  renderProgressDialog();
}

/** Opens the console on Jobs with that job's output open and in view (the `?job=` link). */
export const openJobInActivity = (jobId) => activity.showJob(jobId);

export async function rebuildHost(all = false) {
  closeMenu();
  await rebuildHostInPlace(location.origin, {
    all,
    onJob(job) {
      state.jobs.set(job.id, mergeJobSnapshot(job, state.jobs.get(job.id)));
      renderJobsSoon();
    },
    onComplete: () => loadHost().then(() => renderDetail()).catch(report),
  });
}

export async function updateBoth() {
  closeMenu();
  await updateInPlace(location.origin, {
    onJob(job) {
      state.jobs.set(job.id, mergeJobSnapshot(job, state.jobs.get(job.id)));
      renderJobsSoon();
    },
    onComplete: () => loadHost().then(() => renderDetail()).catch(report),
  });
}

export let finishedSetups;

export function init() {

renderPanelNavigation();
// The Apps document switches to Apps in place from Plugins and Settings, so Apps is never loaded ahead from it.
mountSectionPrerender($('#panel-menu'), { inPlace: ['projects'] });


$('#panel-menu-button').addEventListener('click', (event) => {
  event.stopPropagation();
  const button = event.currentTarget;
  const menu = $('#panel-menu');
  if (!menu.hidden) return closeMenu();
  closeMenu();
  const r = button.getBoundingClientRect();
  placeMenu(menu, r.left, r.bottom + 6);
  button.setAttribute('aria-expanded', 'true');
  menu.querySelector('[aria-current="page"]')?.focus();
});

$('#panel-menu').addEventListener('click',event=>{
  const item=event.target.closest('[data-navigation]');if(!item)return;const id=item.dataset.navigation;
  if(id==='rebuild'||id==='rebuild-all'||id==='restart'||id==='update')event.preventDefault();
  const inPlace=['projects','plugins','settings'].includes(id)&&['projects','plugins','settings'].includes(state.page);
  // Apps, Plugins and Settings are one document: switch in place. Modified clicks keep their new-tab or new-window meaning.
  if(inPlace&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&!event.defaultPrevented){
    event.preventDefault();closeMenu();
    // The same section with another address (Settings filtered to one module) still reopens at the link's address.
    if(item.href!==location.href){history.pushState(null,'',item.href);void showPage(id).catch(report);}
    return;
  }
  if(id==='rebuild'||id==='rebuild-all')void rebuildHost(id==='rebuild-all');else if(id==='restart')void restartPanel().catch(report);
  else if(id==='update'&&item.getAttribute('aria-disabled')!=='true')void updateBoth();
});

// Back and Forward between the in-place sections: the address says which section to show.
addEventListener('popstate',()=>{
  const page=requestedNavigation(location.href).page;
  if(['projects','plugins','settings'].includes(page)&&(page!==state.page||page==='settings'))void showPage(page).catch(report);
});

$('#panel-menu').addEventListener('keydown',e=>menuKeyboard(e,$('#panel-menu'),()=>{closeMenu();$('#panel-menu-button').focus();}));

$('#panel-menu-button').addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if($('#panel-menu').hidden)$('#panel-menu-button').click();$('#panel-menu [role="menuitem"]')?.focus();}});


finishedSetups = new Map();

// Copy takes the full stored lines, phase prefixes included.
installJobLogCopy($('#job-progress-copy'), () => readJobLog(location.origin, progressJob(), progressJob()?.lines?.join('\n') ?? $('#job-progress-output').textContent));

$('#job-progress-close').addEventListener('click', () => $('#job-progress').close());

$('#job-progress-cancel').addEventListener('click', action(async () => {
  const job = progressJob();
  if (!job?.cancellable || !sameJobInstance(job, state.jobs.get(job.id))) return;
  $('#job-progress-cancel').disabled = true;
  await api('POST', `/api/jobs/${job.id}/cancel`, {});
}));

$('#job-progress-restart').addEventListener('click', () => { $('#job-progress').close(); void restartPanel().catch(report); });

$('#job-progress-retry').addEventListener('click', () => {
  const job = progressJob(), kind = progressKind;
  $('#job-progress').close();
  if (kind === 'headset-runtime') { void workflowActions.installHeadsetRuntime(); return; }
  if (job?.projectId === selected()?.id) {
    const p = selected();
    if (kind === 'source') void startSourceExport(p).catch(report);
    // The publish again, as its button does (with the same version question), not a click on a button that may be busy.
    else if (kind === 'publish') void publishFromPage(p, state.publishRetryOperation).catch(report);
    else if (kind !== 'publisher') $('#act-package-setup, #act-package')?.click();
  }
  // A publisher's Install or Sign in is not a project's job: Retry repeats it from Settings.
  if (kind === 'publisher') void state.progressPublisher?.retry?.().catch(report);
});

$('#job-progress-x').addEventListener('click', () => $('#job-progress').close());


// The panel owns every contextual action; suppress the browser menu where no panel menu applies.
document.addEventListener('contextmenu', (event) => event.preventDefault());
}
