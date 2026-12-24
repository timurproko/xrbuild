import assert from 'node:assert/strict';
import test from 'node:test';
import { bumpPackageVersion, versionFieldProblem } from '../ui/shared/models/package-version.js';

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

// One rule for both version fields: Build's Package version and Publish's Next version.
test('the version fields share one rule and say in a sentence what to type', () => {
  assert.equal(versionFieldProblem('1.0', { kind: 'package' }), null);
  assert.equal(versionFieldProblem('one', { kind: 'package' }), 'Use dotted numbers, such as 1.0.0.');
  assert.equal(versionFieldProblem('0.2.0', { kind: 'publication', published: ['0.1.0'] }), null);
  assert.equal(versionFieldProblem('0.2', { kind: 'publication' }), 'Use a stable three-part version, such as 0.1.0.');
  assert.equal(versionFieldProblem('0.1.0', { kind: 'publication', published: ['0.1.0', '0.1.1'] }), 'Version 0.1.0 is already published. Choose a higher one, such as 0.1.2.');
  assert.equal(versionFieldProblem('0.1.5', { kind: 'publication', published: ['0.1.0', '0.2.0'] }), 'Choose a version above 0.2.0, the highest published one.');
});
