import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const app = readFileSync(new URL('../ui/app.js', import.meta.url), 'utf8');
const openMenu = app.slice(app.indexOf('function openMenu('), app.indexOf('// A dropdown\'s option list closes itself:'));

test('shared project menu recomputes Delete visibility for embedded, ordinary, archived and running projects', () => {
  const projects = [
    { id: 'bundled:demo', origin: 'bundled', archived: false, running: false },
    { id: 'demo', origin: 'workspace', archived: false, running: false },
    { id: 'bundled:archive/demo', origin: 'bundled', archived: true, running: false },
    { id: 'archive/demo', origin: 'workspace', archived: true, running: false },
    { id: 'running', origin: 'workspace', archived: false, running: true },
    { id: 'bundled:running', origin: 'bundled', archived: false, running: true },
    { id: 'modern', origin: 'workspace', archived: false, running: false },
  ].map(project => ({ ...project, legacyRuntime: project.id !== 'modern', manifest: { kind: 'app', scripts: { build: 'build' } } }));
  const items = new Map(['rename', 'favicon', 'duplicate', 'rebuild-app', 'replace-core-copies', 'migrate-runtime', 'delete', 'archive'].map(action => [action, { hidden: false, disabled: false, dataset: {} as Record<string, string>, textContent: '' }]));
  const menu = {
    dataset: {} as Record<string, string>,
    querySelector(selector: string) {
      const action = /^\[data-act="([^"]+)"\]$/.exec(selector)?.[1];
      assert.ok(action && items.has(action), `unexpected menu action: ${selector}`);
      return items.get(action)!;
    },
  };
  let positioned = 0;
  const context = {
    $: (selector: string) => { assert.equal(selector, '#ctx-menu'); return menu; },
    allProjects: () => projects,
    closeMenu() {},
    placeMenu(target: unknown, x: number, y: number) { assert.equal(target, menu); assert.equal(x, 80); assert.equal(y, 300); positioned++; },
  };
  runInNewContext(openMenu, context);
  // Revisit an ordinary project after both embedded and running contexts on the same menu.
  for (const project of [...projects, projects[1], projects[0], projects[3]]) {
    runInNewContext(`openMenu(80, 300, ${JSON.stringify(project.id)})`, context);
    const deletion = items.get('delete')!, archive = items.get('archive')!;
    assert.equal(menu.dataset.project, project.id);
    assert.equal(deletion.hidden, project.origin === 'bundled' || project.running, project.id);
    assert.equal(items.get('migrate-runtime')!.hidden, !project.legacyRuntime || project.origin === 'bundled' || project.running, `${project.id}: migrate-runtime`);
    assert.equal(deletion.disabled, false, project.id);
    assert.equal(deletion.dataset.tooltip, undefined, project.id);
    assert.equal(archive.hidden, project.running, project.id);
    assert.equal(archive.textContent, project.archived ? 'Unarchive' : 'Archive', project.id);
    for (const action of ['rename', 'favicon', 'rebuild-app']) assert.equal(items.get(action)!.hidden, false, `${project.id}: ${action}`);
    assert.equal(items.get('duplicate')!.hidden, project.archived, `${project.id}: duplicate`);
    assert.equal(items.get('replace-core-copies')!.hidden, project.origin === 'bundled' || project.archived || project.running, `${project.id}: replace-core-copies`);
  }
  assert.equal(positioned, 10);
  // A broken manifest can only be deleted: no Duplicate either.
  projects.push({ id: 'broken', origin: 'workspace', archived: false, running: false, legacyRuntime: false, manifest: null as any });
  runInNewContext('openMenu(80, 300, "broken")', context);
  assert.equal(items.get('duplicate')!.hidden, true);
});

test('Duplicate is a row-menu entry labelled exactly Duplicate that posts the New project name rule to the duplicate route', () => {
  const html = readFileSync(new URL('../ui/index.html', import.meta.url), 'utf8');
  const entry = /<button[^>]*data-act="duplicate"[^>]*>([^<]*)<\/button>/.exec(html.slice(html.indexOf('id="ctx-menu"')));
  assert.equal(entry?.[1], 'Duplicate');
  const start = app.indexOf('async function duplicateProject('), body = app.slice(start, app.indexOf('\n}\n', start));
  assert.match(body, /api\('POST', `\$\{projectUrl\(id\)\}\/duplicate`, \{ folder: projectFolderOf\(value\), name: value \}\)/);
  assert.match(body, /return projectNameProblem\(error\)/);
  assert.match(app, /if \(act === 'duplicate'\) duplicateProject\(id\)/);
  const helpers = app.slice(app.indexOf('const projectFolderOf'), app.indexOf('/** A copy of the app'));
  const context: Record<string, unknown> = { ApiError: class ApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } } };
  runInNewContext(`${helpers}; this.projectFolderOf = projectFolderOf; this.projectNameProblem = projectNameProblem;`, context);
  assert.equal((context.projectFolderOf as (v: string) => string)('My  New App'), 'my-new-app');
  const ApiError = context.ApiError as new (status: number, message: string) => Error;
  assert.equal((context.projectNameProblem as (e: Error) => string)(new ApiError(409, 'a project named x already exists')), 'A project with this name already exists.');
});

test('a created or duplicated project renders at once from the create answer, then refreshes in the background', async () => {
  const start = app.indexOf('function showCreatedProject('), source = app.slice(start, app.indexOf('\n}\n', start) + 2);
  const calls: string[] = [];
  let reloaded!: () => void;
  const state = {
    projects: [{ id: 'app', section: 'core' }], layout: { sections: [{ name: 'Core', items: ['app'] }] },
    view: 'archive', search: 'x', selected: 'app',
  };
  const storage = new Map<string, string>();
  const context: Record<string, unknown> = {
    state, CSS: { escape: (value: string) => value }, document: { querySelector: () => ({ scrollIntoView() { calls.push('scroll'); } }) },
    localStorage: { setItem: (key: string, value: string) => storage.set(key, value) },
    renderProjects: () => calls.push(`list:${state.selected}`), renderDetail: (changed: boolean) => calls.push(`detail:${state.selected}:${changed}`),
    renderRun: () => calls.push(`run:${state.selected}`), syncEmptyProjectUi: () => calls.push('empty'),
    loadWorkspace: () => { calls.push('workspace'); return Promise.resolve(); },
    loadProjects: () => { calls.push('reload'); return new Promise<void>(resolve => { reloaded = resolve; }); },
    report: (error: unknown) => { throw error; },
  };
  runInNewContext(`${source}; this.showCreatedProject = showCreatedProject;`, context);
  (context.showCreatedProject as (p: unknown) => void)({ id: 'app-copy', section: 'core', manifest: { name: 'App copy' } });
  // Everything that draws the selection ran synchronously, before any network answer.
  assert.deepEqual(calls.slice(0, 5), ['list:app-copy', 'detail:app-copy:true', 'run:app-copy', 'empty', 'scroll']);
  assert.deepEqual([...state.projects.map(p => p.id)], ['app', 'app-copy']);
  assert.deepEqual(JSON.parse(JSON.stringify(state.layout.sections)), [{ name: 'Core', items: ['app', 'app-copy'] }]);
  assert.equal(state.view, 'projects');
  assert.equal(state.search, null);
  assert.equal(storage.get('panel.selected'), 'app-copy');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.slice(5), ['workspace', 'reload']);
  reloaded();
  // A project in a section the layout does not list yet gets that section; Unsorted ones stay out of the layout.
  (context.showCreatedProject as (p: unknown) => void)({ id: 'other', section: 'tools' });
  (context.showCreatedProject as (p: unknown) => void)({ id: 'loose', section: 'unsorted' });
  assert.deepEqual(JSON.parse(JSON.stringify(state.layout.sections.map(s => [s.name, s.items]))), [['Core', ['app', 'app-copy']], ['tools', ['other']]]);
});

test('New project and Duplicate show progress on the dialog button and no longer wait for the full reload', () => {
  for (const [fn, busy] of [['async function newProject(', 'Creating…'], ['async function duplicateProject(', 'Duplicating…']] as const) {
    const start = app.indexOf(fn), body = app.slice(start, app.indexOf('\n}\n', start));
    assert.ok(body.includes(`busyLabel: '${busy}'`), fn);
    assert.match(body, /showCreatedProject\(project\);/, fn);
    assert.doesNotMatch(body, /await loadProjects\(\)/, fn);
  }
  const ask = app.slice(app.indexOf('function ask('), app.indexOf('const action = (fn)'));
  assert.match(ask, /if \(busyLabel\) \{ okBtn\.textContent = busyLabel; okBtn\.setAttribute\('aria-busy', 'true'\); \}/);
  assert.match(ask, /okBtn\.textContent = ok; okBtn\.removeAttribute\('aria-busy'\);/);
});
