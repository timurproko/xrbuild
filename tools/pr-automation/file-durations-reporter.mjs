// A node:test reporter that writes how long each test file took, as { "<repository-relative test file>": seconds }:
//   node --test --test-reporter=./tools/pr-automation/file-durations-reporter.mjs --test-reporter-destination=<out.json> <files>
// A file's time is the sum of its top-level tests' durations, measured inside the test process; it leaves out the
// process start and module load. The control-panel groups upload one of these per group and
// refresh-test-durations.mjs merges them into the committed map the shared planner balances its groups by.
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export function fileDurationsDocument(milliseconds, { cwd = process.cwd() } = {}) {
  const seconds = {};
  for (const [file, ms] of milliseconds) {
    const rel = relative(cwd, file.startsWith('file:') ? fileURLToPath(file) : file).split('\\').join('/');
    seconds[rel] = Math.max(0.1, Math.round(ms / 100) / 10);
  }
  return `${JSON.stringify(Object.fromEntries(Object.entries(seconds).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`;
}

export default async function* fileDurations(source) {
  const milliseconds = new Map();
  for await (const event of source) {
    // DIAGNOSTIC (temporary, remove before merge): per-file timeline and child stderr in the job log.
    if (event.data?.file && (event.type === 'test:stderr' || event.type === 'test:start' || event.type === 'test:pass' || event.type === 'test:fail') && (event.data.nesting === 0 || event.type === 'test:stderr')) {
      const rel = event.data.file.replace(/^.*packages\/control-panel\/test\//, '');
      process.stderr.write(`[timeline] ${new Date().toISOString()} ${event.type} ${rel} ${event.type === 'test:stderr' ? String(event.data.message).trimEnd() : `${event.data.name} ${event.data.details?.duration_ms ?? ''}`}\n`);
    }
    if ((event.type !== 'test:pass' && event.type !== 'test:fail') || event.data.nesting !== 0 || !event.data.file) continue;
    milliseconds.set(event.data.file, (milliseconds.get(event.data.file) ?? 0) + (event.data.details?.duration_ms ?? 0));
  }
  yield fileDurationsDocument(milliseconds);
}
