import { api, settingsWriter } from '../api.js';
import { projectUrl, state } from '../core.js';
import { ApiError } from '../../../shared/panel-api-error.js';
import { platformFlow, selected } from '../detail.js';
import { allProjects, loadProjects } from '../loading.js';
import { packageEmbedded, withPackageEmbed } from '../../../shared/models/package-embed.js';
import { platformChoiceManifest, renderDetail } from './card.js';

export async function rebasePlatformChoice(p, choice) {
  let conflict = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await api('GET', projectUrl(p.id));
    const { next } = platformChoiceManifest(p, latest.manifest, choice);
    try {
      return await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest: next, mtimeMs: latest.manifestMtimeMs, revision: latest.manifestRevision });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || error.data?.details?.needsConfirm) throw error;
      conflict = error;
    }
  }
  throw conflict;
}

/** Embed as shown: a choice made during a platform save wins until it is written after that save. */
/** Save the Embed choice for a platform, after any platform save of the same app, onto its saved manifest. */
export async function saveEmbed(p, platform, checked) {
  let project = p;
  if (platformFlow.saving(p.id)) {
    // A platform save writes the whole manifest. Keep the choice shown, and write it onto the saved result.
    const queued = state.queuedEmbed = { projectId: p.id, platform, checked };
    await platformFlow.settled(p.id);
    if (state.queuedEmbed !== queued) return;
    project = allProjects().find((candidate) => candidate.id === p.id);
    if (!project?.manifest || packageEmbedded(project.manifest, platform) === checked) {
      state.queuedEmbed = null;
      if (selected()?.id === p.id) renderDetail(true);
      return;
    }
  }
  const previous = project.manifest;
  const next = withPackageEmbed(previous, platform, checked);
  const saving = settingsWriter.enqueue(project.id, previous, next);
  // Every copy of the project the page holds shows the choice, so no redraw while it saves shows the earlier one.
  for (const list of [state.projects, state.archived]) for (const copy of list) if (copy.id === project.id) copy.manifest = settingsWriter.overlay(project.id, copy.manifest);
  project.manifest = settingsWriter.overlay(project.id, previous);
  state.queuedEmbed = null;
  renderDetail(true);
  await saving;
  await loadProjects();
}

export const embedSaving = (p, key = 'embed') => state.embedSaving?.projectId === p.id && state.embedSaving.platform === p.packaging?.platform && state.embedSaving.key === key;

/** Save one package choice for the platform after any platform save of the same app, onto every copy the page holds. */
export async function savePackageChoice(p, change) {
  await platformFlow.settled(p.id);
  const project = allProjects().find((candidate) => candidate.id === p.id) ?? p;
  const previous = project.manifest, next = change(previous);
  const saving = settingsWriter.enqueue(project.id, previous, next);
  for (const list of [state.projects, state.archived]) for (const copy of list) if (copy.id === project.id) copy.manifest = settingsWriter.overlay(project.id, copy.manifest);
  renderDetail(true);
  await saving;
  await loadProjects();
}

export const shownPackageEmbed = (p, manifest) => state.queuedEmbed?.projectId === p.id && state.queuedEmbed.platform === p.packaging.platform
  ? state.queuedEmbed.checked : packageEmbedded(manifest, p.packaging.platform);

export async function rebasePublicationSettings(p, desired, confirm = []) {
  let conflict = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await api('GET', projectUrl(p.id));
    const current = latest.manifest.publication;
    if (current?.publisher === desired.publisher && current.slug === desired.slug && JSON.stringify(current.versions ?? {}) === JSON.stringify(desired.versions ?? {})) return latest;
    const routes = { ...current?.routes, ...desired.routes };
    if (current?.publisher && typeof current.slug === 'string') routes[current.publisher] = current.slug;
    routes[desired.publisher] = desired.slug;
    const manifest = {
      ...latest.manifest,
      publication: { ...desired, id: current?.id ?? desired.id, routes },
    };
    try {
      return await api('PUT', `${projectUrl(p.id)}/manifest`, { manifest, mtimeMs: latest.manifestMtimeMs, revision: latest.manifestRevision, ...(confirm.length ? { confirm } : {}) });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409 || error.data?.details?.needsConfirm) throw error;
      conflict = error;
    }
  }
  throw conflict;
}
