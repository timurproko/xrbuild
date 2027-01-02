// Intent: core source stays under a size budget. A file over 800 lines must be listed with a ceiling and a reason, and
// the list only shrinks as files are split. Source: the panel server split plan, "source files stay under a size
// budget". The budget is read from the tree, so a file that grows past its ceiling or a new file past 800 lines fails here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

export const LIMIT = 800;
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ROOTS = ['packages', 'native', 'tools', 'embedded/plugins'];
const EXTENSIONS = /\.(?:ts|tsx|js|mjs|cpp|h|css)$/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.artifacts', '.git', '.cache', 'test', 'tests', '__tests__', 'generated', 'third_party']);

/**
 * Files over LIMIT lines, each with its ceiling and the reason it stays listed. Raising a ceiling or adding a file
 * needs a reason in the same pull request; the file moves into a feature instead when it can.
 */
export const CEILINGS = {
  'packages/control-panel/src/panel.ts': { ceiling: 5485, reason: 'The composition root; open branches add code here until the panel server is split into feature modules.' },
  'packages/control-panel/src/server.ts': { ceiling: 1871, reason: 'Server start-up and routing; open branches add routes here until the feature modules take them.' },
  'tools/pc-checks/engine.mjs': { ceiling: 2074, reason: 'Shared execution of the PC and headset diagnostics; its summaries moved to summaries.mjs to leave room, the voice check lives in voice-check.mjs with two lines left here to register it, the headset first-frame wait shows the launching test\'s own text here, the App launch steps on Browser and Desktop live in launch-steps.mjs with three lines left here to call it, the run log with its file names lives in run-log.mjs, the hand appearance check names a part whose Meta hands were not seen, the entry re-exports the question tables that tests read, and the embedded package check finishes Headset Setup before it copies UI Kit.' },
  'packages/runtime/src/index.ts': { ceiling: 2163, reason: 'The runtime entry publishes the Browser video layout and draws and reports the test-only HDR environment.' },
  'native/host/src/main.cpp': { ceiling: 1567, reason: 'The native host entry point, now also owning the video Start, Stop and app-end replies.' },
  'packages/control-panel/ui/design-system/design-system.css': { ceiling: 1564, reason: 'The design-system stylesheet; the shared corner resize grip, field tracks and corrected scroll areas; the one opener chevron of every Disclosure; grows with each shared component, such as the one-layout test window rows (step line, status line, settings, result), the inset under a notice that ends a narrow card, the resize handle of the floating test window, the status dot a running app\'s row and the running test window share, the countdown of a timed wait, a choice row whose badge sits where an Item\'s does, a card that folds to its heading with a summary, the empty note alone in a card\'s tab panel, the step dots with the ringed current dot and the title block of the running test dialog, the Prerequisites row whose button and pill wrap under a long name with a failure\'s reason under it, folding sidebar headings, card headers, output lists with their time line, choice lists ending in a badge, floating dialogs with their drag handle and header band, lone field-grid dropdowns, the Update review list, field-height segmented tabs, the waiting run button, the in-place dropdown save spinner, the Timeline with its In and Out handles, and the stackable workspace that stacks where the page stops fitting with the run control of a narrow header.' },
  'native/host/src/packaged_mesh.cpp': { ceiling: 1079, reason: 'Packaged mesh support in the native host.' },
  'native/prerequisite-tests/main.cpp': { ceiling: 951, reason: 'The prerequisite native test runner.' },
  'packages/control-panel/src/update.ts': { ceiling: 1000, reason: 'The update flow coordinates held-file review and backup-first application alongside existing checkout recovery, and lands the commit a person reviewed (the pin) in the same fetch.' },
  'packages/runtime/src/interaction/core/interactor.ts': { ceiling: 928, reason: 'The interaction core.' },
  'packages/control-panel/src/workspace-output-retention.ts': { ceiling: 910, reason: 'Retention rules for workspace output.' },
  'embedded/plugins/publisher-webxr/src/production.mjs': { ceiling: 893, reason: 'The publisher plugin production steps.' },
  'native/host/src/recorded_input_bridge.cpp': { ceiling: 862, reason: 'The recorded-input bridge in the native host.' },
  'packages/control-panel/src/host-runner.ts': { ceiling: 904, reason: 'The run owns the Browser video writer and forwards the prepared HDR assets to the host.' },
  'native/host/src/host_channel.cpp': { ceiling: 860, reason: 'The native host channel.' },
};

/** Line count as an editor shows it: the newlines, plus one for a last line without a newline. */
export function lineCount(text) {
  const newlines = text.split('\n').length - 1;
  return text.length > 0 && !text.endsWith('\n') ? newlines + 1 : newlines;
}

/**
 * One line per problem, given every core source file's line count by its repo-relative path. A listed file must stay
 * at or under its ceiling and above LIMIT; an unlisted file must stay at or under LIMIT.
 */
export function sizeProblems(counts, ceilings = CEILINGS) {
  const problems = [];
  for (const [file, { ceiling }] of Object.entries(ceilings)) {
    const lines = counts[file];
    if (lines === undefined) { problems.push(`${file} is listed but is not a core source file; remove the entry`); continue; }
    if (lines > ceiling) problems.push(`${file} is ${lines} lines, over its ceiling of ${ceiling}: move code into a feature, or raise the ceiling in the same pull request with a reason`);
    else if (lines <= LIMIT) problems.push(`${file} is ${lines} lines, at or under ${LIMIT}: remove it from the list`);
  }
  for (const [file, lines] of Object.entries(counts)) {
    if (lines > LIMIT && !(file in ceilings)) problems.push(`${file} is ${lines} lines, over ${LIMIT}: split it into a feature, or list it with a ceiling and a reason in the same pull request`);
  }
  return problems;
}

/** Line counts of every core source file under the roots, keyed by repo-relative path with forward slashes. */
export function coreCounts(root = repo) {
  const counts = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (EXTENSIONS.test(entry.name) && !/\.test\.|\.d\.ts$|\.fixture\./.test(entry.name)) {
        counts[path.relative(root, full).split(path.sep).join('/')] = lineCount(fs.readFileSync(full, 'utf8'));
      }
    }
  };
  for (const root of ROOTS) if (fs.existsSync(path.join(repo, root))) walk(path.join(repo, root));
  return counts;
}

test('core source files over 800 lines are listed with a ceiling and stay within it', () => {
  const counts = coreCounts();
  assert.ok(Object.keys(counts).length > 300, 'the core source tree was read');
  assert.deepEqual(sizeProblems(counts), []);
});

test('an oversized file, a listed file past its ceiling and a listed file under 800 are each named', () => {
  const counts = {
    'packages/control-panel/src/panel.ts': 6040,
    'packages/control-panel/src/server.ts': 1400,
    'tools/example/new-module.mjs': 812,
    'packages/control-panel/src/small.ts': 120,
  };
  const ceilings = {
    'packages/control-panel/src/panel.ts': { ceiling: 6039, reason: 'test' },
    'packages/control-panel/src/server.ts': { ceiling: 1871, reason: 'test' },
    'packages/control-panel/src/small.ts': { ceiling: 900, reason: 'test' },
  };
  assert.deepEqual(sizeProblems(counts, ceilings), [
    'packages/control-panel/src/panel.ts is 6040 lines, over its ceiling of 6039: move code into a feature, or raise the ceiling in the same pull request with a reason',
    'packages/control-panel/src/small.ts is 120 lines, at or under 800: remove it from the list',
    'tools/example/new-module.mjs is 812 lines, over 800: split it into a feature, or list it with a ceiling and a reason in the same pull request',
  ]);
});

test('the counts are the file line counts and the list names only files that exist', () => {
  assert.equal(lineCount('a\nb\n'), 2);
  assert.equal(lineCount('a\nb'), 2);
  assert.equal(lineCount(''), 0);
  assert.deepEqual(sizeProblems({}, { 'packages/gone.ts': { ceiling: 900, reason: 'test' } }), ['packages/gone.ts is listed but is not a core source file; remove the entry']);
});
