import { api, report, settingsWriter, renderSettingsStatus } from '../api.js';
import { reserveJobProgress, followStartedJobInPlace } from '../../console/rebuild-dialog.ts';
import { state } from '../core.js';
import { renderDetail } from '../workflow.js';
import { renderRun } from '../host-run.js';
import { renderJobsSoon } from '../debug.js';
import { loadRun } from '../loading.js';
import { isRestartingResponse } from '../../shell/navigation.js';
import { isPanelNetworkError } from '../../../shared/models/panel-availability.ts';
import { toast } from '../../../design-system/enhancers/toast.js';
import { preparationStepText } from '../../../shared/models/job-lines.ts';
import { previewProjectionChannel, legacyPreviewProjectionChannel } from '../run-params.js';

export const previewPath = (p) => `/preview/${p.id.split('/').map(encodeURIComponent).join('/')}/`;

export const previewTokenKey = (p) => `panel.previewToken.${p.id}`;

export function signalPreviewProjection(p, flat) {
  const route = previewPath(p), projection = flat ? 'orthographic' : 'perspective';
  previewProjectionChannel?.postMessage({ route, projection });
  legacyPreviewProjectionChannel?.postMessage({ route, projection });
  const token = sessionStorage.getItem(previewTokenKey(p));
  if (token) void api('POST', '/api/preview/projection', { route, token, projection }).catch(report);
}

export async function startManagedRun(p, mode, flat, request, { headset = false } = {}) {
  const progress = reserveJobProgress();
  while (settingsWriter.entry(p.id)?.running) await settingsWriter.entry(p.id).running;
  if (settingsWriter.entry(p.id)?.error) { renderSettingsStatus(); return; }
  const previousRun = state.run;
  const startedMs = Date.now();
  // `headset` lets Output show that it waits for the headset from the first frame, instead of being locked as a saved setting.
  state.run = { projectId: p.id, mode, flat, phase: 'starting', startedMs, ...(headset ? { headsetStart: true } : {}) };
  // A new run starts from blank meters, as the run event does: the ended run's last status line said it drew frames.
  state.status = null; state.statsSince = null;
  renderDetail(true);
  renderRun();
  try {
    const started = await request();
    if (started?.kind === 'run' || started?.kind === 'preview-run') {
      const done = await followStartedJobInPlace(location.origin, started, {
        progress,
        quiet: true,
        onRetry: () => startManagedRun(p, mode, flat, request, { headset }),
        onJob(job) {
          state.jobs.set(job.id, job); renderJobsSoon();
          const run = state.run;
          if (run?.phase !== 'starting' || run.projectId !== p.id || run.startedMs !== startedMs) return;
          const step = preparationStepText(job);
          if (run.step !== step) { state.run = { ...run, step }; renderRun(); }
        },
      });
      if (done?.state !== 'done') {
        state.run = previousRun; renderRun(); renderDetail(); return;
      }
    }
    await loadRun();
    renderDetail();
  } catch (error) {
    if (error?.message === 'Headset Run stopped') {
      await loadRun(); renderDetail(); return;
    }
    state.run = previousRun;
    renderRun();
    renderDetail();
    if (progress.hasOtherProgress && !isRestartingResponse(error) && !isPanelNetworkError(error)) {
      toast({ id: 'run-start-failed', title: 'Run could not start', message: error?.message ?? String(error), tone: 'warn' });
      return;
    }
    throw error;
  }
}

export async function stopManagedRun() {
  const previousRun = state.run;
  if (!previousRun || previousRun.phase === 'idle' || previousRun.phase === 'stopping') return;
  state.run = { ...previousRun, phase: 'stopping' };
  renderDetail(true);
  renderRun();
  try {
    await api('POST', '/api/run/stop');
    if (previousRun.projectId) sessionStorage.removeItem(`panel.previewToken.${previousRun.projectId}`);
    await loadRun();
    renderDetail();
  } catch (error) {
    state.run = previousRun;
    renderRun();
    renderDetail();
    throw error;
  }
}

/**
 * vscode:// link to a workspace file. The browser hands it to VS Code itself, which then comes to the
 * front (a window opened by the background panel server would stay behind the browser).
 */
export function vscodeLink(workspaceRelative) {
  const root = (state.repo ?? '').replace(/\\/g, '/');
  return `vscode://file/${root}/${workspaceRelative}`.replace(/ /g, '%20');
}
