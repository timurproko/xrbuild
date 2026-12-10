// An external HTTP fixture, not a module adapter: launch the core package's declared test server CLI.
import { spawn, execFile } from 'node:child_process';
import path from 'node:path';
export async function panelFixture(workspace) {
  const core = process.env.XRB_CORE, manager = process.env.npm_execpath;
  if (!core || !path.isAbsolute(core) || !manager || !/pnpm/i.test(manager)) throw new Error('Run owner tests through pnpm with an absolute XRB_CORE');
  const child = spawn(process.execPath, [manager, '--dir', core, '--filter', '@xr-build/control-panel', 'run', 'test:serve', '--', `--workspace=${workspace}`], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '', failure = '', launchError;
  child.on('error', error => { launchError = error; });
  child.stdout.on('data', bytes => { output = (output + bytes).slice(-65536); });
  child.stderr.on('data', bytes => { failure = (failure + bytes).slice(-65536); });
  const exited = new Promise(resolve => child.once('close', resolve));
  const closed = () => child.exitCode !== null || child.signalCode !== null || launchError;
  let disposed = false;
  const close = async () => {
    if (disposed) return; disposed = true; child.stdin.end();
    const deadline = Date.now() + 10000;
    while (!closed() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
    if (!closed()) {
      if (process.platform === 'win32') await new Promise(resolve => execFile('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, resolve));
      else child.kill('SIGTERM');
    }
    await exited;
  };
  try {
    const deadline = Date.now() + 45000;
    while (!output.includes('@test-panel ') && !closed() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
    const base = output.match(/@test-panel (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    if (!base) throw new Error(`Panel fixture failed: ${launchError ?? ''}\n${output}\n${failure}`);
    return { base, close };
  } catch (error) { await close(); throw error; }
}
