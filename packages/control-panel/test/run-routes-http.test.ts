import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createDispatcher, match } from '../src/platform/routes.ts';
import { createPanelRoutes, type PanelFeaturePorts } from '../src/features/index.ts';
import type { LaunchAction, RunRoutePorts } from '../src/features/run/contracts.ts';
import { launchRunAction } from '../src/features/run/launch.ts';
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
  return Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as unknown as IncomingMessage;
}

// The run ports the route table calls: each call is recorded with its arguments, and the host state is the one a running
// desk shows. A Stop moves the state to idle, so an answer shows what the Stop left.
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
    setCameras: async (enabled: boolean) => { calls.push(`setCameras ${enabled}`); },
    setView: async (flat: boolean) => { calls.push(`setView ${flat}`); },
    setFrameGovernor: async (projectId: string, runEpoch: string, enabled: boolean) => { calls.push(`setFrameGovernor ${projectId} ${runEpoch} ${enabled}`); return state; },
    setFrameGovernorTuning: async (projectId: string, runEpoch: string) => { calls.push(`setFrameGovernorTuning ${projectId} ${runEpoch}`); return state; },
    setPreviewView: () => { calls.push('setPreviewView'); },
    closePreview: async () => { calls.push('closePreview'); },
  };
  return {
    runner: runner as unknown as RunRoutePorts['runner'],
    previewProjection: () => null,
    releasePreviewProjection: () => { calls.push('releasePreviewProjection'); },
    liveHands: () => null,
    stopRun: async () => { calls.push('stopRun'); state.phase = 'idle'; },
    stopOwnedRun: async () => { calls.push('stopOwnedRun'); state.phase = 'idle'; },
    launchCore: async (p: Project, action: LaunchAction) => { calls.push(`launch ${p.id} ${action}`); return true; },
  };
}

// The projects feature is the one that normalizes a launch's id and action; the fake records what it resolved and then
// hands a preview or Run to the run ports. Other projects routes are not reached by these tests.
function dispatcherWith(calls: string[], foreign?: Array<{ pid: number }>) {
  const base = testPanelFeaturePorts();
  const run = fakeRunPorts(calls, foreign);
  const ports: PanelFeaturePorts = {
    ...base,
    run,
    projects: {
      ...base.projects,
      resolve: async (id: string, method: string, rest: string[]) => { calls.push(`resolve ${id} ${method} ${rest.join('/')}`); return { id } as Project; },
      route: async () => false,
      launchRun: async (p: Project, method: string, rest: string[], req: IncomingMessage, res: ServerResponse) => {
        calls.push(`launchRun ${p.id} ${method} ${rest.join('/')}`);
        return launchRunAction(run)(p, method, rest, req, res);
      },
    },
  };
  return createDispatcher(createPanelRoutes(ports));
}

async function call(dispatcher: ReturnType<typeof dispatcherWith>, method: string, path: string, body?: unknown) {
  const { res, reply } = fakeResponse();
  const req = request(body);
  const url = new URL(`http://127.0.0.1/api/${path}`);
  const result = await dispatcher.dispatch(method, path, { url, req, res });
  return { result, reply };
}

// What the server's discovery gate does with a route before its handler runs: a wait for a GET, a synchronization for
// anything else, and nothing for an independent read. Each call is recorded in the order the gate made it.
async function gateCalls(dispatcher: ReturnType<typeof dispatcherWith>, method: string, path: string): Promise<string[]> {
  const found = dispatcher.match(method, path);
  assert.ok(found, `${method} ${path} matches a route`);
  const calls: string[] = [];
  await dispatcher.prepare(found.route, method, {
    wait: async allowStale => { calls.push(`wait ${allowStale}`); return false; },
    synchronize: async () => { calls.push('synchronize'); },
  });
  return calls;
}

// Source: the review's decoding-parity finding. Main decoded each segment and joined them for Panel.route (so an encoded
// separator in a literal named the plain route), but matched the server's own run/state read segment by segment only.
// A route's own discovery belongs to its feature's route table, which fixtures/panel-routes.json pins, so an encoded literal
// is held to its plain form's discovery; only the separator alias has one of its own here.
test('the encoded literal segments of the run and preview routes name the route their plain form names', () => {
  const cases: Array<[string, string, string, 'plain' | 'wait']> = [
    ['GET', 'run/%73tate', 'run/state', 'plain'],
    ['POST', 'run/%73top', 'run/stop', 'plain'],
    ['POST', 'run/stop-%6Fwned', 'run/stop-owned', 'plain'],
    ['GET', 'preview/%68ands', 'preview/hands', 'plain'],
    ['POST', 'run%2Fstop', 'run/stop', 'wait'],
    ['GET', 'preview%2Fhold', 'preview/hold', 'wait'],
  ];
  const routes = createPanelRoutes({ ...testPanelFeaturePorts(), run: fakeRunPorts([]) });
  for (const [method, encoded, plain, discovery] of cases) {
    const found = match(routes, method, encoded), own = match(routes, method, plain);
    assert.ok(found, `${method} ${encoded} matches a route`);
    assert.ok(own, `${method} ${plain} matches a route`);
    assert.equal(found.route.path, plain);
    assert.equal(found.route.discovery, discovery === 'plain' ? own.route.discovery : discovery, `${method} ${encoded} discovery`);
  }
});

test('a separator inside a segment never joins two segments of a segment-only route, and the joined key keeps its empty segment', () => {
  const routes = createPanelRoutes({ ...testPanelFeaturePorts(), run: fakeRunPorts([]) });
  assert.equal(match(routes, 'GET', 'run%2Fstate'), undefined, 'the server read run/state by its plain segments only');
  assert.equal(match(routes, 'POST', 'run%2F/stop'), undefined, 'run//stop is not Stop: main joined it to a key no route had');
  assert.equal(match(routes, 'GET', 'plugins%2Fdiscovery'), undefined, 'segment-decoded routes keep their plain segments');
});

// Source: the review's plugin finding. A slash inside a Plugin parameter is that parameter, not a separator alias to a
// literal, so the route keeps its own discovery; a malformed parameter refuses the route as the old strict decode did.
test('a slash in a Plugin parameter keeps the route discovery, and a malformed parameter refuses it', () => {
  const routes = createPanelRoutes({ ...testPanelFeaturePorts(), run: fakeRunPorts([]) });
  const found = match(routes, 'GET', 'plugins/manage/missing%2Fname/icon');
  assert.ok(found, 'the icon route matches the encoded parameter');
  assert.equal(found.route.discovery, 'independent', 'a parameter with a slash does not wait for discovery');
  assert.equal(found.params.id, 'missing/name');
  assert.equal(match(routes, 'GET', 'plugins/manage/%E0/icon'), undefined, 'a malformed parameter is refused, not passed on raw');
});

// Gate order, observed through the dispatcher's own prepare step. A plain Stop bypasses discovery; an encoded separator
// alias to it waits for discovery, as main's gate did.
test('plain Stop and the run read bypass discovery, while the separator alias to Stop synchronizes like any request', async () => {
  const dispatcher = dispatcherWith([]);
  assert.deepEqual(await gateCalls(dispatcher, 'POST', 'run/stop'), []);
  assert.deepEqual(await gateCalls(dispatcher, 'GET', 'run/state'), []);
  assert.deepEqual(await gateCalls(dispatcher, 'POST', 'run%2Fstop'), ['synchronize']);
  assert.deepEqual(await gateCalls(dispatcher, 'GET', 'preview%2Fhold'), ['wait false']);
});

test('an owned Stop for another run is refused before the host is touched', async () => {
  const calls: string[] = [];
  const dispatcher = dispatcherWith(calls);
  await assert.rejects(call(dispatcher, 'POST', 'run/stop-owned', { projectId: 'desk', startedMs: 1 }), error => (error as { status?: number }).status === 409);
  assert.deepEqual(calls, []);
});

test('an owned Stop for the measured run stops it and answers with the state it left', async () => {
  const calls: string[] = [];
  const { reply } = await call(dispatcherWith(calls), 'POST', 'run/stop-owned', { projectId: 'desk', startedMs: 1700000000000 });
  assert.deepEqual(calls, ['stopOwnedRun'], 'owned Stop uses its own port, not the ordinary one');
  assert.equal(reply.status, 200);
  assert.deepEqual(reply.body, { phase: 'idle', projectId: 'desk', startedMs: 1700000000000, foreign: [] });
});

test('a plain Stop stops the run and answers with the state it left', async () => {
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

test('Cameras refuses a value that is not a boolean, and passes the boolean it was sent', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/cameras', { enabled: 1 }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
  await call(dispatcherWith(calls), 'POST', 'run/cameras', { enabled: false });
  assert.deepEqual(calls, ['setCameras false']);
});

test('a frame governor switch refuses a body with no run, and passes the run and epoch it was sent with', async () => {
  const calls: string[] = [];
  await assert.rejects(call(dispatcherWith(calls), 'POST', 'run/frame-governor', { enabled: true }), error => (error as { status?: number }).status === 400);
  assert.deepEqual(calls, []);
  await call(dispatcherWith(calls), 'POST', 'run/frame-governor', { projectId: 'desk', runEpoch: 'epoch-1', enabled: true });
  assert.deepEqual(calls, ['setFrameGovernor desk epoch-1 true']);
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

// Source: the review's project-launch finding. Projects normalizes the id and action once, then hands a preview or Run
// to Run's port; the archive prefixes are the projects router's own.
test('a launch of an archived project is resolved under its archive id, then handed to the run feature', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls), 'POST', 'projects/archive/example/run');
  assert.deepEqual(calls, ['resolve archive/example POST run', 'launchRun archive/example POST run', 'launch archive/example run']);
});

test('a launch under the workspace archive prefix is resolved under its workspace archive id', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls), 'POST', 'projects/workspace:archive/example/preview');
  assert.deepEqual(calls, ['resolve workspace:archive/example POST preview', 'launchRun workspace:archive/example POST preview', 'launch workspace:archive/example preview']);
});

// The projects router reads projects/archive/run as the archived project archive/run with no action, so it is never a
// launch of a project called archive.
test('an archive prefix with no project is resolved as that project and is never launched', async () => {
  const calls: string[] = [];
  const { result } = await call(dispatcherWith(calls), 'POST', 'projects/archive/run');
  assert.deepEqual(calls, ['resolve archive/run POST ']);
  assert.equal(result, undefined);
});

// An encoded slash before the action is one segment of the projects router's, never a second one: it is no launch.
test('an encoded slash before the action is not a launch of the project', async () => {
  const calls: string[] = [];
  await call(dispatcherWith(calls), 'POST', 'projects/archive/example/%2Frun');
  assert.deepEqual(calls.filter(line => line.startsWith('launch')), []);
});

test('closing the fullscreen preview stops through the shared owned shutdown, not the runner directly', async () => {
  const calls: string[] = [];
  const scope = { route: 'r', token: 't', session: 's', fullscreen: true };
  const run = fakeRunPorts(calls);
  (run.runner as any).closePreview = async (stop: () => Promise<void>) => { calls.push('closePreview'); await stop(); };
  const base = testPanelFeaturePorts();
  const dispatcher = createDispatcher(createPanelRoutes({ ...base, run: { ...run, previewProjection: () => scope as any } }));
  const { reply } = await call(dispatcher, 'POST', 'preview/close', { route: 'r', token: 't', session: 's' });
  assert.equal(reply.status, 200);
  assert.deepEqual(calls, ['closePreview', 'stopOwnedRun', 'releasePreviewProjection']);
});
