// Bounded acceptance launcher: missing browsers and skipped tests are failures, never successful wiring evidence.
import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const runWiringFiles = Object.freeze([
  'desktop-run-presets-browser.test.ts',
  'browser-run-presets-browser.test.ts',
  'headset-run-presets-browser.test.ts',
  'run-declaration-extension-browser.test.ts',
]);
const repo = realpathSync(path.resolve(import.meta.dirname, '../../..'));
export function wiringEnvironment(env) {
  const browser = env.XRB_TEST_BROWSER, root = env.XRB_TEST_ROOT;
  if (!browser || !path.isAbsolute(browser) || !statSync(browser, { throwIfNoEntry: false })?.isFile()) throw new Error('test:run-wiring requires XRB_TEST_BROWSER naming an existing installed browser');
  if (!root || !path.isAbsolute(root)) throw new Error('test:run-wiring requires an absolute external XRB_TEST_ROOT: start it with pnpm --filter @xr-build/control-panel test:run-wiring, which runs it in one managed test run');
  mkdirSync(root, { recursive: true });
  const resolved = realpathSync(root), relative = path.relative(repo, resolved);
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('XRB_TEST_ROOT must be outside product sources');
  accessSync(resolved, constants.W_OK);
  return { ...env, XRB_TEST_BROWSER: browser, XRB_TEST_ROOT: resolved };
}
export function assertWiringSummary(output) {
  const count = key => Number(output.match(new RegExp(`^# ${key} (\\d+)\\r?$`, 'm'))?.[1] ?? NaN);
  if (count('tests') !== 4 || count('pass') !== 4 || count('skipped') !== 0 || count('fail') !== 0) throw new Error('Run wiring requires exactly four passing tests and zero skips');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const env = wiringEnvironment(process.env);
    const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', ...runWiringFiles.map(file => path.join(import.meta.dirname, file))], { env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 240000 });
    process.stdout.write(result.stdout ?? ''); process.stderr.write(result.stderr ?? '');
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Run wiring exited ${result.status ?? result.signal}`);
    assertWiringSummary(result.stdout);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
