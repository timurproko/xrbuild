import { cursorStyleChoices } from '@app/runtime/core';
import { HttpError, readBody, readJson, sendJson } from '../../http.ts';
import { ActivityRejected } from '../../activity-log.ts';
import { defineFeature } from '../../platform/routes.ts';
import { GOVERNOR_TUNING, isGovernorTuning, type GovernorTuning } from '../../../ui/shared/models/frame-governor-tuning.ts';
import type { RunRoutePorts } from './contracts.ts';

const HANDLED = { handled: true as const };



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
  // The controls of a running app act on its host or preview and never on plugin files or services, so none waits for a plugin
  // scan: one took 1 to 5 s on a real panel, and past its 10 s deadline on a busy PC it refused the control.
  route('POST', 'preview/projection', 'independent', false, async ({ req, res }) => {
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
  route('POST', 'preview/close', 'independent', false, async ({ req, res }) => {
    const { route: scopeRoute, token, session } = await readJson<{ route?: string; token?: string; session?: string }>(req);
    const current = ports.previewProjection();
    if (!current || !current.fullscreen || scopeRoute !== current.route || token !== current.token || session !== current.session)
      throw new HttpError(409, 'fullscreen preview scope is not active');
    try { await ports.runner.closePreview(() => ports.stopOwnedRun()); }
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
  // The server read this one by its plain segments, so an encoded separator does not name it.
  { ...route('GET', 'run/state', 'independent', false, ({ res }) => {
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }), decodeLiterals: 'segments' as const },
  route('GET', 'run', 'independent', false, ({ res }) => {
    sendJson(res, 200, { state: ports.runner.state(), log: ports.runner.logLines() });
    return HANDLED;
  }),
  route('POST', 'run/pause', 'independent', false, async ({ req, res }) => {
    const body = await readJson<{ paused?: unknown }>(req);
    if (typeof body?.paused !== 'boolean') throw new HttpError(400, 'paused must be a boolean');
    try { await ports.runner.setPaused(body.paused); } catch (error) { throw new HttpError(409, (error as Error).message); }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/clear-log', 'independent', false, ({ res }) => {
    ports.runner.clearLog();
    sendJson(res, 200, { cleared: true });
    return HANDLED;
  }),
  route('POST', 'run/stop-owned', 'independent', false, async ({ req, res }) => {
    const body = await readJson<{ projectId?: unknown; startedMs?: unknown }>(req), current = ports.runner.state();
    if (!Number.isFinite(body.startedMs) || !body.projectId || body.projectId !== current.projectId || body.startedMs !== current.startedMs || current.phase === 'idle') throw new HttpError(409, 'The measured run is no longer active');
    await ports.stopOwnedRun();
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/stop', 'independent', false, async ({ res }) => {
    await ports.stopRun();
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/frame-governor', 'independent', false, async ({ req, res }) => {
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
  route('POST', 'run/cameras', 'independent', false, async ({ req, res }) => {
    const { enabled } = await readJson<{ enabled?: boolean }>(req);
    if (typeof enabled !== 'boolean') throw new HttpError(400, 'enabled must be a boolean');
    try { await ports.runner.setCameras(enabled); }
    catch (e) { throw new HttpError(409, (e as Error).message); }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/view', 'independent', false, async ({ req, res }) => {
    const { flat } = await readJson<{ flat?: boolean }>(req);
    try {
      await ports.runner.setView(flat === true);
    } catch (e) {
      throw new HttpError(409, (e as Error).message);
    }
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('POST', 'run/stop-foreign', 'independent', false, async ({ req, res }) => {
    const { pid } = await readJson<{ pid?: number }>(req);
    if (!pid || !ports.runner.state().foreign.some((f) => f.pid === pid)) throw new HttpError(400, 'not a host reported as running elsewhere');
    await ports.runner.stopForeign(pid);
    sendJson(res, 200, ports.runner.state());
    return HANDLED;
  }),
  route('GET', 'activity', 'independent', true, ({ res }) => {
    sendJson(res, 200, { entries: ports.activity.list() });
    return HANDLED;
  }),
  route('POST', 'activity', 'independent', true, async ({ req, res }) => {
    // A line is short: the body is capped well below the panel's general JSON limit.
    let body: unknown;
    try { body = JSON.parse((await readBody(req, 16384)).toString('utf8') || '{}'); } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'body is not valid JSON'); }
    try { sendJson(res, 200, { entry: ports.activity.append(body as never) }); }
    catch (error) { if (error instanceof ActivityRejected) throw new HttpError(400, error.message); throw error; }
    return HANDLED;
  }),
  route('POST', 'activity/clear', 'independent', false, ({ res }) => {
    ports.activity.clear();
    sendJson(res, 200, { cleared: true });
    return HANDLED;
  }),
], { decodeLiterals: 'joined' });
