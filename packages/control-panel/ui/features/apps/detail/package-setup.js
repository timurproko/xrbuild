import { state, projectUrl } from '../core.js';
import { nextPublicationVersion, bumpPackageVersion } from '../../../shared/models/package-version.js';
import { defaultProjectSlug } from '../../../shared/models/project-workflow.js';
import { ago } from '../../../shared/panel-format.js';
import { action, api, report } from '../api.js';
import { renderDetail } from '../workflow.js';
import { servicesWait, quietJobs } from '../loading.js';
import { preparationStepText } from '../../../shared/job-lines.js';
import { handBuildReason } from '../../../shared/models/hand-package-support.js';
import { packageEmbedded, packagePublicationReady } from '../../../shared/models/package-embed.js';
import { publisherDisplayName, effectivePublicationStatus, activePublicationJob, releasesOf, effectiveReleases, ACTION_LABELS, releaseLabel, publicationKey } from './publication.js';
import { dropdownModel, textModel } from './platform-slots.js';
import { packageSetupSettledStatus, packageSetupSettled, platformFlow, actionPills, actionPillTimers, handPresetStatus } from '../detail.js';
import { selected } from './project-basics.js';
import { appInputs, appHandPresetId, refreshHandPresetStatus } from './hand-adjust.js';
import { isHeadset } from './run-overrides.js';

/**
 * An action that needs the plugin services while they are away (loading.js servicesWait): it keeps its name, disabled,
 * and says on hover when it is back. The reason is on the button and on its group: a browser that sends a disabled
 * button no hover shows the group's, and one that does would otherwise show the button's longer accessible name.
 */
export function waitingAction({ id, label }) {
  const reason = 'Refreshing';
  const named = `${label}: ${reason}`;
  return { guard: { attribute: 'data-services-wait', tooltip: reason, ariaLabel: named },
    button: { id, label, disabled: true, tooltip: reason, ariaLabel: named } };
}

/** The Publish tab: its fields and its action, as the model the React card draws. Null for anything but an app. */
export function publicationModel(p) {
  // Publication is a WebXR deployment workflow, independent of the package target selected above.
  if (p.manifest?.kind !== 'app') return null;
  const pub = p.manifest.publication ?? {};
  const info = p.publicationStandalone ?? p.publication ?? { publishers: [], status: null };
  const publisherNames = info.publishers.map((item) => item.name);
  const publisherLabels = Object.fromEntries(info.publishers.map((item) => [item.name, publisherDisplayName(item)]));
  // Each destination's live state marks its option: green when published, amber when deployed but not reachable.
  const publisherMarks = Object.fromEntries(publisherNames.map((name) => {
    const destination = effectivePublicationStatus(p, name, p.publicationDestinations?.[name]?.status ?? null);
    // Amber too for a destination that cannot publish yet (signed out, prerequisite missing or incomplete).
    const unconfigured = info.publishers.find((item) => item.name === name)?.configured === false;
    return [name, unconfigured ? 'warn' : destination?.state === 'published' ? 'ok' : destination?.state === 'failed' ? 'warn' : null];
  }).filter(([, mark]) => mark));
  const defaultPublisher = pub.publisher ? null : info.publishers[0];
  const selectedPublisher = pub.publisher || defaultPublisher?.name || '';
  const status = effectivePublicationStatus(p, selectedPublisher, p.publicationDestinations?.[selectedPublisher]?.status ?? info.status);
  // 'failed' from a publisher's status: published (it has a record), but the site does not serve it. Still published:
  // the action is Unpublish, and the note says why it is not reachable.
  const published = status?.state === 'published' || status?.state === 'failed';
  const publicationJob = activePublicationJob(p.id);
  const remoteOperation = status?.state === 'pending' ? String(status.operation ?? '').toLowerCase() : '';
  const operation = publicationJob?.operation ?? (remoteOperation.includes('unpublish') ? 'unpublish' : remoteOperation.includes('activat') ? 'activate' : remoteOperation.includes('delet') ? 'delete-release' : status?.state === 'pending' ? 'publish' : null);
  const pending = !!publicationJob || status?.state === 'pending';
  const checking = !pending && status?.state === 'checking';
  // Release-capable publishers: Publish, then Update in place; legacy publishers Publish again. Unpublishing is the
  // Live list's row button, so the form has no Unpublish. Legacy publishers get no version controls or history.
  const releases = releasesOf(p);
  const versioned = !!releases && !!selectedPublisher && info.available;
  const catalog = versioned ? effectiveReleases(p, selectedPublisher, releases) : null;
  // The row keeps the buttons it had when the work started; the busy one keeps its label, and a spinner follows the row.
  const actionName = published && versioned ? 'update' : 'publish';
  const busyOperation = pending ? (operation ?? 'publish') : null;
  const savingDestination = state.savingPublication.has(p.id);
  const hasBuild = p.manifest.scripts?.build || p.entryExists;
  // The server availability describes the saved choice. An unsaved default can be checked against the listed destination.
  const canPublishDefault = defaultPublisher?.configured === true && hasBuild;
  const canPublish = !!selectedPublisher && info.available ? hasBuild : canPublishDefault;
  const retainedVersions = catalog?.releases.map((release) => release.version) ?? [];
  const nextVersion = versioned ? nextPublicationVersion(pub.versions?.[selectedPublisher], retainedVersions) : '';
  const versionValid = !versioned || !!bumpPackageVersion(nextVersion, 'patch');
  const locked = pending || checking || savingDestination;
  const actionEnabled = !savingDestination && !checking && (actionName === 'publish' || actionName === 'update' ? canPublish && versionValid : !!selectedPublisher && info.available);
  // The button keeps its name while the publisher is checked: disabled, with the spinner after it saying Checking…
  const preparing = state.preparingPublication.has(p.id);
  const primaryBusy = preparing || checking || busyOperation === 'publish' || busyOperation === 'update';
  const actionButton = { id: `act-${actionName}`, label: ACTION_LABELS[actionName], disabled: !(!pending && !preparing && actionEnabled), busy: primaryBusy };
  // A running publication shows only as the disabled button and the status bar's spinner label, never a spinner here.
  const spinner = checking ? 'Checking…' : preparing ? 'Preparing…' : pending ? quietStep(p.id, 'publication') : null;
  // A status problem is a state of the publisher, not a failed action: a calm note saying why and what to do. A failed
  // publish, activation or deletion is reported by its own job (its dialog), never here, so it never outlives that attempt.
  const statusTitle = status?.state === 'unavailable' ? 'Publisher unavailable' : status?.state === 'failed' ? 'Not served right now' : 'Publisher status';
  const failure = status?.error && !pending ? { tone: 'error', title: statusTitle, message: status.error, status: true } : null;
  const selectedItem = info.publishers.find((item) => item.name === selectedPublisher);
  const configure = selectedItem?.configured === false ? { tone: 'warn', title: 'Publisher not configured', message: selectedItem.configurationProblem ?? info.reason ?? 'This publisher is not configured',
    configureHref: selectedItem.settingsModule ? `/settings/?module=${encodeURIComponent(selectedItem.settingsModule)}` : null } : null;
  const selectedSlug = published && typeof status?.deployedSlug === 'string'
    ? status.deployedSlug
    : typeof pub.slug === 'string' ? pub.slug : defaultProjectSlug(p.id);
  // Next version is a draft: editing it (or Patch/Minor/Major from its context menu) deploys nothing. Live version
  // comes only from verified status. Publish/Update sits below the fields.
  const live = catalog?.liveReleaseId ? catalog.releases.find((release) => release.releaseId === catalog.liveReleaseId) : null;
  const liveLabel = !versioned ? ''
    : published && live ? releaseLabel(live)
    : published && (catalog?.legacyLive || !catalog) ? 'Legacy (unversioned)'
    : published ? 'Not verified yet'
    : 'Not live';
  // Live version lists every retained release, newest first, with the verified live one marked and selected;
  // choosing another one asks to make it live. Without history it is a read-only label (legacy, not live).
  const retained = [...(catalog?.releases ?? [])].sort((a, b) => b.createdMs - a.createdMs || releaseLabel(b).localeCompare(releaseLabel(a)));
  const releaseMarks = Object.fromEntries(retained.map((release) => [release.releaseId,
    release.releaseId === catalog?.liveReleaseId ? 'ok' : release.releaseId === catalog?.requestedReleaseId ? 'warn' : null]).filter(([, mark]) => mark));
  // A retained release chosen in Live version is inspected first: Activate deploys it. Its menu opens its archive or
  // deletes it from history; the live and the requested-but-unverified release cannot be deleted.
  // While Activate or Delete works, the version it works on stays chosen, so the row and Live version stay as they were.
  const jobRelease = pending && (busyOperation === 'activate' || busyOperation === 'delete-release') ? state.publicationJobViews.get(p.id)?.releaseId ?? null : null;
  const selection = jobRelease ?? state.releaseSelection.get(publicationKey(p.id, selectedPublisher));
  const inspected = selection && selection !== (catalog?.liveReleaseId ?? null) ? retained.find((release) => release.releaseId === selection) ?? null : null;
  // The action row is Publish with the live version chosen and Activate with an older one; Open… and Delete are that
  // version's own menu (right-click, or the context-menu key or Shift+F10), Unpublish is the Live list's row button.
  const inspectAction = inspected && (!pending || jobRelease) ? { id: 'act-make-live', label: 'Activate', disabled: locked || !info.available, busy: busyOperation === 'activate' } : null;
  // Publishing, activating and the release list need the publisher: they wait for it with the form drawn as last known.
  const wait = servicesWait(p);
  const versions = versioned ? {
    live: retained.length
      // While nothing is live, "Not live" stays a permanent first entry so an inspection can be ended again.
      ? { select: dropdownModel('Live version', 'publication.live', inspected?.releaseId ?? live?.releaseId ?? '', { options: [...(published ? [] : ['']), ...retained.map((release) => release.releaseId)],
        optionLabels: Object.fromEntries(retained.map((release) => [release.releaseId, releaseLabel(release)])),
        optionDetails: Object.fromEntries(retained.map((release) => [release.releaseId, ago(release.createdMs)])),
        marks: releaseMarks, raw: true, defaultLabel: liveLabel, disabled: locked || !info.available || !!wait, busyLabel: wait ? 'Refreshing' : null }) }
      : { text: liveLabel },
    next: textModel('Next version', 'publication.version', nextVersion, { autocomplete: 'off', className: 'version', disabled: locked || !!inspected }),
  } : null;
  return {
    // The action row holds Publish/Update, or Activate while a retained release is inspected.
    action: wait ? waitingAction(inspectAction ?? actionButton) : { button: inspectAction ?? actionButton, spinner },
    publication: {
      publisher: dropdownModel('Publisher', 'publication.publisher', selectedPublisher, { options: publisherNames, optionLabels: publisherLabels, marks: publisherMarks, defaultLabel: 'No publishers installed', raw: true, disabled: pending || checking || !publisherNames.length }),
      slug: textModel('App slug', 'publication.slug', selectedSlug, { autocomplete: 'off', disabled: pending || checking || !publisherNames.length, readonly: published }),
      versions, result: configure ?? failure, historyError: releases?.error ?? null,
    },
  };
}

export const setupKey = (p) => `${p.id}\n${p.packaging.platform}`;

export async function refreshPackageSetup(p) {
  const key = setupKey(p);
  const request = {};
  state.packageSetupChecks.set(key, request);
  state.packageSetup.set(key, { state: 'checking' });
  let status;
  // While a rebuild or restart reloads plugin services the answer is "changing": keep checking instead of failing.
  for (let attempt = 0; ; attempt++) {
    try { status = await api('GET', `${projectUrl(p.id)}/package/setup-status`); break; }
    catch (e) {
      const transient = /plugin services are (changing|refreshing)/i.test(e.message) || e.status === 503;
      if (transient && attempt < 60 && state.packageSetupChecks.get(key) === request) { await new Promise(resolve => setTimeout(resolve, 1000)); continue; }
      // A failed check keeps the last known answer rather than a red message.
      status = packageSetupSettledStatus.get(key) ?? { state: 'checking' };
      // Never leave Setup/Build waiting on a failed check: ask again shortly.
      setTimeout(() => { if (state.packageSetupChecks.get(key) === request) { state.packageSetup.delete(key); renderDetail(); } }, 2000);
      break;
    }
  }
  if (state.packageSetupChecks.get(key) !== request) return null;
  state.packageSetup.set(key, status);
  if (status?.state && status.state !== 'checking') {
    // Tools belong to the packager, not the project: one answer labels every app's button for that platform.
    packageSetupSettled.set(p.packaging.platform, status.state);
    // Remembered across reloads, so a ready packager shows Build (not Setup) while it is checked again.
    try { localStorage.setItem('panel.packageSetupSettled', JSON.stringify(Object.fromEntries(packageSetupSettled))); } catch {}
  }
  if (status?.steps?.length) packageSetupSettledStatus.set(key, status);
  if (selected()?.id === p.id && selected()?.packaging?.platform === p.packaging.platform) renderDetail();
  return status;
}

export function packageSetupStatus(p) {
  if (!p.packaging?.setupSupported) return { state: 'ready' };
  if (platformFlow.saving(p.id)) return { state: 'checking' };
  const key = setupKey(p);
  if (!state.packageSetup.has(key)) void refreshPackageSetup(p).catch(report);
  return state.packageSetup.get(key);
}

let actionPillObserver = null;

export function restoreActionPills() {
  const now = performance.now();
  for (const [id, pill] of actionPills) {
    if (pill.until && now >= pill.until) { actionPills.delete(id); continue; }
    const button = document.getElementById(id);
    if (button?.parentElement && !button.parentElement.querySelector(':scope > .ds-action-pill.is-shown')) showActionStatus(button, pill.text, pill.ok, pill.until ? Math.max(1, pill.until - now) : 0);
  }
  if (!actionPills.size) { actionPillObserver?.disconnect(); actionPillObserver = null; }
}

export function showActionStatus(button, text, ok = true, hideAfterMs = 0) {
  const host = button.parentElement;
  if (!host) return;
  host.classList.add('ds-action-pill-host');
  let pill = host.querySelector(':scope > .ds-action-pill');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'state neutral ds-action-pill';
    pill.setAttribute('role', 'status'); pill.setAttribute('aria-live', 'polite');
    host.append(pill);
  }
  const box = button.getBoundingClientRect(), hostBox = host.getBoundingClientRect();
  pill.style.left = `${box.left - hostBox.left - 6}px`; pill.style.top = `${box.top - hostBox.top + box.height / 2}px`;
  pill.textContent = text;
  pill.classList.toggle('neutral', ok); pill.classList.toggle('err', !ok);
  pill.classList.add('is-shown');
  clearTimeout(actionPillTimers.get(host));
  const entry = { text, ok, until: hideAfterMs ? performance.now() + hideAfterMs : 0 };
  if (button.id) {
    actionPills.set(button.id, entry);
    if (!actionPillObserver) (actionPillObserver = new MutationObserver(restoreActionPills)).observe(document.body, { childList: true, subtree: true });
  }
  if (hideAfterMs) actionPillTimers.set(host, setTimeout(() => {
    pill.classList.remove('is-shown');
    if (actionPills.get(button.id) === entry) actionPills.delete(button.id);
  }, hideAfterMs));
}

/** How long "Opening" stays after the press: the new window takes focus, so the label outlasts it before fading. */
export const OPENING_HOLD_MS = 3000;

/** Asks the panel to open a folder or file in the shell, confirming the press with "Opening". */
export async function openWithStatus(button, request, { silent = false } = {}) {
  if (silent) return request();
  const pressed = performance.now();
  showActionStatus(button, 'Opening');
  try { await request(); showActionStatus(button, 'Opening', true, Math.max(1, OPENING_HOLD_MS - (performance.now() - pressed))); }
  catch (error) { showActionStatus(button, 'Could not open', false, 2500); throw error; }
}

/** This app's package build is queued or running (Build stays disabled until it ends). */
export const PUBLICATION_NEEDED = 'Publish the app first, or check Embedded to include it in the package.';

/** The step a Build or Publish started over out-of-date components is on, for its control's spinner; null when it opened a dialog. */
export function quietStep(projectId, kind) {
  const job = [...state.jobs.values()].find((j) => j.kind === kind && j.projectId === projectId && quietJobs.has(j.id) && (j.state === 'queued' || j.state === 'running'));
  return job ? preparationStepText(job) : null;
}

export const packageBuildActive = (projectId) => [...state.jobs.values()].some((j) => j.kind === 'package' && j.projectId === projectId && (j.state === 'queued' || j.state === 'running'));

/**
 * The Build tab's action row and the lines under the package fields, through the packager plugin of the project's
 * platform. Without one (no plugin for the platform, or a standalone app) there is no package action.
 */
export function packageModel(p) {
  const pk = p.packaging, none = { action: null, details: { errors: [], publicationText: null } };
  // Building needs the packager: Build waits for the plugin services, the rest of the tab drawn as last known.
  const wait = servicesWait(p);
  if (!pk?.available) return wait ? { ...none, action: waitingAction({ id: 'act-package', label: 'Build' }) } : none;
  const usesHands = appInputs(p.manifest).includes('hand') && !isHeadset(p.manifest);
  const preset = appHandPresetId(p, p.manifest);
  if (usesHands) refreshHandPresetStatus(preset);
  const handReason = handBuildReason({ usesHands, support: handPresetStatus.get(preset)?.value?.packageSupport });
  if (handReason) return { ...none, action: {
    guard: { attribute: 'data-build-hand-guard', tooltip: handReason, ariaLabel: `Build unavailable: ${handReason}` },
    button: { id: 'act-package', label: 'Build', disabled: true, ariaLabel: `Build: ${handReason}` },
  } };
  // Not an error: the disabled Build says on hover what makes it available (a disabled button gets no hover itself).
  // A published-only platform (Headset) has no Embed choice: it always needs the app's live publication.
  const publicationNeeded = pk.publishedOnly ? `Publish this app before building for ${state.plugins?.packagerLabels?.[pk.packager] ?? pk.packager}.` : PUBLICATION_NEEDED;
  const needsPublication = (pk.publishedOnly || !packageEmbedded(p.manifest, pk.platform)) && !packagePublicationReady(p);
  if (wait) return { action: waitingAction({ id: 'act-package', label: 'Build' }), details: { errors: [], publicationText: needsPublication && pk.publishedOnly ? publicationNeeded : null } };
  if (needsPublication) return {
    action: {
      guard: { attribute: 'data-package-publication', tooltip: publicationNeeded, ariaLabel: `Build unavailable: ${publicationNeeded}` },
      button: { id: 'act-package', label: 'Build', disabled: true, ariaLabel: `Build: ${publicationNeeded}` },
    },
    // Published-only: the same sentence again below Build as a warning row, since the tooltip alone is easy to miss.
    details: { errors: [], publicationText: pk.publishedOnly ? publicationNeeded : null },
  };
  const setup = packageSetupStatus(p);
  const setupNeeded = setup.state === 'setup-required' || setup.state === 'unavailable';
  const busy = [...state.jobs.values()].some((j) => j.kind === 'packager-setup' && j.state === 'running');
  // A packager last known ready stays pressable while it is checked again (after a platform switch or plugin change):
  // the press opens the build dialog at once and the build waits for that check. Only this app's own build disables it.
  const checking = setup.state === 'checking', settled = packageSetupSettled.get(p.packaging.platform);
  const recheckingReady = checking && settled === 'ready';
  // So does Setup for a packager last known to need setup, when its checklist is remembered: the press opens the
  // checklist at once from those steps, and the checklist updates when the check lands.
  const recheckingSetup = checking && settled === 'setup-required' && !!packageSetupSettledStatus.get(setupKey(p))?.steps?.length;
  const label = state.plugins?.packagerLabels?.[p.packaging.packager] ?? p.packaging.packager;
  // A check with nothing pressable yet: the button keeps its own name, disabled, with why on hover and the shared
  // spinner after it. Setup unless this platform was last known ready (then Build). No hint line: it would only repeat it.
  if (checking && !recheckingReady && !recheckingSetup) {
    const tipText = `Checking the ${label} tools. Setup or Build is ready when the check is done.`;
    return { ...none, action: {
      guard: { attribute: 'data-package-setup-checking', tooltip: tipText, ariaLabel: tipText, busyGroup: true },
      button: { id: 'act-package-setup', label: settled === 'ready' ? 'Build' : 'Setup', disabled: true, busy: true },
      spinner: 'Checking…',
    } };
  }
  const building = packageBuildActive(p.id);
  // A press disables Build at once, before the build's own state arrives.
  const disabled = busy || building || state.buildPressing === p.id || (!setupNeeded && !recheckingSetup && !!pk.errors.length);
  // A setup step the user can take is advice on the Setup button, not an error; only an unavailable packager shows red.
  const reason = setup.reason && setup.state !== 'setup-required' ? [setup.reason] : [];
  const isSetup = !recheckingReady && (setupNeeded || recheckingSetup);
  const working = isSetup ? busy : building;
  // Busy: Setup while its tools install, Build while this app builds; the button only stays disabled, and the status bar's
  // spinner label shows the running job.
  return {
    action: {
      button: { id: `act-${setupNeeded || recheckingSetup ? 'package-setup' : 'package'}`, label: isSetup ? 'Setup' : 'Build', disabled, busy: working,
        tooltip: setup.reason && setup.state === 'setup-required' ? setup.reason : undefined },
      spinner: building ? quietStep(p.id, 'package') : null,
    },
    details: { errors: [...reason, ...pk.errors.map((e) => e.message)], publicationText: null },
  };
}
