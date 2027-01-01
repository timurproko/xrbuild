// This module must remain usable with no installed packages and before TypeScript imports.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawn, execFile} from 'node:child_process';
import {StringDecoder} from 'node:string_decoder';
import {windowsListenerQuery} from './windows-listeners.mjs';
import {automaticDevLaunch, defaultDevSnapshotRoot, sameName, selectedDevWorkspace} from './selection.mjs';

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export function canonical(value) {
  let result; try { result = fs.realpathSync.native(value); } catch { result = path.resolve(value); }
  return process.platform === 'win32' ? result.toLowerCase() : result;
}
export function inside(root, value) { const rel = path.relative(root, value); return !rel.startsWith('..') && !path.isAbsolute(rel); }
export function checkoutKey(root) { return createHash('sha256').update(canonical(root)).digest('hex').slice(0, 24); }
export function runtimeDirectory(env = process.env) { return path.join(env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'XRBuild', 'startup'); }
export function selectedTarget(root, args = [], env = process.env) {
  const value = name => {
    if (args.includes(name)) throw Error(`${name} requires ${name}=<value>`);
    const found = args.filter(a => a.startsWith(name + '='));
    if (found.length > 1 || found[0] === name + '=') throw Error(`Invalid ${name}`);
    return found[0]?.slice(name.length + 1);
  };
  const explicit = value('--workspace'), projects = value('--projects');
  const mode = value('--shortcut-launch') || (explicit ? 'repository' : 'user');
  if (!['user', 'repository', 'auto'].includes(mode)) throw Error('Invalid shortcut mode');
  if (args.some(a => a !== '--open' && a !== '--auto-workspace' && !['--workspace=', '--projects=', '--shortcut-launch='].some(p => a.startsWith(p)))) throw Error('Unsupported shortcut argument');
  if (args.includes('--auto-workspace') && explicit) throw Error('Auto mode cannot select an explicit workspace');
  const development = automaticDevLaunch(root, args, env);
  if (development) return {mode, workspace: development.workspace, projects: development.workspace, port: development.port, explicit: true, development: true};
  const workspace = path.resolve(root, explicit || env.XRB_HOME || path.join(env.USERPROFILE || os.homedir(), '.xrbuild'));
  const projectRoot = path.resolve(root, projects || env.XRB_PROJECTS_HOME || workspace);
  const port = Number(env.XRB_PANEL_PORT) || (explicit || projects || env.XRB_PROJECTS_HOME ? 5181 : 5180);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid panel port');
  return {mode, workspace, projects: projectRoot, port, explicit: !!explicit};
}
export function validateTarget(t, root) {
  if (!t || !['user', 'repository', 'auto'].includes(t.mode) || typeof t.explicit !== 'boolean'
      || !Number.isInteger(t.port) || t.port < 1 || t.port > 65535
      || ![t.workspace, t.projects].every(v => typeof v === 'string' && v.length < 4096 && !/[\0\r\n]/.test(v) && path.isAbsolute(v))) throw Error('Invalid launch selection');
  if (t.development !== undefined) {
    const expected = path.join(defaultDevSnapshotRoot(root), 'workspace');
    if (t.development !== true || t.mode !== 'repository' || !t.explicit || ![t.workspace, t.projects].every(v => sameName(path.resolve(v), expected))) throw Error('Invalid development launch selection');
  }
  return {mode:t.mode, workspace:t.workspace, projects:t.projects, port:t.port, explicit:t.explicit, ...(t.development ? {development:true} : {})};
}
export function targetKey(t) { return JSON.stringify([canonical(t.workspace), canonical(t.projects), t.port, t.mode, t.explicit, !!t.development]); }
export function supportedRuntime(features = process.features) {
  if (!features.typescript) throw Error('XR Build needs Node.js with built-in TypeScript support (22.18+ or current LTS). Install a supported Node.js, then retry.');
}
function regular(root, file) {
  const absolute = path.join(root, file), stat = fs.lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink() || !inside(canonical(root), canonical(absolute))) throw Error(`Unsafe core input: ${file}`);
  if (stat.size > 2 * 1024 * 1024) throw Error(`Oversized core input: ${file}`);
  return fs.readFileSync(absolute);
}
export function coreSnapshot(root) {
  root = fs.realpathSync.native(root);
  const workspace = regular(root, 'pnpm-workspace.yaml').toString('utf8').split(/\r?\n/).map(l => l.split('#')[0].trim()).filter(Boolean);
  if (workspace.join('\n') !== 'packages:\n- packages/*\n- tools/*') throw Error('Core workspace must contain only packages/* and tools/*; automatic setup refuses another package graph.');
  const files = new Map(), packages = [];
  for (const file of ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml']) files.set(file, regular(root, file));
  for (const dir of ['packages', 'tools']) {
    if (!inside(root, fs.realpathSync.native(path.join(root, dir)))) throw Error('Linked public package directory escapes core');
    for (const item of fs.readdirSync(path.join(root, dir), {withFileTypes:true})) {
      if (!item.isDirectory() && !item.isSymbolicLink()) continue;
      const file = `${dir}/${item.name}/package.json`;
      if (!fs.existsSync(path.join(root, file))) continue;
      const bytes = regular(root, file); files.set(file, bytes); packages.push({dir:path.dirname(file), manifest:JSON.parse(bytes)});
    }
  }
  const manifest = JSON.parse(files.get('package.json'));
  if (!/^pnpm@\d+\.\d+\.\d+$/.test(manifest.packageManager || '')) throw Error('Core must pin an exact pnpm package manager version.');
  packages.unshift({dir:'.', manifest});
  for (const p of packages) if (p.manifest.pnpm && Object.keys(p.manifest.pnpm).length) throw Error('Automatic setup requires review of custom package-manager overrides.');
  const names = new Map(packages.filter(p => p.manifest.name).map(p => [p.manifest.name, canonical(path.resolve(root, p.dir))]));
  for (const p of packages) for (const [name, spec] of Object.entries({...p.manifest.dependencies, ...p.manifest.devDependencies, ...p.manifest.optionalDependencies, ...p.manifest.peerDependencies})) {
    if (!/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name) || typeof spec !== 'string') throw Error('Unsafe public dependency declaration');
    if (spec.startsWith('workspace:') && !names.has(name)) throw Error('Workspace dependency escapes the public graph');
    if (/^(file|link):/.test(spec) && ![...names.values()].includes(canonical(path.resolve(root, p.dir, spec.slice(spec.indexOf(':') + 1))))) throw Error('Local dependency escapes the public graph');
  }
  const hash = createHash('sha256'); for (const [file, bytes] of [...files].sort(([a],[b]) => a.localeCompare(b))) hash.update(file).update('\0').update(bytes);
  return {root, packages, files, manager:manifest.packageManager.slice(5), fingerprint:hash.digest('hex')};
}
export function versionMatches(version, spec) {
  if (spec.startsWith('workspace:') || /^(file|link):/.test(spec)) return true;
  const match = /^(\^|~)?(\d+)\.(\d+)\.(\d+)$/.exec(spec), actual = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match || !actual) return false;
  const [major,minor,patch] = actual.slice(1).map(Number), [a,b,c] = match.slice(2).map(Number);
  if (!match[1]) return major === a && minor === b && patch === c;
  const minimum = major > a || major === a && (minor > b || minor === b && patch >= c);
  return minimum && (match[1] === '~' ? major === a && minor === b : a ? major === a : b ? major === 0 && minor === b : major === 0 && minor === 0 && patch === c);
}
function aliasTarget(text) {
  const at = text.lastIndexOf('@');
  return at > 0 ? [text.slice(0, at), text.slice(at + 1)] : [text, '*'];
}
export function dependencyProblems(snapshot) {
  const problems = [];
  for (const p of snapshot.packages) for (const [name, spec] of Object.entries({...p.manifest.devDependencies, ...p.manifest.dependencies})) {
    try {
      const consumer = path.join(snapshot.root, p.dir), location = path.join(consumer, 'node_modules', name);
      const installed = JSON.parse(fs.readFileSync(path.join(location, 'package.json'), 'utf8'));
      if (!inside(canonical(snapshot.root), canonical(location))) throw Error('outside this core');
      // An npm alias ("typescript-5": "npm:typescript@5.9.3") installs the target package under the alias name.
      const [target, range] = spec.startsWith('npm:') ? aliasTarget(spec.slice(4)) : [name, spec];
      if (installed.name !== target || !versionMatches(installed.version, range)) throw Error('wrong version');
      if (p.manifest.dependencies?.[name]) {
        const require = createRequire(path.join(consumer, 'package.json'));
        // A service package may publish only named entries, with no executable root.
        const entries = installed.exports && typeof installed.exports === 'object' && !Array.isArray(installed.exports)
          && !Object.hasOwn(installed.exports, '.') ? Object.keys(installed.exports).filter(key => key.startsWith('./') && !key.includes('*')) : ['.'];
        if (!entries.length) throw Error('no published entry');
        for (const entry of entries) {
          const resolved = require.resolve(name + (entry === '.' ? '' : entry.slice(1)));
          if (!fs.statSync(resolved).isFile() || !inside(canonical(snapshot.root), canonical(resolved))) throw Error('missing or ambient module');
        }
      }
    } catch { problems.push(`${name} (${p.dir}) is missing or incompatible`); }
  }
  return problems;
}
export function redact(value, env = process.env) {
  let text = String(value).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '').replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '');
  for (const [key, secret] of Object.entries(env).sort((a,b) => (b[1]?.length || 0) - (a[1]?.length || 0))) {
    if (/(token|secret|password|credential|private.?key|auth)/i.test(key) && secret && secret.length >= 4) text = text.split(secret).join('[redacted]');
  }
  return text.replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/\b(Bearer|Basic)\s+[^\s]+/gi, '$1 [redacted]')
    .replace(/((?:token|password|secret|_authToken|_auth)\s*[=:]\s*)[^\s,;]+/gi, '$1[redacted]');
}
export function lineSink(write) {
  const decoder = new StringDecoder('utf8'); let pending = '', dropped = false;
  const push = text => {
    pending += text;
    let index;
    while ((index = pending.indexOf('\n')) >= 0) {
      const line = pending.slice(0, index); pending = pending.slice(index + 1);
      if (!dropped) write(line.length > 16384 ? '[oversized output line omitted]' : line.replace(/\r/g, ''));
      dropped = false;
    }
    if (pending.length > 16384) { if (!dropped) write('[oversized output line omitted]'); pending = ''; dropped = true; }
  };
  return {write:chunk => push(decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))), end:() => { push(decoder.end()); if (pending && !dropped) write(pending); pending = ''; }};
}
export function createLog(file, env = process.env) {
  fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  if (fs.existsSync(file) && (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink())) throw Error('Unsafe startup log destination');
  return {file, write(value) {
    const line = redact(value, env).slice(0, 16384) + '\n';
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > 256 * 1024) {
        const bytes = fs.readFileSync(file); fs.writeFileSync(file, bytes.subarray(bytes.lastIndexOf(10, bytes.length - 128 * 1024) + 1), {mode:0o600});
      }
      fs.appendFileSync(file, line, {mode:0o600});
    } catch { /* UI retains its own error; diagnostics must not crash the panel. */ }
  }, tail() { try { return fs.readFileSync(file, 'utf8').split('\n').slice(-120).join('\n').slice(-32768); } catch { return ''; } }};
}
// On fresh hosted runners the first Windows PowerShell took about 2 s to reach its script, 9.5 s on a busy one and
// over 10 s once, while the query after it took 0.2 s. Starting and querying therefore each get their own deadline.
const ownershipStartLimit = 30000, ownershipQueryLimit = 10000;
function readWindowsOwnership(script, refusal, query = execFile) {
  // Raw subprocess errors can include the command and private paths. Fixed phase markers distinguish a cold shell from a stalled query.
  const entered = 'XRBuild ownership script entered', completed = 'XRBuild ownership query completed';
  const command = `[Console]::Error.WriteLine('${entered}'); ${script}; [Console]::Error.WriteLine('${completed}');`;
  return new Promise((resolve, reject) => {
    let deadline, early = '';
    const child = query('powershell.exe', ['-NoProfile','-NonInteractive','-Command',command], {windowsHide:true}, (error, stdout, stderr = '') => {
      clearTimeout(deadline);
      if (!error) return resolve(stdout);
      const phases = stderr.split(/\r?\n/);
      const phase = phases.includes(completed) ? 'after query completion' : phases.includes(entered) ? 'during the query' : 'before script entry was reported';
      const result = error.killed && error.signal === 'SIGTERM' ? 'deadline expired'
        : Number.isInteger(error.code) ? `exit code ${error.code}`
        : ['ENOENT', 'EACCES', 'EPERM', 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'].includes(error.code) ? error.code : 'subprocess failed';
      reject(new Error(refusal, {cause: new Error(`Windows ownership probe: ${result} ${phase}`)}));
    });
    deadline = setTimeout(() => child.kill(), ownershipStartLimit);
    child.stderr.on('data', chunk => {
      if (early === null) return;
      early = (early + chunk).slice(-4096);
      if (!early.includes(entered)) return;
      early = null; clearTimeout(deadline); deadline = setTimeout(() => child.kill(), ownershipQueryLimit);
    });
  });
}

// Use the OS listener, never a pid supplied by an HTTP peer. Creation time guards pid reuse.
export async function portHolder(port, query = execFile) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid panel port');
  if (process.platform !== 'win32') return null;
  // An ASCII reply avoids loading PowerShell's serialization module and preserves Unicode process names.
  const script = `$ErrorActionPreference='Stop'; ${windowsListenerQuery(port)}if ($ids.Count -eq 1) { try { $p=[Diagnostics.Process]::GetProcessById($ids[0]); if (!$p.HasExited) { $name=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($p.ProcessName + '.exe')); [Console]::WriteLine(('{0}|{1}|{2}' -f $p.Id,$name,$p.StartTime.ToUniversalTime().ToString('o'))) } } catch [ArgumentException] {} }`;
  const stdout = await readWindowsOwnership(script, 'Cannot identify the program holding the panel port. No process was stopped.', query);
  const match = /^([1-9]\d*)\|([A-Za-z0-9+/]+={0,2})\|(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}Z)$/.exec(stdout.trim());
  if (!match) return null;
  const [, id, encodedName, started] = match, pid = Number(id), name = Buffer.from(encodedName, 'base64').toString('utf8');
  return Number.isSafeInteger(pid) && Number.isFinite(Date.parse(started)) && Buffer.from(name).toString('base64') === encodedName ? {pid, name, started} : null;
}
export async function probePanel(target, root, timeout = 1500, holder = portHolder) {
  const identity = await new Promise(resolve => {
    let settled = false, deadline;
    const finish = result => {
      if (settled) return;
      settled = true; clearTimeout(deadline); resolve(result);
    };
    const req = http.get({host:'127.0.0.1', port:target.port, path:'/api/ping', agent:false, timeout}, res => {
      let bytes = '';
      const incomplete = () => { finish({state:'foreign'}); req.destroy(); };
      res.on('error', incomplete);
      res.on('aborted', incomplete);
      res.on('close', () => { if (!res.complete) incomplete(); });
      res.on('data', c => { bytes += c; if (bytes.length > 16384) incomplete(); });
      res.on('end', () => {
        if (!res.complete) return incomplete();
        try {
          const p = JSON.parse(bytes);
          const panel = res.statusCode === 200 && p.app === 'ds-control-panel'
            && [p.repo, p.workspace, p.projects].every(v => typeof v === 'string' && path.isAbsolute(v));
          if (!panel) return finish({state:'foreign'});
          let matchesPaths = false;
          if (canonical(p.repo) === canonical(root)) {
            if (target.development) {
              let workspace;
              try { workspace = selectedDevWorkspace(defaultDevSnapshotRoot(root)); }
              catch (error) { return finish({state:'selection-unavailable', reason:error.message}); }
              matchesPaths = !!workspace && [p.workspace, p.projects].every(v => canonical(v) === canonical(workspace));
            } else matchesPaths = canonical(p.workspace) === canonical(target.workspace) && canonical(p.projects) === canonical(target.projects);
          }
          finish({state:matchesPaths ? 'matching' : 'xrb-other', repo:p.repo, workspace:p.workspace, projects:p.projects});
        } catch { finish({state:'foreign'}); }
      });
    });
    req.on('timeout', () => req.destroy(Error('Panel did not answer')));
    req.on('error', e => finish({state:e.code === 'ECONNREFUSED' ? 'free' : 'foreign'}));
    // Socket inactivity alone does not bound a peer that keeps streaming bytes.
    // Bound the complete HTTP exchange; the separate OS holder lookup has its own deadline.
    deadline = setTimeout(() => { finish({state:'foreign'}); req.destroy(); }, timeout);
  });
  if (identity.state === 'foreign' || identity.state === 'xrb-other') identity.holder = await holder(target.port);
  return identity;
}
export async function quitPanel(target, confirm = false) {
  const body = JSON.stringify({confirm});
  return new Promise((resolve, reject) => {
    const req = http.request({host:'127.0.0.1', port:target.port, path:'/api/quit', method:'POST', agent:false, timeout:5000,
      headers:{origin:`http://127.0.0.1:${target.port}`, 'content-type':'application/json', 'content-length':Buffer.byteLength(body)}}, res => {
      let bytes = '';
      res.on('error', reject);
      res.on('data', c => { bytes += c; if (bytes.length > 16384) req.destroy(Error('Oversized quit reply')); });
      res.on('end', () => {
        try {
          const result = JSON.parse(bytes);
          if (res.statusCode === 409 && result.details?.needsConfirm === 'quit') return resolve({needsConfirm:true, reason:String(result.error || 'Work is running in the other XR Build.')});
          if (res.statusCode !== 200 || result.quitting !== true) throw Error(result.error || `The other XR Build refused to quit (${res.statusCode}).`);
          resolve({needsConfirm:false});
        } catch (error) { reject(error); }
      });
    });
    req.on('timeout', () => req.destroy(Error('The other XR Build did not accept the quit request. No process was stopped.')));
    req.on('error', reject); req.end(body);
  });
}
export async function stopPortHolder(port, expected) {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isSafeInteger(expected?.pid) || expected.pid <= 0
      || typeof expected.started !== 'string' || !/^[\dT:.+Z-]+$/.test(expected.started)) throw Error('Cannot verify the port holder. No process was stopped.');
  if (process.platform !== 'win32') throw Error('Stopping a port holder is only supported on Windows.');
  // Recheck ownership AND process creation time in the same OS invocation that stops it.
  const script = `$ErrorActionPreference='Stop'; ${windowsListenerQuery(port)}if ($ids.Count -ne 1 -or $ids[0] -ne ${expected.pid}) { exit 3 }; $p=[Diagnostics.Process]::GetProcessById(${expected.pid}); if ($p.HasExited -or $p.StartTime.ToUniversalTime().ToString('o') -ne '${expected.started}') { exit 3 }; $workers=@(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${expected.pid}' | Where-Object { $_.Name -ieq 'node.exe' -and $_.CommandLine -match '(?i)(?:^|[\\s"\\\\/])panel-worker\\.ts(?:["\\s]|$)' }); $owned=@($workers | ForEach-Object { try { [Diagnostics.Process]::GetProcessById($_.ProcessId) } catch {} }); Stop-Process -Id ${expected.pid} -Force -ErrorAction SilentlyContinue; foreach ($worker in $owned) { try { if (!$worker.HasExited) { $worker.Kill() }; if (!$worker.WaitForExit(5000)) { exit 4 } } catch { if (!$worker.HasExited) { exit 4 } } }; exit 0`;
  await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], {windowsHide:true, timeout:10000}, error => {
    if (error) reject(Error('The port holder changed or could not be stopped. No replacement panel was started; Retry to check again.'));
    else resolve();
  }));
}
export async function coreInUse(root) {
  const server = path.join(root, 'packages/control-panel/src/server.ts'), worker = path.join(root, 'packages/control-panel/src/panel-worker.ts'), child = path.join(root, 'tools/panel-bootstrap/child.mjs');
  if (process.platform === 'win32') {
    const quote = v => `'${v.replace(/'/g,"''")}'`;
    const script = `$ErrorActionPreference='Stop'; $found=Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.CommandLine -and ($_.CommandLine.Contains(${quote(server)}) -or $_.CommandLine.Contains(${quote(worker)}) -or $_.CommandLine.Contains(${quote(child)})) }; if ($found) { 'busy' } else { 'free' }`;
    const stdout = await readWindowsOwnership(script, 'Cannot verify whether this core is in use; automatic repair is blocked.');
    return stdout.trim() === 'busy';
  }
  try {
    for (const pid of fs.readdirSync('/proc').filter(p=>/^\d+$/.test(p))) {
      let argv; try { argv=fs.readFileSync(`/proc/${pid}/cmdline`,'utf8').split('\0'); } catch { continue; }
      if(argv.includes(server)||argv.includes(worker)||argv.includes(child)) return true;
    }
    return false;
  } catch { throw Error('Cannot verify whether this core is in use; automatic repair is blocked.'); }
}
export function installerEnvironment(env = process.env) {
  const result = {...env};
  for (const key of Object.keys(result)) if (/^(npm_config_|pnpm_|corepack_|node_options$|node_path$|git_)/i.test(key)) delete result[key];
  return {...result, CI:'true', COREPACK_ENABLE_DOWNLOAD_PROMPT:'0', COREPACK_ENABLE_PROJECT_SPEC:'1', COREPACK_ENABLE_AUTO_PIN:'0',
    ...(env.COREPACK_ENABLE_NETWORK === '0' ? {COREPACK_ENABLE_NETWORK:'0'} : {})};
}
export function runManager(root, args, log, env = process.env) {
  // The shim resides with the running Node, never in the selected workspace/current directory.
  const manager = path.join(path.dirname(process.execPath), process.platform === 'win32' ? 'corepack.cmd' : 'corepack');
  if (!fs.existsSync(manager)) return Promise.reject(Error('Corepack is unavailable beside Node.js. Provision Corepack for this Node installation, then Retry; XR Build will not install global tools.'));
  return new Promise((resolve,reject) => {
    let child;
    if (process.platform === 'win32') {
      // All arguments here are fixed installer flags; root is cwd, not interpolated shell data.
      child = spawn(process.env.ComSpec || 'cmd.exe', ['/d','/s','/c', `""${manager}" pnpm ${args.join(' ')}"`], {cwd:root, env:installerEnvironment(env), windowsHide:true, windowsVerbatimArguments:true, stdio:['ignore','pipe','pipe']});
    } else child = spawn(manager, ['pnpm', ...args], {cwd:root, env:installerEnvironment(env), stdio:['ignore','pipe','pipe']});
    const out = lineSink(v => log.write(v)), err = lineSink(v => log.write(v)); child.stdout.on('data', out.write); child.stderr.on('data', err.write);
    child.once('error', reject); child.once('close', code => { out.end(); err.end(); code === 0 ? resolve() : reject(Error(`Dependency setup exited with code ${code}. Check the output, fix network/permissions/lock inputs, then Retry.`)); });
  });
}
export async function installCore(root, log, manager = runManager) {
  const before = coreSnapshot(root);
  if (before.packages.some(p=>fs.existsSync(path.join(root,p.dir,'.npmrc')))) throw Error('Checkout-local .npmrc requires manual review; automatic setup will not inherit another install scope.');
  log.write(`Preparing pinned pnpm ${before.manager}; packages may be downloaded.`);
  // Corepack honors the exact packageManager pin; verify it before any install.
  let version = '';
  const versionLog = {write(line) { version += line + '\n'; log.write(line); }};
  await manager(root, ['--version'], versionLog);
  if (!version.split(/\r?\n/).some(line => line.trim() === before.manager)) throw Error('Package manager did not report the repository-pinned version.');
  if (coreSnapshot(root).fingerprint !== before.fingerprint) throw Error('Core inputs changed during setup. Retry after the checkout is stable.');
  await manager(root, ['install','--frozen-lockfile','--ignore-scripts','--ignore-pnpmfile','--reporter=append-only',
    '--config.userconfig=' + (process.platform === 'win32' ? 'NUL' : '/dev/null'), '--config.globalconfig=' + (process.platform === 'win32' ? 'NUL' : '/dev/null')], log);
  if (coreSnapshot(root).fingerprint !== before.fingerprint) throw Error('Core dependency inputs changed; setup is not accepted. Retry after the checkout is stable.');
  const problems = dependencyProblems(coreSnapshot(root)); if (problems.length) throw Error('Dependencies are still unavailable after setup: ' + problems.join('; '));
}
export function openBrowser(url) {
  return new Promise((resolve,reject) => {
    const command = process.platform === 'win32' ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
    const child = spawn(command, args, {detached:true, stdio:'ignore', windowsHide:true});
    child.once('error', reject); child.once('spawn', () => { child.unref(); resolve(); });
  });
}
export function nativeError(message) {
  if (process.platform !== 'win32') { console.error(redact(message)); return Promise.resolve(); }
  return new Promise(resolve => {
    const text = Buffer.from(redact(message), 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile','-NonInteractive','-Command', `$s=[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${text}')); (New-Object -ComObject WScript.Shell).Popup($s,0,'XR Build startup',16) | Out-Null`], {windowsHide:true}, () => resolve());
  });
}
