#!/usr/bin/env node
// pnpm native:check: a disposable out-of-tree native validation build. Configures, builds and runs the requested native
// tests (and optional downstream node fixtures) inside one owned run, then removes it. Product host caches, plugin
// install roots, receipts and published runtimes are never redirected here.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { repository, withScratchRun } from './scratch.mjs';

export const USAGE = 'Usage: pnpm native:check --source=<cmake source dir> [--target=<name>]... [--test=<executable>]... [--config=Release]\n' +
  '  [--third-party=<dir>] [--define=<NAME=value>]... [--clean-first] [--build-dir=<caller-owned dir>] [--env=<NAME>[=<output file>]]...\n' +
  '  [--keep] [--path-tail=<characters>] [-- <node --test arguments for downstream fixtures>]\n' +
  'Builds in <run>/b of one owned run below DELIVERY_SCRATCH (else the documented fallback) and removes the run afterwards.\n' +
  '--test runs <build>/<config>/<executable>; --env=NAME gives downstream fixtures NAME=<build>/<config> (or that file).\n' +
  'An explicit --build-dir is the caller\'s and is never deleted.';

const valueFlags = new Set(['--source', '--config', '--third-party', '--build-dir', '--path-tail']);
const listFlags = new Set(['--target', '--test', '--define', '--env']);
export function parseNativeArgs(args) {
  const parsed = { targets: [], tests: [], defines: [], env: [], forwarded: [], config: 'Release', keep: false, cleanFirst: false, help: false };
  const seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--') { parsed.forwarded = args.slice(i + 1); break; }
    if (['--keep', '--clean-first', '--help'].includes(arg)) {
      if (seen.has(arg)) throw new Error(`Duplicate ${arg}`);
      seen.add(arg); parsed[{ '--keep': 'keep', '--clean-first': 'cleanFirst', '--help': 'help' }[arg]] = true; continue;
    }
    const match = /^(--[a-z-]+)=(.+)$/.exec(arg);
    if (!match || !valueFlags.has(match[1]) && !listFlags.has(match[1])) throw new Error(`Invalid option: ${arg}. Use --help.`);
    const [, flag, value] = match;
    if (listFlags.has(flag)) { parsed[{ '--target': 'targets', '--test': 'tests', '--define': 'defines', '--env': 'env' }[flag]].push(value); continue; }
    if (seen.has(flag)) throw new Error(`Duplicate ${flag}`);
    seen.add(flag);
    if (flag === '--path-tail') { if (!/^\d+$/.test(value)) throw new Error('--path-tail must be a number'); parsed.tail = Number(value); }
    else parsed[{ '--source': 'source', '--config': 'config', '--third-party': 'thirdParty', '--build-dir': 'buildDir' }[flag]] = value;
  }
  for (const test of parsed.tests) if (path.isAbsolute(test) || test.split(/[\\/]/).includes('..')) throw new Error(`--test names an executable in the build output: ${test}`);
  for (const entry of parsed.env) if (!/^[A-Z_][A-Z0-9_]*(=[^\\/:][^:]*)?$/i.test(entry) || entry.split('=')[1]?.split(/[\\/]/).includes('..')) throw new Error(`Invalid --env: ${entry}`);
  for (const define of parsed.defines) if (!/^[A-Za-z_][A-Za-z0-9_]*(:[A-Z]+)?=/.test(define)) throw new Error(`Invalid --define: ${define}`);
  if (!/^[A-Za-z]+$/.test(parsed.config)) throw new Error('Invalid --config');
  return parsed;
}

function runTool(command, args, { env, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}
async function defaultTools() {
  const { findCmake, visualStudioGenerator } = await import('@xr-build/control-panel/packaging');
  const cmake = findCmake();
  if (!cmake) throw new Error('CMake was not found; install the Visual Studio C++ workload or CMake.');
  return { cmake, generator: process.platform === 'win32' ? visualStudioGenerator(cmake) : null };
}

/** Returns the first failing step's exit status, or 0. The owned run (and its default build folder) is removed afterwards. */
export async function nativeCheck(args = process.argv.slice(2), { env = process.env, core = repository, run = runTool, tools = defaultTools, log } = {}) {
  const parsed = parseNativeArgs(args);
  if (parsed.help) { console.log(USAGE); return 0; }
  if (!parsed.source) throw new Error('--source is required. Use --help.');
  const source = path.resolve(core, parsed.source);
  const explicitBuild = parsed.buildDir ? path.resolve(parsed.buildDir) : null;
  return withScratchRun(async context => {
    const build = explicitBuild ?? path.join(context.run, 'b'), output = path.join(build, parsed.config);
    const { cmake, generator } = await tools();
    const step = async (command, commandArgs, extra = {}) => run(command, commandArgs, { env: { ...context.env, ...extra }, cwd: core });
    const configure = ['-S', source, '-B', build, ...(generator ? ['-G', generator, '-A', 'x64'] : []),
      ...(parsed.thirdParty ? [`-DXRB_THIRD_PARTY=${path.resolve(core, parsed.thirdParty).split(path.sep).join('/')}`] : []), ...parsed.defines.map(define => `-D${define}`)];
    let code = await step(cmake, configure);
    if (code) return code;
    code = await step(cmake, ['--build', build, '--config', parsed.config, ...(parsed.cleanFirst ? ['--clean-first'] : []), '--parallel', ...parsed.targets.flatMap(target => ['--target', target])]);
    if (code) return code;
    for (const test of parsed.tests) { code = await step(path.join(output, test), []); if (code) return code; }
    if (parsed.forwarded.length) {
      const fixtureEnv = Object.fromEntries(parsed.env.map(entry => { const [name, file] = entry.split('='); return [name, file ? path.join(output, file) : output]; }));
      code = await step(process.execPath, ['--test', ...parsed.forwarded], fixtureEnv);
    }
    return code;
  }, { env, keep: parsed.keep, tail: parsed.tail, core, ...(log ? { log } : {}) });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  nativeCheck().then(code => { process.exitCode = code; }, error => { console.error(`[native-check] ${error.message}`); process.exitCode = 2; });
}
