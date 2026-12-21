import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { automaticDevLaunch, defaultDevSnapshotRoot, devWorkspaceSource } from '@xr-build/dev-panel';
import { selectedTarget } from '@xr-build/panel-bootstrap';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { readSnapshotSelection } from '../src/dev-snapshot-layout.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'dev-launch' });
  const main = path.join(root, 'main'), core = path.join(root, 'task'), source = path.join(main, '.xrbuild');
  const metadata = path.join(main, '.git/worktrees/task');
  await fs.mkdir(metadata, { recursive: true });
  await fs.writeFile(path.join(metadata, 'commondir'), '../..');
  await fs.mkdir(path.join(source, '.git'), { recursive: true });
  await fs.mkdir(core);
  await fs.writeFile(path.join(core, '.git'), `gitdir: ${metadata}\n`);
  return { root, main, core, source };
}

test('linked fresh developer launches choose the main workspace as read-only snapshot source, including absolute local paths', async t => {
  const f = await fixture(t), env = { XRB_PANEL_PORT: '6192' };
  for (const workspace of ['.xrbuild', path.join(f.core, '.xrbuild')]) {
    const args = [`--workspace=${workspace}`, '--shortcut-launch=repository'];
    const launch = automaticDevLaunch(f.core, args, env)!;
    assert.equal(launch.source, f.source);
    assert.equal(launch.root, defaultDevSnapshotRoot(f.core));
    assert.equal(launch.workspace, path.join(launch.root, 'workspace'));
    assert.equal(launch.port, 6192);
    const target = selectedTarget(f.core, args, env);
    assert.equal(target.workspace, launch.workspace, 'shortcut and server agree before starting');
    assert.equal(target.projects, launch.workspace);
    assert.equal(target.port, launch.port);
    assert.equal(automaticDevLaunch(f.core, [`--workspace=${target.workspace}`, `--projects=${target.projects}`], env)?.source, f.source, 'bootstrap continuation delegates once');
    assert.equal(automaticDevLaunch(f.core, args, { ...env, XRB_DEV_SNAPSHOT: launch.root }), null, 'snapshot child never recurses');
  }
  await assert.rejects(fs.access(path.join(f.core, '.xrbuild')), 'selection creates nothing');
});

test('source precedence is explicit CLI, configured source, then main checkout; independent fresh checkouts need configuration', async t => {
  const f = await fixture(t), configured = path.join(f.root, 'configured');
  assert.equal(devWorkspaceSource(f.core, { env: {} }), f.source);
  assert.equal(devWorkspaceSource(f.core, { env: { XRB_DEV_SOURCE: configured } }), configured);
  assert.equal(devWorkspaceSource(f.core, { source: f.source, env: { XRB_DEV_SOURCE: configured } }), f.source);
  const fresh = path.join(f.root, 'fresh'); await fs.mkdir(fresh);
  assert.throws(() => automaticDevLaunch(fresh, ['--workspace=.xrbuild'], {}), /XRB_DEV_SOURCE.*--from/);
  assert.equal(automaticDevLaunch(fresh, ['--workspace=.xrbuild'], { XRB_DEV_SOURCE: configured })?.source, configured);
  assert.equal(automaticDevLaunch(fresh, ['--workspace=.xrbuild'], { XRB_DEV_SOURCE: configured })?.port, 5192);
});

test('user mode, independent explicit workspaces and owned private clones keep normal launch semantics', async t => {
  const f = await fixture(t);
  for (const args of [[], ['--auto-workspace'], ['--workspace=independent'], ['--workspace=.xrbuild', '--shortcut-launch=user']])
    assert.equal(automaticDevLaunch(f.core, args, {}), null);
  assert.throws(() => automaticDevLaunch(f.core, ['--workspace=.xrbuild', '--projects=elsewhere'], {}), /copied workspace/);
  await fs.mkdir(path.join(f.core, '.xrbuild/.git'), { recursive: true });
  assert.equal(automaticDevLaunch(f.core, ['--workspace=.xrbuild'], {}), null);
  assert.equal(automaticDevLaunch(f.main, ['--workspace=.xrbuild'], {}), null);
});

test('development server replacements stay hidden on Windows and keep inherited log streams', async () => {
  const launcher = await fs.readFile(path.join(REPO, 'tools/dev-panel/dev-panel.mjs'), 'utf8');
  assert.match(launcher, /spawn\(process\.execPath, childArgs, \{[^}]*stdio: 'inherit'[^}]*windowsHide: true[^}]*detached: false/);
  const jobs = await fs.readFile(path.join(REPO, 'packages/control-panel/src/jobs.ts'), 'utf8');
  assert.match(jobs, /spawn\(cmd, args, \{[^}]*detached: process\.platform !== 'win32', windowsHide: true/);
});

test('snapshot launcher provisions before serving, keeps source unchanged and retains the wrapper across Restart', { timeout: 60000 }, async t => {
  const f = await fixture(t), home = path.join(f.root, 'home'); await fs.mkdir(home);
  const plugin = path.join(f.source, 'plugins/fixture'); await fs.mkdir(path.join(plugin, 'bin'), { recursive: true });
  const manifest = JSON.stringify({ title: 'Fixture input', type: 'input', version: '0.1.0' });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), manifest);
  await fs.writeFile(path.join(plugin, 'bin/provider.dll'), 'not executed');
  const prefs = JSON.stringify({ disabled: [], settings: { fixture: { value: 7 } } });
  await fs.writeFile(path.join(f.source, 'xrb-plugins.json'), prefs);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const serverFile = path.join(f.core, 'packages/control-panel/src/server.ts'); await fs.mkdir(path.dirname(serverFile), { recursive: true });
  await fs.writeFile(serverFile, `import {createServer} from ${JSON.stringify(new URL('../src/server.ts', import.meta.url).href)};
    const s=createServer({repo:${JSON.stringify(f.core)},workspace:process.env.XRB_HOME,port:Number(process.env.XRB_PANEL_PORT),developerMode:true,devSnapshot:true});
    s.server.listen(s.port,'127.0.0.1');s.panel.onRestart=()=>void s.close().then(()=>process.exit(75));s.panel.onQuit=()=>void s.close().then(()=>process.exit(0));`);
  // Managed leftovers the launcher collects only after its own child is ready: an orphan whose recorded checkout is gone,
  // a legacy backup of this group, and an unattributable group that must stay.
  const managed = path.dirname(defaultDevSnapshotRoot(f.core, home)), current = defaultDevSnapshotRoot(f.core, home);
  const orphan = path.join(managed, 'gone-0000000b'), unknown = path.join(managed, 'unknown-0000000c');
  const legacyBackup = `${current}.backup-1-0000aaaa`;
  for (const dir of [path.join(orphan, 'workspace'), legacyBackup, path.join(unknown, 'workspace')]) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(legacyBackup, 'snapshot.json'), JSON.stringify({ version: 1, signingFileIsolation: 1, worktree: await fs.realpath(f.core) }));
  await fs.writeFile(path.join(orphan, 'snapshot.json'), JSON.stringify({ version: 1, signingFileIsolation: 1, worktree: path.join(f.root, 'removed-checkout') }));
  await fs.writeFile(path.join(unknown, 'snapshot.json'), JSON.stringify({ version: 1, signingFileIsolation: 1 }));
  const entry = path.join(f.core, 'launch.mjs');
  await fs.writeFile(entry, `import {launchDevelopment} from ${JSON.stringify(new URL('../../../tools/dev-panel/dev-panel.mjs', import.meta.url).href)};await launchDevelopment([],{core:${JSON.stringify(f.core)}});`);
  const child = spawn(process.execPath, [entry], {
    cwd: f.core, windowsHide: true, detached: process.platform !== 'win32',
    env: { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'AppData/Local'), XRB_HOME: path.join(home, '.xrbuild'), XRB_DEV_SNAPSHOT: '', XRB_DEV_SOURCE: f.source, XRB_PANEL_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; }); child.stderr.on('data', chunk => { output += chunk; });
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', reject); });
  void exited.catch(() => {});
  const exitsWithin = async (ms: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([exited.then(() => true), new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), ms); })]); }
    finally { clearTimeout(timer); }
  };
  const deadline = (ms: number) => AbortSignal.any([t.signal, AbortSignal.timeout(ms)]);
  const ping = async () => fetch(origin + '/api/ping', { signal: deadline(1000) }).then(r => r.json()).catch(() => null);
  const wait = async (previous?: string) => {
    for (let i = 0; i < 250 && !t.signal.aborted; i++) {
      const p = await ping(); if (p?.app === 'xrb-control-panel' && p.instanceId !== previous) return p;
      if (child.exitCode !== null) assert.fail(output);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail(output);
  };
  try {
    const first = await wait(), selection = readSnapshotSelection(current);
    assert.ok(selection?.current.startsWith(path.basename(current) + '.g-'));
    const generation = path.join(managed, selection.current), snapshot = path.join(generation, 'workspace');
    assert.equal(first.workspace, snapshot); assert.equal(first.projects, snapshot);
    assert.notEqual(first.pid, child.pid, 'the original entry owns the development wrapper, not the panel child');
    assert.equal(await fs.readFile(path.join(snapshot, 'plugins/fixture/xrb-plugin.json'), 'utf8'), manifest);
    const binaryBefore = await fs.stat(path.join(snapshot, 'plugins/fixture/bin/provider.dll'));
    const receiptBefore = await fs.stat(path.join(path.dirname(snapshot), 'snapshot.json'));
    await fs.writeFile(path.join(snapshot, 'xrb-plugins.json'), JSON.stringify({ disabled: ['fixture'] }));
    const response = await fetch(origin + '/api/restart', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}', signal: deadline(10_000) });
    assert.equal(response.status, 200);
    const next = await wait(first.instanceId);
    assert.equal(next.workspace, snapshot);
    assert.equal((await fs.stat(path.join(snapshot, 'plugins/fixture/bin/provider.dll'))).ino, binaryBefore.ino, 'restart does not recopy native payloads');
    assert.equal((await fs.stat(path.join(path.dirname(snapshot), 'snapshot.json'))).mtimeMs, receiptBefore.mtimeMs, 'restart does not prepare a new snapshot');
    assert.equal((output.match(/\[dev-panel\] Preparing;/g) ?? []).length, 1, 'only initial launch enters preparation');
    assert.match(await fs.readFile(path.join(snapshot, 'xrb-plugins.json'), 'utf8'), /fixture/);
    assert.equal(await fs.readFile(path.join(f.source, 'xrb-plugins.json'), 'utf8'), prefs);
    assert.equal(await fs.readFile(path.join(plugin, 'xrb-plugin.json'), 'utf8'), manifest);
    assert.equal((await fs.stat(path.join(snapshot, 'plugins/fixture/bin/provider.dll'))).nlink, 1);
    const gone = async (file: string) => { for (let i = 0; i < 100 && await fs.lstat(file).then(() => true, () => false); i++) await new Promise(resolve => setTimeout(resolve, 100)); return !await fs.lstat(file).then(() => true, () => false); };
    assert.ok(await gone(orphan), `orphaned sandbox is collected after readiness\n${output}`);
    assert.ok(await gone(legacyBackup), 'an older, receipted backup expires at this successful start');
    assert.ok(await fs.lstat(path.join(unknown, 'workspace')).then(() => true), 'an unattributable group stays');
    // The maintenance pass logs this notice after it removes the orphan, so the removal can be visible first.
    const notice = /unknown-0000000c has no recorded owning checkout/;
    for (let i = 0; i < 100 && !notice.test(output); i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.match(output, notice);
    assert.equal(JSON.parse(await fs.readFile(path.join(generation, 'snapshot.json'), 'utf8')).worktree, await fs.realpath(f.core), 'the launch recorded its owner');
  } finally {
    try {
      await fetch(origin + '/api/quit', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}', signal: AbortSignal.timeout(5000) }).catch(() => {});
      if (!await exitsWithin(5000)) {
        // A failed graceful shutdown must fail the test, not leave the wrapper and its server holding the shard open.
        if (child.pid && child.exitCode === null && child.signalCode === null) {
          try {
            if (process.platform === 'win32') await promisify(execFile)('taskkill', ['/PID', String(child.pid), '/T', '/F'], { timeout: 5000, windowsHide: true });
            else process.kill(-child.pid, 'SIGKILL');
          } catch { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }
        }
        const stopped = await exitsWithin(3000);
        assert.fail(`Development launcher did not exit after Quit (${stopped ? 'terminated owned fixture' : 'termination not confirmed'})\n${output}`);
      }
    } finally { child.stdout.destroy(); child.stderr.destroy(); child.unref(); }
  }
});
