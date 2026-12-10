import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bumpPackageVersion, versionFieldProblem } from '../ui/package-version.js';

const ui = new URL('../ui/', import.meta.url);

test('package version actions increment only valid three-part versions', () => {
  assert.equal(bumpPackageVersion('2.4.7', 'patch'), '2.4.8');
  assert.equal(bumpPackageVersion('2.4.7', 'minor'), '2.5.0');
  assert.equal(bumpPackageVersion('2.4.7', 'major'), '3.0.0');
  assert.equal(bumpPackageVersion('0.0.9', 'minor'), '0.1.0');
  assert.equal(bumpPackageVersion('0.0.9', 'major'), '1.0.0');
  assert.equal(bumpPackageVersion('2.4', 'patch'), null);
  assert.equal(bumpPackageVersion('2.4.7-beta', 'patch'), null);
  assert.equal(bumpPackageVersion('2.4.7', 'other'), null);
});

test('the package version field opens the shared increment menu and saves what it sets', () => {
  const html = readFileSync(new URL('index.html', ui), 'utf8');
  const app = readFileSync(new URL('app.js', ui), 'utf8');
  assert.match(html, /id="version-menu" class="menu xrb-menu"[\s\S]*data-version-bump="patch"[\s\S]*data-version-bump="minor"[\s\S]*data-version-bump="major"/);
  assert.match(app, /function wireVersionField\(input\) \{[\s\S]*wireVersionMenu\(input, 'change'\);[\s\S]*event\.key === 'Enter'/, 'one shared version field: the shared menu from its context menu, its choice saves, and Enter saves');
  assert.match(app, /wireVersionField\(\$\('#act-version'\)\);[\s\S]*wireVersionField\(\$\('#build-settings \[name="publication\.version"\]'\)\);/, 'Package version and Next version are the same field');
  assert.match(app, /function wireVersionMenu\(input, commit\)[\s\S]*if \(event\.button === 2\) event\.preventDefault\(\);[\s\S]*addEventListener\('contextmenu'[\s\S]*openVersionMenu\(input, commit/, 'a right-click opens the menu without focusing the field first');
  assert.match(app, /function openVersionMenu\(input, commit, at\)[\s\S]*bumpPackageVersion\(input\.value, 'patch'\)[\s\S]*versionMenuTarget = \{ input, commit \}/, 'one shared menu serves every version input');
  assert.match(app, /input\.value = version;\s*input\.dispatchEvent\(new Event\('input'/);
  assert.match(app, /id="act-version" name="plugins\.\$\{esc\(bp\.packaging\.platform\)\}\.version"/, 'a version set by hand is saved for its platform, so a redraw keeps it');
});

// One rule for both version fields: Build's Package version and Publish's Next version.
test('the version fields share one rule and say in a sentence what to type', () => {
  assert.equal(versionFieldProblem('1.0', { kind: 'package' }), null);
  assert.equal(versionFieldProblem('one', { kind: 'package' }), 'Use dotted numbers, such as 1.0.0.');
  assert.equal(versionFieldProblem('0.2.0', { kind: 'publication', published: ['0.1.0'] }), null);
  assert.equal(versionFieldProblem('0.2', { kind: 'publication' }), 'Use a stable three-part version, such as 0.1.0.');
  assert.equal(versionFieldProblem('0.1.0', { kind: 'publication', published: ['0.1.0', '0.1.1'] }), 'Version 0.1.0 is already published. Choose a higher one, such as 0.1.2.');
  assert.equal(versionFieldProblem('0.1.5', { kind: 'publication', published: ['0.1.0', '0.2.0'] }), 'Choose a version above 0.2.0, the highest published one.');
});
