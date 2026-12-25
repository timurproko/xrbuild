// Intent (the Design page as a component library): one registry names every page; each page has its own file and a
// one- or two-word name in one of nine groups, and an old ?case= link opens a page that exists.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { GROUPS, PAGES, DEFAULT_PAGE, pageById } from '../ui/gallery/pages.ts';
import { legacyPage } from '../ui/gallery/legacy.ts';

const pageFile = (id: string) => new URL(`../ui/gallery/pages/${id}.tsx`, import.meta.url);

test('the library lists 73 pages in nine groups, each with a unique id, a short name and its own file', () => {
  assert.deepEqual(GROUPS, ['Foundations', 'Actions', 'Forms', 'Navigation', 'Overlays', 'Feedback', 'Layout', 'Data', 'Blocks']);
  assert.equal(PAGES.length, 73);
  assert.equal(new Set(PAGES.map(page => page.id)).size, 73);
  assert.equal(new Set(PAGES.map(page => page.name)).size, 73);
  for (const page of PAGES) {
    assert.ok(GROUPS.includes(page.group), page.id);
    assert.ok(page.name.split(' ').length <= 2, `${page.name} is one or two words`);
    assert.doesNotMatch(page.name, /react/i, page.name);
    assert.ok(existsSync(pageFile(page.id)), `${page.id} has a page file`);
  }
  assert.ok(pageById(DEFAULT_PAGE), 'the default page exists');
});

test('every old ?case= link maps to a page that exists', () => {
  const links: [string, string | null, string][] = [
    ['main', null, 'colors'], ['main', 'fields', 'field'], ['dialogs', 'progress', 'progress-dialog'], ['dialogs', 'confirmation', 'dialog'],
    ['prerequisite-setup', 'done', 'prerequisites'], ['publisher-account', null, 'publisher'], ['controller-map', 'user', 'controller-map'],
    ['tokens', null, 'tokens'], ['install-dependencies', 'partial', 'dependencies'], ['react-settings', 'full', 'settings-card'], ['react-workflow', 'run', 'workflow-card'],
  ];
  for (const [kind, state, page] of links) assert.equal(legacyPage(kind, state), page, `${kind}/${state}`);
  for (const kind of ['main', 'dialogs', 'tokens', 'react-blocks', 'react-composites']) assert.ok(pageById(legacyPage(kind, null)), kind);
});
