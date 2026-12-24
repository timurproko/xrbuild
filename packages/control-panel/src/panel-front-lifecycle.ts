import { spawn } from 'node:child_process';
import path from 'node:path';
import { log, PANEL_DIR } from './env.ts';
import { createHandoffSupervisor } from './panel-handoff.ts';
import { keepServingAfterStrayErrors } from './stray-errors.ts';
import type { ServerOptions } from './server.ts';

export function hiddenNodeInvocation(argv = process.argv.slice(1), cwd = process.cwd(), execPath = process.execPath, env = process.env) {
  return { command: execPath, args: argv.filter(arg => arg !== '--open'), options: { cwd, env, detached: true, stdio: 'ignore' as const, windowsHide: true } };
}

export function silentRestartInvocation(argv = process.argv.slice(1), cwd = process.cwd(), execPath = process.execPath, env = process.env) {
  return { command: 'wscript.exe', args: [path.join(PANEL_DIR, 'src', 'restart-silent.vbs'), cwd, execPath, ...argv.filter(arg => arg !== '--open')], options: { cwd, env, detached: true, stdio: 'ignore' as const, windowsHide: true } };
}

export function frontSupervisor(options: ServerOptions & { port: number }) {
  return createHandoffSupervisor(options, undefined, async () => {
    if (process.env.XRB_DEV_SNAPSHOT) { process.exitCode = 75; return; }
    const invocation = process.platform === 'win32' ? silentRestartInvocation() : hiddenNodeInvocation();
    const child = spawn(invocation.command, invocation.args, invocation.options);
    await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.unref();
  });
}

export function handleFrontLifetime(supervisor: ReturnType<typeof frontSupervisor>) {
  keepServingAfterStrayErrors('panel front');
  supervisor.events.on('recovering', reason => log(`[panel] ${reason}. Starting a fresh panel worker on the same port.`));
  supervisor.events.on('recovered', () => log('[panel] A fresh panel worker took over.'));
  supervisor.events.on('fatal', message => { log(`[panel] handoff failed: ${message}`); process.exitCode = 1; });
  supervisor.events.on('closed', () => { log('[panel] stopped'); process.exit(process.exitCode ?? 0); });
  const stop = () => { void supervisor.close(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
