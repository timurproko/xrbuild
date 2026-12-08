// The Azure command-line tool, run with fixed arguments only. Only its JSON output is parsed, here and nowhere else,
// so a change of its text output cannot reach the publisher. Nothing it prints is a credential except
// `get-access-token`, whose output never reaches a log.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** The tool is installed but nobody is signed in, or the sign-in expired. */
export class SignInNeeded extends Error {}
/** The tool is not installed where it is supported. */
export class ToolMissing extends Error {}

const WINDOWS_ROOTS = (env) => [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(Boolean);
/**
 * Where the tool is: its supported install location first (a fresh install is found without the panel's old PATH),
 * then PATH. On Windows the tool's own Python runs its module directly, so no shell parses the arguments.
 */
export function locateCli({ env = process.env, platform = process.platform, exists = existsSync } = {}) {
  if (platform === 'win32') {
    const roots = WINDOWS_ROOTS(env).map((root) => path.win32.join(root, 'Microsoft SDKs', 'Azure', 'CLI2'));
    for (const dir of (env.Path ?? env.PATH ?? '').split(';').filter(Boolean)) if (exists(path.win32.join(dir, 'az.cmd'))) roots.push(path.win32.dirname(dir));
    for (const root of roots) {
      const python = path.win32.join(root, 'python.exe');
      if (exists(python) && exists(path.win32.join(root, 'wbin', 'az.cmd'))) return { file: python, args: ['-IBm', 'azure.cli'] };
    }
    return null;
  }
  const dirs = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', ...(env.PATH ?? '').split(':').filter(Boolean)];
  for (const dir of dirs) { const file = path.posix.join(dir, 'az'); if (exists(file)) return { file, args: [] }; }
  return null;
}

const SIGN_IN = /az login|AADSTS\d+|refresh token|token (?:has )?expired|interaction is required|No subscription found|Please run .?az login/i;
/** Runs one tool command; resolves with its standard output, rejects with a classified error. */
function spawnTool(tool, args, { env, signal, onLine, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(tool.file, [...tool.args, ...args], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal });
    let out = '', err = '', settled = false;
    const finish = (fn, value) => { if (!settled) { settled = true; clearTimeout(timer); fn(value); } };
    const timer = timeoutMs ? setTimeout(() => { child.kill(); finish(reject, new Error('The Azure command-line tool did not answer in time.')); }, timeoutMs) : null;
    const lines = (chunk, sink) => {
      const text = chunk.toString('utf8');
      if (onLine) for (const line of text.split(/\r?\n/)) if (line.trim()) onLine(line.trim());
      return sink + text;
    };
    child.stdout.on('data', (chunk) => { out = onLine && !args.includes('get-access-token') ? lines(chunk, out) : out + chunk.toString('utf8'); if (out.length > 8 * 1024 * 1024) child.kill(); });
    child.stderr.on('data', (chunk) => { err = lines(chunk, err).slice(-16384); });
    child.on('error', (error) => finish(reject, error.name === 'AbortError' ? error : new ToolMissing('The Azure command-line tool could not be started.')));
    child.on('close', (code) => {
      if (code === 0) return finish(resolve, out);
      finish(reject, failure(err, code));
    });
  });
}
/** A failed command as an error: an expired or missing sign-in is SignInNeeded, anything else the tool's message. */
export const failure = (stderr, code) => SIGN_IN.test(stderr) ? new SignInNeeded('Sign in to Azure in Settings to publish here.') : new Error(toolError(stderr, code));
/** The tool's last ERROR line, bounded, without anything that looks like a token. */
export function toolError(stderr, code) {
  const line = stderr.split(/\r?\n/).map((item) => item.trim()).filter((item) => /^ERROR:/i.test(item)).at(-1) ?? stderr.trim().split(/\r?\n/).at(-1) ?? '';
  const clean = line.replace(/^ERROR:\s*/i, '').replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[token]').slice(0, 240);
  return clean ? `The Azure command-line tool failed: ${clean}` : `The Azure command-line tool failed (exit code ${code}).`;
}

/**
 * The tool as the plugin uses it. `run` is replaceable so tests answer with recorded output; the real one spawns the
 * located tool with an environment that keeps its prompts, colours and update checks out of the panel.
 */
export function createCli({ locate = () => locateCli(), run = spawnTool, env = process.env } = {}) {
  const toolEnv = { ...env, AZURE_CORE_OUTPUT: 'json', AZURE_CORE_ONLY_SHOW_ERRORS: 'true', AZURE_CORE_NO_COLOR: 'true',
    AZURE_CORE_COLLECT_TELEMETRY: 'false', AZURE_CORE_LOGIN_EXPERIENCE_V2: 'off', AZURE_CORE_SURVEY_MESSAGE: 'false', PYTHONIOENCODING: 'utf-8' };
  const tool = () => { const found = locate(); if (!found) throw new ToolMissing('The Azure command-line tool is not installed on this computer.'); return found; };
  return {
    installed: () => !!locate(),
    /** A command whose JSON answer is returned parsed. */
    async json(args, { signal, timeoutMs = 60000 } = {}) {
      const out = await run(tool(), [...args, '--output', 'json'], { env: toolEnv, signal, timeoutMs });
      try { return JSON.parse(out); } catch { throw new Error('The Azure command-line tool returned an unexpected answer.'); }
    },
    /** A command whose progress lines go to `log` (never used for token commands). */
    async stream(args, { log, signal, timeoutMs = 0 } = {}) {
      await run(tool(), [...args, '--output', 'none'], { env: toolEnv, signal, onLine: log, timeoutMs });
    },
  };
}
