import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { ServerResponse } from 'node:http';
import { createDispatcher, match } from '../src/platform/routes.ts';
import { createPanelRoutes, type PanelFeaturePorts } from '../src/features/index.ts';
import type { RunRoutePorts } from '../src/features/run/contracts.ts';
import type { Project } from '../src/projects.ts';
import { testPanelFeaturePorts } from './fixtures/panel-route-ports.ts';

interface Reply { status: number; body: unknown }

function fakeResponse() {
  const reply: Reply = { status: 0, body: undefined };
  const headers: Record<string, string> = {};
  const res = {
    setHeader(name: string, value: string) { headers[name] = value; },
    getHeader(name: string) { return headers[name]; },
    writeHead(status: number) { reply.status = status; return res; },
    end(data?: string) { if (data !== undefined) reply.body = JSON.parse(data); return res; },
  };
  return { res: res as unknown as ServerResponse, reply };
}

function request(body?: unknown) {
  return Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as unknown as import('node:http').IncomingMessage;
}

// The run ports the route table calls: each call is recorded, and the host state is the one a running desk shows.
function fakeRunPorts(calls: string[], foreign: Array<{ pid: number }> = []): RunRoutePorts {
  const state = { phase: 'running', projectId: 'desk', startedMs: 1700000000000, foreign: foreign as unknown[] };
  const runner = {
    busy: true,
    state: () => state,
    logLines: () => [],
    clearLog: () => { calls.push('clearLog'); },
    setPaused: async (paused: boolean) => { calls.push(`setPaused ${paused}`); },
    stop: async () => { calls.push('runner.stop'); },
    stopForeign: async (pid: number) => { calls.push(`stopForeign ${pid}`); },
    setCameras: async () => { calls.push('setCameras'); },
    setView: async () => { calls.push('setView'); },
    setFrameGovernor: async () => { calls.push('setFrameGovernor'); return state; },
    setFrameGovernorTuning: async () => { calls.push('setFrameGovernorTuning'); return state; },
    setPreviewView: () => { calls.push('setPreviewView'); },
    closePreview: async () => { calls.push('closePreview'); },
  };
  return {
    runner: runner as unknown as RunRoutePorts['runner'],
    previewProjection: () => null,
    releasePreviewProjection: () => { calls.push('releasePreviewProjection'); },
    liveHands: () => null,
    // The host reports idle once the run has stopped, so a Stop answers with the state it left.
    stopRun: async () => { calls.push('stopRun'); state.phase = 'idle'; },
    resolveProject: async (id: string, method: string, rest: string[]) => { calls.push(`resolve ${id} ${method} ${rest.join('/')}`); return { id } as Project; },
    launchProject: async (p: Project, method: string, rest: string[]) => { calls.push(`launch ${p.id} ${method} ${rest.join('/')}`); return true; },
  };
}

function dispatcherWith(calls: string[], foreign?: Array<{ pid: number }>) {
  const ports: PanelFeaturePorts = { ...testPanelFeaturePorts(), run: fakeRunPorts(calls, foreign) };
  return createDispatcher(createPanelRoutes(ports));
}

async function call(dispatcher: ReturnType<typeof dispatcherWith>, method: string, path: string, body?: unknown) {
  const { res, reply } = fakeResponse();
  const req = request(body);
  const url = new URL(`http://127.0.0.1/api/${path}`);
  const result = await dispatcher.dispatch(method, path, { url, req, res });
  return { result, reply };
}

// Source: the review's decoded-literal finding. The old Panel joined each segment after decoding it, so an encoded letter and
// an encoded separator both named the route's plain form. A separator alias is not one of the independent reads, so it
// waits for discovery as before; an encoded letter keeps the independent gate of the plain form.
test('encoded literal segments of the run and preview routes match the route their plain form names', () => {
  const cases: Array<[string, string, string, string]> = [
    ['GET', 'run/%73tate', 'run/state', 'independent'],
    ['POST', 'run/%73top', 'run/stop', 'independent'],
    ['POST', 'run/stop-%6Fwned', 'run/stop-owned', 'sync'],
    ['GET', 'preview/%68ands', 'preview/hands', 'wait'],
    ['GET', 'run%2Fstate', 'run/state', 'wait'],
    ['POST', 'run%2Fstop', 'run/stop', 'wait'],
    ['GET', 'preview%2Fhold', 'preview/hold', 'wait'],
  ];
  const routes = createPanelRoutes({ ...testPanelFeaturePorts(), run: fakeRunPorts([]) });
  for (const [method, encoded, plain, discovery] of cases) {
    const found = match(routes, method, encoded);
    assert.ok(found, `${method} ${encoded} matches a route`);
    assert.equal(found.route.path, plain);
    assert.equal(found.route.discovery, discovery);
  }
});

// Source: the review's planned-checks finding. Owned and plain Stop, and the Run controls, are checked over HTTP shape.
test('an owned Stop for another run is refused before the host is touched', async () => {
  const calls: string[] = [];
  const dispatcher = dispatcherWith(calls);
  await assert.rejects(call(dispatcher, 'POST', 'run/stop-owned', { projectId: 'desk', startedMs: 1 }), error => (error as { status?: number }).status === 409);
  assert.deepEqual(calls, []);
});

test('an owned Stop for the measured run stops it and answers with the state it left', async () => {
  const calls: string[] = [];
  const { reply } = await call(dispatcherWith(calls), 'POST', 'run/stop-owned', { projectId: 'desk', startedMs: 1700000000000 });
  assert.deepEqual(calls, ['stopRun']);
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { phase: 'idle', projectId: 'desk', startedMs: 1700000000000, foreign: [] });
});

test('a plain Stop stops the run without waiting for the owned check', async () => {
  const calls: string[] = [];
  const { reply } = await call(dispatcherWith(calls), 'POST', 'run/stop');
  assert.deepEqual(calls, ['stopRun']);
  assert.equal((reply.body as { phase: string }).phase, 'idle');
});

test('Pause refuses a value that is not a boolean and leaves the host alone', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/pause', { paused: 'yes' }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
});

test('Pause passes a boolean to the host and answers with its state', async () => {
  const calls: string[] = [];
  const { reply } = await call(dispatcherWith(calls), 'POST', 'run/pause', { paused: true });
  assert.deepEqual(calls, ['setPaused true']);
  assert.equal((reply.body as { phase: string }).phase, 'running');
});

test('Clear Log clears the host log and answers cleared', async () => {
  const calls: string[] = [];
  const { reply } = await call(dispatcherWith(calls), 'POST', 'run/clear-log');
  assert.deepEqual(calls, ['clearLog']);
  assert.deepEqual(reply.body, { cleared: true });
});

test('Cameras refuses a value that is not a boolean and passes a boolean to the host', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/cameras', { enabled: 1 }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
  await call(dispatcherWith(calls), 'POST', 'run/cameras', { enabled: true });
  assert.deepEqual(calls, ['setCameras']);
});

test('a frame governor change refuses a body with no run, and passes a switch to the host', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/frame-governor', { enabled: true }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
  await call(dispatcherWith(calls), 'POST', 'run/frame-governor', { projectId: 'desk', runEpoch: 'epoch-1', enabled: true });
  assert.deepEqual(calls, ['setFrameGovernor']);
});

test('a foreign Stop refuses a pid that is not reported as running elsewhere', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/stop-foreign', { pid: 4242 }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
});

test('a foreign Stop stops the reported pid', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls, [{ pid: 4242 }]), 'POST', 'run/stop-foreign', { pid: 4242 });
  assert.deepEqual(calls, ['stopForeign 4242']);
});

test('an encoded state read answers from the run ports', async () => {
  const { reply } = await call(dispatcherWith([]), 'GET', 'run/%73tate');
  assert.equal(reply.status, 200);
  assert.equal((reply.body as { projectId: string }).projectId, 'desk');
});

// Source: the review's project-launch finding. The run table registers the browser preview and Run under the projects
// router's prefixes, looking the project up through the projects feature before the launch core runs.
test('a launch of an archived project looks it up under its archive id, then reaches the launch core', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls), 'POST', 'projects/archive/example/run');
  assert.deepEqual(calls, ['resolve archive/example POST run', 'launch archive/example POST run']);
});

test('a launch under the workspace archive prefix looks the project up under its workspace archive id', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls), 'POST', 'projects/workspace:archive/example/preview');
  assert.deepEqual(calls, ['resolve workspace:archive/example POST preview', 'launch workspace:archive/example POST preview']);
});

// The projects router reads projects/archive/run as the archived project archive/run with no action, so it is never a
// launch of a project called archive.
test('an archive prefix with no project is resolved as that project, never launched', async () => {
  const calls: string[] = [];
  const result = await call(dispatcherWith(calls), 'POST', 'projects/archive/run');
  assert.deepEqual(calls, ['resolve archive/run POST ']);
  assert.equal(result.result, undefined);
});
