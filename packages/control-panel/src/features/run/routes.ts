import { cursorStyleChoices } from '@app/runtime/core';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { defineFeature } from '../../platform/routes.ts';
import { GOVERNOR_TUNING, isGovernorTuning, type GovernorTuning } from '../../../ui/shared/models/frame-governor-tuning.ts';
import type { RunRoutePorts } from './contracts.ts';

const HANDLED = { handled: true as const };

// A project's browser preview and Run are POSTs under the projects router's own prefixes and lookup. The prefix
// normalization is the projects router's: an archive prefix takes the next segment as the project id.
const PROJECT_LAUNCHES = ['preview', 'run'] as const;
const PROJECT_PREFIXES = [undefined, 'archive', 'bundled:archive', 'workspace:archive'] as const;
const ARCHIVE_PREFIX = /^(?:bundled:|workspace:)?archive$/;


export const run = defineFeature<RunRoutePorts>('run', (ports, route) => [
  route('GET', 'preview/hands', 'wait', false, ({ req, res }) => {
    const q = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams, current = ports.previewProjection(), live = ports.liveHands();
    if (!current || !live || !ports.runner.busy || q.get('route') !== current.route || q.get('token') !== current.token || q.get('session') !== current.session || q.get('project') !== current.projectId)
      throw new HttpError(404, 'Hands preview scope is not active');
    if (q.get('ack') === String(live.envelope.sequence) && q.get('revision') === live.envelope.revision) {
      let correction; try { const raw = q.get('correction'); if (raw && raw.length <= 2048) correction = JSON.parse(raw); } catch { /* Invalid evidence cannot acknowledge correction. */ }
      live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision, ...(correction ? { correction } : {}) });
    }
    res.setHeader('cache-control', 'no-store'); sendJson(res, 200, live.envelope);
    return HANDLED;
  }),
  route('GET', 'preview/hold', 'wait', false, ({ req, res }) => {
    const query = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams, current = ports.previewProjection();
    if (!current || !ports.runner.busy || query.get('token') !== current.token || query.get('session') !== current.session) throw new HttpError(404, 'The preview is not waiting');
    res.setHeader('cache-control', 'no-store'); sendJson(res, 200, { href: current.release ?? null });
    return HANDLED;
  }),
  route('GET', 'preview/projection', 'wait', false, ({ req, res }) => {
    const query = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams;
    const current = ports.previewProjection();
    if (!current || query.get('route') !== current.route || query.get('token') !== current.token) throw new HttpError(404, 'preview projection scope is not active');
    sendJson(res, 200, { route: current.route, projection: current.projection });
    return HANDLED;
  }),
  route('POST', 'preview/projection', 'sync', false, async ({ req, res }) => {
    const { route: scopeRoute, token, projection } = await readJson<{ route?: string; token?: string; projection?: string }>(req);
    const current = ports.previewProjection();
    if (!current || scopeRoute !== current.route || token !== current.token) throw new HttpError(409, 'preview projection scope is not active');
    if (projection !== 'perspective' && projection !== 'orthographic') throw new HttpError(400, 'preview projection is invalid');
    try { ports.runner.setPreviewView(projection === 'orthographic'); }
    catch (error) { throw new HttpError(409, (error as Error).message); }
    current.projection = projection;
    sendJson(res, 200, { route: scopeRoute, projection });
    return HANDLED;
  }),
  route('POST', 'preview/close', 'sync', false, async ({ req, res }) => {
    const { route: scopeRoute, token, session } = await readJson<{ route?: string; token?: string; session?: string }>(req);
    const current = ports.previewProjection();
    if (!current || !current.fullscreen || scopeRoute !== current.route || token !== current.token || session !== current.session)
      throw new HttpError(409, 'fullscreen preview scope is not active');
    try { await ports.runner.closePreview(); }
    catch (error) { throw new HttpError(409, (error as Error).message); }
    ports.releasePreviewProjection(current);
    sendJson(res, 200, { closed: true });
    return HANDLED;
  }),
  // The runtime's cursor styles with their names, for an app's Runtime > Cursor.
  route('GET', 'cursor-styles', 'independent', false, ({ res }) => {
    sendJson(res, 200, cursorStyleChoices());
    return HANDLED;
  }),
  route('GET', 'run/state', 'independent', false, ({ res }) => {
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('GET', 'run', 'independent', false, ({ res }) => {
    sendJson(res, 200, { state: ports.runner.state(), log: ports.runner.logLines() });
    return HANDLED;
  }),
  route('POST', 'run/pause', 'sync', false, async ({ req, res }) => {
    const body = await readJson<{ paused?: unknown }>(req);
    if (typeof body?.paused !== 'boolean') throw new HttpError(400, 'paused must be a boolean');
    try { await ports.runner.setPaused(body.paused); } catch (error) { throw new HttpError(409, (error as Error).message); }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/clear-log', 'sync', false, ({ res }) => {
    ports.runner.clearLog();
    sendJson(res, 200, { cleared: true });
    return HANDLED;
  }),
  route('POST', 'run/stop-owned', 'sync', false, async ({ req, res }) => {
    const body = await readJson<{ projectId?: unknown; startedMs?: unknown }>(req), current = ports.runner.state();
    if (!Number.isFinite(body.startedMs) || !body.projectId || body.projectId !== current.projectId || body.startedMs !== current.startedMs || current.phase === 'idle') throw new HttpError(409, 'The measured run is no longer active');
    await ports.stopRun();
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/stop', 'independent', false, async ({ res }) => {
    await ports.stopRun();
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/frame-governor', 'sync', false, async ({ req, res }) => {
    // Either the switch (`enabled`) or every stepper's value (`tuning`), for the run that drew the control.
    const body = await readJson<{ projectId?: unknown; runEpoch?: unknown; enabled?: unknown; tuning?: Record<string, unknown> }>(req);
    const tuning = body?.tuning && typeof body.tuning === 'object' && !Array.isArray(body.tuning)
      && Object.keys(body.tuning).length === GOVERNOR_TUNING.length && GOVERNOR_TUNING.every(setting => isGovernorTuning(setting, body.tuning![setting.key]))
      ? body.tuning as GovernorTuning : null;
    if (typeof body?.projectId !== 'string' || typeof body.runEpoch !== 'string' || (typeof body.enabled === 'boolean') === (body.tuning !== undefined)
      || (body.tuning !== undefined && !tuning))
      throw new HttpError(400, 'Sync render with tracking needs the running project, run epoch and a boolean or every stepper value');
    try { sendJson(res, 200, tuning ? await ports.runner.setFrameGovernorTuning(body.projectId, body.runEpoch, tuning) : await ports.runner.setFrameGovernor(body.projectId, body.runEpoch, body.enabled as boolean)); }
    catch (error) { throw new HttpError(409, (error as Error).message); }
    return HANDLED;
  }),
  route('POST', 'run/cameras', 'sync', false, async ({ req, res }) => {
    const { enabled } = await readJson<{ enabled?: boolean }>(req);
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be a boolean');
    try { await ports.runner.setCameras(enabled); }
    catch (e) { throw new HttpError(409, (e as Error).message); }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/view', 'sync', false, async ({ req, res }) => {
    const { flat } = await readJson<{ flat?: boolean }>(req);
    try {
      await ports.runner.setView(flat === true);
    } catch (e) {
      throw new HttpError(409, (e as Error).message);
    }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  ...PROJECT_LAUNCHES.flatMap(action => PROJECT_PREFIXES.map(prefix => {
    const path = prefix ? `projects/${prefix}/:project/${action}` : `projects/:project/${action}`;
    return route('POST', path, 'sync', false, async ({ method, params, req, res }) => {
      const id = prefix ? `${prefix}/${params.project ?? ''}` : params.project ?? '';
      // projects/archive/run names the archived project archive/run with no action, as the projects router resolves it:
      // it is never a launch of a project called archive, and the route then answers as an unhandled request.
      if (!prefix && ARCHIVE_PREFIX.test(id)) { await ports.resolveProject(`${id}/${action}`, method, []); return undefined; }
      const project = await ports.resolveProject(id, method, [action]);
      return await ports.launchProject(project, method, [action], req, res) ? HANDLED : undefined;
    });
  })),
  route('POST', 'run/stop-foreign', 'sync', false, async ({ req, res }) => {
    const { pid } = await readJson<{ pid?: number }>(req);
    if (!pid || !ports.runner.state().foreign.some((f) => f.pid === pid)) throw new HttpError(400, 'not a host reported as running elsewhere');
    await ports.runner.stopForeign(pid);
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
], { decodeLiterals: true });
