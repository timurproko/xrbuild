// Intent: Design has Components and Samples, starts Components with Tokens, and resolves current and legacy page links.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { GROUPS, PAGES, SECTIONS, DEFAULT_PAGE, groupsOf, pageById, sectionOf } from '../ui/gallery/pages.ts';
import { legacyPage } from '../ui/gallery/legacy.ts';

const pageFile = (id: string) => new URL(`../ui/gallery/pages/${id}.tsx`, import.meta.url);

test('the registry gives each page a unique id and module under Components or Samples', () => {
  assert.deepEqual(SECTIONS, ['Components', 'Samples']);
  assert.deepEqual(groupsOf('Components'), ['Tokens', 'Actions', 'Forms', 'Navigation', 'Overlays', 'Feedback', 'Layout', 'Data']);
  assert.deepEqual(groupsOf('Samples'), ['Modals', 'Settings', 'Apps', 'Hands', 'Shell']);
  assert.equal(new Set(PAGES.map(page => page.id)).size, PAGES.length);
  for (const page of PAGES) {
    assert.ok(GROUPS.includes(page.group), page.id);
    assert.equal(page.section, sectionOf(page.group), page.id);
    assert.ok(existsSync(pageFile(page.id)), `${page.id} has a page file`);
  }
  assert.ok(pageById(DEFAULT_PAGE), 'the default page exists');
});

test('every old ?case= link maps to a page that exists', () => {
  const links: [string, string | null, string][] = [
    ['main', null, 'colors'], ['main', 'fields', 'field'], ['dialogs', 'progress', 'job-progress'], ['dialogs', 'confirmation', 'ask-dialog'], ['dialogs', 'error', 'error-dialog'],
    ['prerequisite-setup', 'done', 'prerequisites'], ['publisher-account', null, 'publisher'], ['controller-map', 'user', 'controller-map'],
    ['tokens', null, 'colors'], ['tokens', 'scales', 'spacing'], ['install-dependencies', 'partial', 'dependencies'], ['react-settings', 'full', 'tabs'], ['react-workflow', 'run', 'workflow-card'],
  ];
  for (const [kind, state, page] of links) assert.equal(legacyPage(kind, state), page, `${kind}/${state}`);
  for (const kind of ['main', 'dialogs', 'tokens', 'react-blocks', 'react-composites']) assert.ok(pageById(legacyPage(kind, null)), kind);
});
