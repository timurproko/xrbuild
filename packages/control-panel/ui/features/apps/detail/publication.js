import { state, projectUrl, $ } from '../core.js';
import { ask, settingsWriter, api, withRunReceipt, report } from '../api.js';
import { loadProjects, reloadProjectsInBackground, allProjects, servicesWait, componentsPending, quietJobs } from '../loading.js';
import { renderDetail, saveSettings, showFieldErrors } from '../workflow.js';
import { versionFieldProblem } from '../../../shared/models/package-version.ts';
import { publishedVersions, closeMenu, placeMenu } from '../menus.js';
import { toast, closeToast } from '../../../design-system/enhancers/toast.js';
import { jobFailureMessage } from '../../../shared/models/job-lines.ts';
import { showProgressDialog, progressKind, renderProgressDialog } from '../header.js';
import { renderJobsSoon, itemTitle } from '../debug.js';
import { renderProjects } from '../projects-list.js';
import { ApiError } from '../../../shared/panel-api-error.js';
import { ago } from '../../../shared/panel-format.js';
import { field, selected } from './project-basics.js';
import { reportedPublicationFailures, platformFlow } from '../detail.js';

/**
 * Package build, through the packager plugin of the project's platform. Without one (no plugin for the
 * platform, or a standalone app) the package action is omitted.
 */
export function publisherDisplayName(item) {
  // An unconfigured destination has only a placeholder origin: name it and say what is missing instead.
  if (item.configured === false) return `${item.label ?? item.name} (not configured)`;
  try { return new URL(item.origin).hostname || item.label || item.name; }
  catch { return item.label ?? item.name; }
}

export const publicationKey = (projectId, publisher) => `${projectId}\n${publisher}`;

export function activePublicationJob(projectId) {
  return [...state.jobs.values()].filter((job) => job.kind === 'publication' && job.projectId === projectId
    && (job.state === 'queued' || job.state === 'running'))
    .sort((a, b) => Number(b.state === 'running') - Number(a.state === 'running') || a.id - b.id)[0] ?? null;
}

export function effectivePublicationStatus(p, publisher, status) {
  const key = publicationKey(p.id, publisher);
  const override = state.publicationOverrides.get(key);
  if (!override) return status;
  if (status?.state === override.status.state) {
    state.publicationOverrides.delete(key);
    return status;
  }
  if (Date.now() >= override.expiresMs) {
    state.publicationOverrides.delete(key);
    return status;
  }
  return override.status;
}

/** Accessible names of running publication operations; explicit so Update and Make live never read as Publish. */
// Publish covers new versions (publish, update); making an existing version live again reads Activate.
export const OPERATION_LABELS = { publish: 'Publishing…', update: 'Publishing…', activate: 'Activating…', 'delete-release': 'Deleting…', unpublish: 'Unpublishing…' };

export const ACTION_LABELS = { publish: 'Publish', update: 'Publish', activate: 'Activate', 'delete-release': 'Delete', unpublish: 'Unpublish' };

/** Before a new version goes out, say what is built, where it goes and what it replaces. Legacy publishers skip this. */
export async function confirmNewVersion(p, request) {
  const releases = releasesOf(p);
  if (!releases) return true;
  const publisher = p.manifest?.publication?.publisher ?? '';
  const status = effectivePublicationStatus(p, publisher, p.publicationDestinations?.[publisher]?.status ?? p.publication?.status);
  const destination = status?.deployedUrl ?? status?.selectedUrl ?? '';
  // The title carries the version; the sentence says what happens and where, the address on its own line.
  return !!(await ask({ title: `Publish ${request.version} version?`, message: `${p.manifest.name} will be built from your current source at`, address: destination, ok: 'Publish' }));
}

/**
 * Publish, Update and Retry: the typed Next version is saved first, the release list is read afresh, then the question.
 * So a person meets "the release list changed" only when something else really changed it in between.
 */
/**
 * The app as the publisher holds it now: its pending settings are saved, its status and release list are read afresh, and
 * the projects are reloaded. Every release decision (Publish, Activate, Delete) is asked about on this, never on what the
 * page showed before, so a list that changed meanwhile (another publish, an unpublish) is not refused as stale.
 */
export async function freshProject(p) {
  await settingsSaved(p.id);
  await api('POST', `${projectUrl(p.id)}/publication-refresh`, {}).catch(() => {});
  await loadProjects();
  return allProjects().find((project) => project.id === p.id) ?? p;
}

async function settingsSaved(id) {
  while (settingsWriter.entry(id)?.running) await settingsWriter.entry(id).running;
}

export async function publishFromPage(p, operation) {
  if (state.preparingPublication.has(p.id)) return;
  const form = $('#build-settings'), typed = form?.querySelector('[name="publication.version"]')?.value.trim() ?? '';
  const draft = !p.manifest.publication?.publisher && form ? new FormData(form) : null;
  // The click answers at once: the button spins and stays disabled until the question opens or the attempt ends.
  state.preparingPublication.add(p.id);
  renderDetail(true);
  let current;
  try {
    if (draft) await saveSettings(p, draft, 'publication.publisher');
    current = await freshProject(p);
  } finally { state.preparingPublication.delete(p.id); renderDetail(true); }
  // A restored tab only previews the default. Do not send a publish request unless the server saved that destination.
  if (draft && (current.manifest.publication?.publisher !== draft.get('publication.publisher')
    || !(current.publicationStandalone ?? current.publication)?.available)) return;
  const request = releaseRequest(current, typed);
  const problem = request ? versionFieldProblem(request.version, { kind: 'publication', published: publishedVersions(current) }) : null;
  if (problem) {
    const field = $('#build-settings [name="publication.version"]');
    if (field && typed) field.value = typed;
    showFieldErrors({ 'publication.version': problem });
    return;
  }
  if (await confirmNewVersion(current, request)) await startPublicationJob(current, operation, request);
}

export const releaseLabel = (release) => release?.version ?? 'Legacy (unversioned)';

export const releasesOf = (p) => { const info = p.publicationStandalone ?? p.publication; return info?.releases?.supported ? info.releases : null; };

/**
 * Release history as shown: a verified job result marks the live release until the publisher's catalog
 * converges. Only the publisher's catalog can clear it; local intent never labels a release Live.
 */
export function effectiveReleases(p, publisher, releases) {
  if (!releases?.supported) return null;
  const key = publicationKey(p.id, publisher);
  const override = state.releaseOverrides.get(key);
  const catalog = withoutDeletedRelease(key, releases.catalog);
  if (!override) return catalog;
  if (Date.now() >= override.expiresMs || (catalog && catalog.liveReleaseId === override.liveReleaseId)) {
    state.releaseOverrides.delete(key);
    return catalog;
  }
  const list = [...(catalog?.releases ?? [])];
  if (override.release && !list.some((r) => r.releaseId === override.release.releaseId)) list.push(override.release);
  return { revision: catalog?.revision ?? null, releases: list, requestedReleaseId: override.liveReleaseId, liveReleaseId: override.liveReleaseId, legacyLive: false };
}

/** A release deleted a moment ago is gone from the list at once, while the publisher's catalog still lists it. */
export function withoutDeletedRelease(key, catalog) {
  const deleted = state.deletedReleases.get(key);
  if (!deleted) return catalog;
  if (Date.now() >= deleted.expiresMs || !catalog?.releases.some((release) => release.releaseId === deleted.releaseId)) {
    state.deletedReleases.delete(key);
    return catalog;
  }
  return { ...catalog, releases: catalog.releases.filter((release) => release.releaseId !== deleted.releaseId) };
}

/** The version and catalog revision a Publish/Update request is validated against. */
export function releaseRequest(p, typed = $('#build-settings [name="publication.version"]')?.value ?? '') {
  const releases = releasesOf(p);
  if (!releases) return undefined;
  return { version: String(typed).trim() || releases.nextVersion, expectedRevision: releases.catalog?.revision ?? null };
}

/**
 * The view of a running publication job. The release an Activate or Delete works on stays with it (the job's events can
 * arrive before its start request answers), so the row and Live version keep showing that version.
 */
export function setPublicationJobView(projectId, jobId, publication, status, target = publication?.publisher) {
  const earlier = state.publicationJobViews.get(projectId);
  const releaseId = earlier && (earlier.jobId === jobId || earlier.jobId === null) ? earlier.releaseId ?? null : null;
  state.publicationJobViews.set(projectId, { jobId, publication: structuredClone(publication), status, releaseId, target });
}

/**
 * What a running publication job shows: the form keeps the app's own publication, and the job works on its target
 * publisher, which for an unpublish from a Live row may be another one than the form selects.
 */
export function publicationJobTarget(job, manifestPublication) {
  const publication = job?.publication ?? manifestPublication;
  if (job?.operation === 'unpublish' && manifestPublication && publication?.publisher !== manifestPublication.publisher)
    return { publication: manifestPublication, target: publication?.publisher };
  return { publication, target: publication?.publisher };
}

/**
 * A refused Activate, Delete or Unpublish says why, once, as an error toast for that attempt (Publish and Update end in
 * their job dialog). The next attempt on the app closes it, so an old failure never stays on the form.
 */
export const PUBLICATION_FAILURE_TITLES = { activate: 'Not activated', 'delete-release': 'Not deleted', unpublish: 'Not unpublished' };

export function reportPublicationFailure(job) {
  const title = PUBLICATION_FAILURE_TITLES[job?.operation];
  if (!title || reportedPublicationFailures.has(job.id)) return;
  reportedPublicationFailures.add(job.id);
  toast({ id: `publication-failure-${job.projectId}`, title, message: jobFailureMessage(job), tone: 'err',
    action: { label: 'Show log', onClick: () => document.xrbConsole?.showJob(job.id) } });
}

export async function startPublicationJob(p, operation, body) {
  closeToast(`publication-failure-${p.id}`);
  const publication = structuredClone(p.manifest.publication);
  // An unpublish names its publisher (a Live row's), which may not be the one the form selects; the form stays as it is.
  const target = operation === 'unpublish' && typeof body?.publisher === 'string' ? body.publisher : publication?.publisher;
  const view = { jobId: null, publication, status: p.publication?.status ?? null, releaseId: typeof body?.releaseId === 'string' ? body.releaseId : null, target };
  state.publicationJobViews.set(p.id, view);
  const route = operation === 'update' ? 'publish' : operation;
  try {
    if (operation === 'publish' || operation === 'update') {
      // publishFromPage has just read the app afresh and the panel checks the Run settings receipt this request carries,
      // so only saves begun since are waited for; another fresh read would wait for every reload started meanwhile.
      await platformFlow.settled(p.id);
      await settingsSaved(p.id);
      if (settingsWriter.entry(p.id)?.error) throw settingsWriter.entry(p.id).error;
    }
    const send = (extra = {}) => api('POST', `${projectUrl(p.id)}/${route}`, operation === 'unpublish' ? { confirm: true, publisher: target } : { ...body, ...extra });
    // Publish and Update use the Run settings shown; the other operations change what is live as it is.
    const job = await (operation === 'publish' || operation === 'update' ? withRunReceipt(p.id, (receipt) => send({ receipt })) : send());
    view.jobId = job.id;
    const shown = state.publicationJobViews.get(p.id);
    if (shown && shown !== view && shown.jobId === job.id) shown.releaseId ??= view.releaseId;
    // Publish and Update follow their job in the job dialog until it ends, unless components were out of date: that job
    // shows its step on the button and opens the dialog only if it fails.
    const quiet = componentsPending(p);
    if (quiet) quietJobs.add(job.id);
    if (operation === 'publish' || operation === 'update') state.publishRetryOperation = operation;
    if ((operation === 'publish' || operation === 'update') && !$('#job-progress').open && !quiet) showProgressDialog('publish', job);
    else if ($('#job-progress').open && progressKind === 'publish' && state.progressJobId === null) { state.progressJobId = job.id; renderProgressDialog(); }
    // SSE can finish a fast operation before its HTTP start response arrives.
    const streamed = state.jobs.get(job.id);
    const accepted = ['done', 'failed', 'cancelled'].includes(streamed?.state) || (streamed?.state === 'running' && job.state === 'queued') ? streamed : job;
    state.jobs.set(job.id, { ...accepted, lines: streamed?.lines ?? [] });
    if (accepted.state === 'done' && streamed?.state !== 'done') finishPublicationJob(accepted);
    if (accepted.state === 'failed' && streamed?.state !== 'failed') reportPublicationFailure(accepted);
    if (accepted.state === 'failed' && state.publicationJobViews.get(p.id) === view) state.publicationJobViews.delete(p.id);
    renderJobsSoon();
    renderProjects();
    renderDetail();
    return job;
  } catch (error) {
    if (state.publicationJobViews.get(p.id) === view) state.publicationJobViews.delete(p.id);
    const details = error instanceof ApiError ? error.data?.details : null;
    // Version problems belong under the Next version field; a moved catalog is shown, then history is refreshed.
    const versionError = details?.errors?.find((item) => item.field === 'publication.version');
    if (versionError) {
      // The field's own sentence (what to choose), not the refusal.
      showFieldErrors({ 'publication.version': versionError.message });
      return null;
    }
    if (details?.stale === 'release-catalog' || details?.alreadyLive) {
      await loadProjects();
      // Said as what happened and what to do, not as the server's refusal.
      await ask({ title: details.alreadyLive ? 'Already live' : 'Release list updated',
        message: details.alreadyLive ? `${error.message}. Choose another version to make it live.` : 'The release list changed while this page was open. Check the live and next version, then try again.', closeOnly: true });
      return null;
    }
    throw error;
  }
}

export function finishPublicationJob(job) {
  const p = allProjects().find((project) => project.id === job.projectId);
  const jobView = state.publicationJobViews.get(job.projectId);
  const publication = jobView?.publication ?? p?.manifest?.publication;
  const publisher = jobView?.target ?? publicationJobTarget(job, p?.manifest?.publication).target ?? publication?.publisher;
  if (!p || !publisher || !OPERATION_LABELS[job.operation]) return;
  const key = publicationKey(p.id, publisher);
  if (job.operation === 'delete-release') {
    // Deleting a retained release changes history only: the deleted version leaves Live version at once (until the
    // catalog no longer lists it), the inspection ends, and the catalog is read again.
    const releaseId = jobView?.releaseId ?? state.releaseSelection.get(key);
    if (releaseId) state.deletedReleases.set(key, { releaseId, expiresMs: Date.now() + 5000 });
    state.releaseSelection.delete(key);
    renderProjects();
    if (selected()?.id === p.id) renderDetail(true);
    for (const delay of [350, 1000, 2000]) setTimeout(() => reloadProjectsInBackground().catch(report), delay);
    setTimeout(() => { if (state.publicationJobViews.get(p.id) === jobView) state.publicationJobViews.delete(p.id); reloadProjectsInBackground().catch(report); }, 2500);
    return;
  }
  // An activated version is live now: the inspection ends with it.
  if (job.operation === 'activate') state.releaseSelection.delete(key);
  const current = (publisher === p.manifest?.publication?.publisher ? p.publication?.status : null) ?? p.publicationDestinations?.[publisher]?.status ?? null;
  const url = current?.deployedUrl ?? current?.selectedUrl;
  const published = job.operation !== 'unpublish';
  const status = { ...current, state: published ? 'published' : 'unpublished', selectedUrl: url,
    deployedUrl: published ? url : undefined, error: undefined };
  const override = { status, expiresMs: Date.now() + 5000 };
  state.publicationOverrides.set(key, override);
  const result = job.result && typeof job.result === 'object' ? job.result : null;
  const releaseOverride = releasesOf(p) ? {
    liveReleaseId: published && typeof result?.releaseId === 'string' ? result.releaseId : null,
    release: published && typeof result?.releaseId === 'string' ? { releaseId: result.releaseId, version: result.version ?? null, digest: '', createdMs: Date.now() } : null,
    expiresMs: Date.now() + 5000,
  } : null;
  if (releaseOverride) state.releaseOverrides.set(key, releaseOverride);
  renderProjects();
  if (selected()?.id === p.id) renderDetail(true);
  for (const delay of [350, 1000, 2000]) setTimeout(() => reloadProjectsInBackground().catch(report), delay);
  setTimeout(() => {
    if (state.publicationOverrides.get(key) === override) state.publicationOverrides.delete(key);
    if (state.releaseOverrides.get(key) === releaseOverride) state.releaseOverrides.delete(key);
    if (state.publicationJobViews.get(p.id) === jobView) state.publicationJobViews.delete(p.id);
    reloadProjectsInBackground().catch(report);
  }, 5000);
}

/** Every destination of the app that is live (or deployed but unreachable), selected publisher first. */
export function publishedDestinations(p) {
  const info = p.publicationStandalone ?? p.publication;
  const selected = p.manifest?.publication?.publisher ?? '';
  const names = [...new Set([selected, ...(info?.publishers ?? []).map((item) => item.name)])].filter(Boolean);
  return names.map((name) => {
    const raw = p.publicationDestinations?.[name]?.status ?? (name === selected ? p.publication?.status : null);
    const status = effectivePublicationStatus(p, name, raw);
    const url = status?.deployedUrl ?? status?.selectedUrl;
    if (!url || (status?.state !== 'published' && status?.state !== 'failed')) return null;
    const item = info?.publishers?.find((entry) => entry.name === name);
    return { name, label: item ? publisherDisplayName(item) : name, url, reachable: status.state === 'published', error: status.error };
  }).filter(Boolean);
}

/**
 * The Publish tab's Live section: every publisher where the app is published now, whatever publisher the form above
 * selects, in the Builds list's look. Each row names the publisher, the version live there and how long ago it was
 * published, links the address (new tab), and says whether it is served right now, with the reason when it is not.
 * Null when the app is published nowhere, as Builds is hidden when there is no build.
 */
export function liveRows(p) {
  const destinations = publishedDestinations(p);
  if (!destinations.length) return null;
  const selected = p.manifest?.publication?.publisher ?? '';
  const catalog = effectiveReleases(p, selected, releasesOf(p));
  const selectedLive = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) ?? null : null;
  // An unpublish started from a row: that row is busy (its button disabled, the spinner after it) until it resolves.
  const job = activePublicationJob(p.id), view = state.publicationJobViews.get(p.id);
  const unpublishing = job?.operation === 'unpublish' ? view?.target ?? publicationJobTarget(job, p.manifest?.publication).target ?? selected : null;
  // Unpublishing needs the publisher: while the plugin services are away the row stays, its button disabled.
  const locked = !!job || state.savingPublication.has(p.id) || !!servicesWait(p);
  return destinations.map(({ name, label, url, reachable, error }) => {
    const destination = p.publicationDestinations?.[name];
    // The selected publisher's version follows its release list as the form shows it; another one's comes with its status.
    const version = name === selected && selectedLive ? selectedLive.version : destination?.liveVersion ?? null;
    const publishedMs = (destination?.status ?? (name === selected ? p.publication?.status : null))?.publishedMs;
    const reason = error ?? 'The published app is not reachable';
    // The row's edge bar alone says whether it is served: green, or the warning tone with the reason as the row's tooltip
    // (and on its address, for the keyboard). The address shows without its scheme; the full URL is in its link and tooltip.
    return {
      publisher: name, label, url, host: url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''), tone: reachable ? 'ok' : 'warn',
      tooltip: reachable ? '' : `Not served right now. ${reason}`,
      linkTooltip: reachable ? url : `${url}\nNot served right now. ${reason}`,
      tail: itemTitle(version, publishedMs ? ago(publishedMs) : ''), busy: unpublishing === name, locked,
    };
  });
}

/**
 * A retained version's own menu, from the Live version field or an entry of its open list: Open… (its archive in a
 * new tab) and Delete (after confirmation; not the live or the requested version, nor while a publication job runs).
 */
let releaseMenuTarget = null;
/** The release menu's open target; the menu itself keeps it here so the page can restore focus on close. */
export const currentReleaseMenuTarget = () => releaseMenuTarget;

export function openReleaseMenu(p, releaseId, at, focusBack = null, fromKeyboard = false) {
  const catalog = effectiveReleases(p, p.manifest?.publication?.publisher ?? '', releasesOf(p));
  const release = releaseId ? catalog?.releases.find((item) => item.releaseId === releaseId) : null;
  if (!release) return false;
  const menu = $('#release-menu'), open = menu.querySelector('[data-act="open-release"]'), remove = menu.querySelector('[data-act="delete-release"]');
  const live = releaseId === catalog.liveReleaseId, requested = releaseId === catalog.requestedReleaseId;
  // Open… is a link (the panel opens no window by script); a version without an archive address has none.
  open.href = release.url || '#';
  open.hidden = !release.url;
  remove.disabled = live || requested || !!activePublicationJob(p.id);
  if (live) remove.dataset.tooltip = 'This version is live; activate another one or unpublish first';
  else if (requested) remove.dataset.tooltip = 'This version is the requested deployment; activate another one or unpublish first';
  else delete remove.dataset.tooltip;
  closeMenu();
  releaseMenuTarget = { p, releaseId, focusBack };
  placeMenu(menu, at.x, at.y);
  if (fromKeyboard) menu.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  return true;
}

/** An entry of the open Live version list has its version's menu too: right-click, or the context-menu key or Shift+F10. */
export function liveListEntry(target) {
  const option = target?.closest?.('.dropdown-list [role="option"]'), select = $('#build-settings [name="publication.live"]');
  if (!option || !select || select.closest('.dropdown')?.querySelector('.dropdown-btn')?.getAttribute('aria-expanded') !== 'true') return null;
  // The field is the shared input-backed dropdown: an entry's index is its place in the owner's data-options.
  return { option, releaseId: (select.closest('.dropdown')?.dataset.options ?? '').split('|')[Number(option.dataset.i)] ?? '' };
}

export async function deleteRelease(p, releaseId) {
  const q = await freshProject(p);
  const publisher = q.manifest?.publication?.publisher ?? '';
  const catalog = effectiveReleases(q, publisher, releasesOf(q));
  const target = catalog?.releases.find((release) => release.releaseId === releaseId);
  if (!target || releaseId === catalog?.liveReleaseId || releaseId === catalog?.requestedReleaseId) { renderDetail(true); return; }
  const label = releaseLabel(target);
  const publisherLabel = (q.publicationStandalone ?? q.publication)?.publishers?.find((item) => item.name === publisher)?.label ?? publisher;
  const yes = await ask({ title: `Delete ${label}${target.version ? ' version' : ''}?`, message: `The saved ${label} build of ${q.manifest.name} is removed from ${publisherLabel} and can no longer be activated or opened. The live app is not changed.`, ok: 'Delete', danger: true });
  if (!yes) return;
  await startPublicationJob(q, 'delete-release', { releaseId, expectedRevision: catalog?.revision ?? null, confirm: true });
}
