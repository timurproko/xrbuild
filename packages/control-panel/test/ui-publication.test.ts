import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { appSource } from './app-source.ts';
const ui = path.resolve(import.meta.dirname, '..', 'ui');
test('Publish and Build separate publication from package actions without a standalone web build button', async () => {
  const app = await appSource();
  const index = await fs.readFile(path.join(ui, 'pages/index.html'), 'utf8');
  const platformSave = app.slice(app.indexOf('async function writePlatformChoice'), app.indexOf('const platformFlow = createPlatformAdapters'));
  // Platform presses, queued writes and rebases are decided by platform-state.js; platform-adapters.js performs them.
  const [platformState, platformAdapters] = await Promise.all(['shared/models/platform-state.ts', 'shared/models/platform-adapters.ts'].map((file) => fs.readFile(path.join(ui, file), 'utf8')));
  assert.match(app, /const actionName = published && versioned \? 'update' : 'publish';/, 'a release-capable publisher updates in place; a legacy publisher publishes again; the form has no Unpublish');
  assert.doesNotMatch(app, /id="act-unpublish"/, 'Unpublish is the Live row button only');
  assert.match(app, /actionName === 'publish' \|\| actionName === 'update' \? canPublish && versionValid/, 'Publish and Update availability remains state-specific');
  assert.match(app, /const OPERATION_LABELS = \{ publish: 'Publishing…', update: 'Publishing…', activate: 'Activating…', 'delete-release': 'Deleting…', unpublish: 'Unpublishing…' \}/, 'running publication operations retain explicit accessible labels');
  assert.match(app, /async function confirmNewVersion\(p, request\)[\s\S]*if \(!releases\) return true;[\s\S]*title: `Publish \$\{request\.version\} version\?`, message: `\$\{p\.manifest\.name\} will be built from your current source at`, address: destination, ok: 'Publish'/, 'publishing a new version asks first, naming the version in the title and the address on its own line; legacy publishers skip the dialog');
  assert.doesNotMatch(app, /aria-label="\$\{actionLabel\}"/, 'a busy action keeps its visible label as its name; the status text is on the spinner');
  assert.match(app, /raw: true, disabled: pending \|\| checking \|\| !publisherNames\.length/, 'Publisher stays selectable while published so every destination keeps its own workflow; it locks only while checking or a publication job runs');
  assert.match(app, /const selectedSlug = published && typeof status\?\.deployedSlug === 'string'[\s\S]*\? status\.deployedSlug[\s\S]*typeof pub\.slug === 'string'/, 'the disabled field shows the actual deployed slug, including an empty root route');
  assert.doesNotMatch(app, /id="act-unpublish" class="nav-search-btn compact-icon"/, 'the published row no longer uses a trash action');
  assert.match(app, /j\.kind === 'publication' && \(j\.state === 'queued' \|\| j\.state === 'running'\)[\s\S]*renderDetail\(\)/, 'queued and running publication jobs refresh the selected Build surface');
  assert.match(app, /prev\?\.state === 'running' && j\.state === 'done'\) finishPublicationJob\(j\)/, 'successful publication completion applies immediate UI feedback');
  assert.match(app, /publicationOverrides\.set\(key, override\)[\s\S]*renderDetail\(true\)/, 'the button and deployment list update before status polling');
  assert.match(app, /expiresMs: Date\.now\(\) \+ 5000/, 'optimistic publication state has a bounded lifetime');
  assert.match(app, /publicationOverrides\.set\(key, override\)[\s\S]*for \(const delay of \[350, 1000, 2000\]\)/, 'status refresh catches up with the optimistic publication state');
  assert.doesNotMatch(app, /showProgressDialog\('publication'/, 'publication jobs do not open a blocking progress dialog');
  assert.doesNotMatch(app, /name="publication\.enabled"/);
  assert.doesNotMatch(app, /publication is not enabled/);
  assert.match(app, /options: publisherNames/, 'publisher choices contain installed publishers only');
  assert.doesNotMatch(app, /options: \['', \.\.\.publisherNames\]/, 'there is no empty Select publisher choice');
  assert.doesNotMatch(app, /<select name="publication\.publisher"/);
  assert.match(app, /new URL\(item\.origin\)\.hostname/, 'publisher choices show their actual origin hostname');
  assert.match(app, /catch \{ return item\.label \?\? item\.name; \}/, 'unexpected invalid origins retain a readable fallback');
  assert.match(app, /\[item\.name, publisherDisplayName\(item\)\]/, 'hostname display does not change the stable saved publisher name');
  assert.match(app, /const routes = \{ \.\.\.previous\?\.routes \};[\s\S]*typeof previous\.slug === 'string'[\s\S]*routes\[previous\.publisher\] = previous\.slug;/, 'switching publishers remembers named and empty root slugs');
  assert.match(app, /Object\.hasOwn\(routes, publisher\)[\s\S]*\? routes\[publisher\][\s\S]*: enteredSlug/, 'a selected provider restores its remembered slug without replacing an empty root value');
  assert.match(app, /const destination = switchingPublisher \? p\.publicationDestinations\?\.\[m\.publication\.publisher\][\s\S]*status: switchingPublisher \? destination\?\.status \?\? null : previousPublication\?\.status \?\? null/, 'publisher switching immediately uses preloaded provider-specific status');
  assert.match(app, /const sequence = \+\+projectsLoadSequence[,;][\s\S]*if \(sequence !== projectsLoadSequence\) return;/, 'superseded project refreshes cannot repaint an older publisher selection');
  assert.match(app, /state\.savingPublication\.get\(project\.id\) \?\? state\.publicationJobViews\.get\(project\.id\)[\s\S]*publication: structuredClone\(pending\.publication\)/, 'background refreshes retain the selected publication destination while saving or running a job');
  assert.match(app, /state\.publicationJobViews\.delete\(p\.id\);[\s\S]*state\.savingPublication\.set\(p\.id, publicationSave\)[\s\S]*p\.manifest = m;[\s\S]*renderDetail\(true\)/, 'a new publisher choice replaces any completed-job pin and renders before persistence');
  assert.match(app, /const savingDestination = state\.savingPublication\.has\(p\.id\);[\s\S]*const actionEnabled = !savingDestination/, 'publication actions cannot target the previously persisted provider during a selection save');
  assert.match(app, /async function startPublicationJob[\s\S]*state\.publicationJobViews\.set\(p\.id, view\)[\s\S]*api\('POST', `\$\{projectUrl\(p\.id\)\}\/\$\{route\}`[\s\S]*view\.jobId = job\.id/, 'publication actions pin the selected provider before their queued or running job is returned');
  assert.match(app, /const \{ publication, target \} = publicationJobTarget\(active, p\?\.manifest\?\.publication\);[\s\S]*setPublicationJobView\(p\.id, j\.id, publication, status, target\)/, 'publication job events retain the queued provider and slug selected by the user');
  assert.match(app, /function publicationJobTarget\(job, manifestPublication\) \{\r?\n  const publication = job\?\.publication \?\? manifestPublication;\r?\n  if \(job\?\.operation === 'unpublish' && manifestPublication && publication\?\.publisher !== manifestPublication\.publisher\)/, 'an unpublish from a Live row works on that publisher while the form keeps its own');
  assert.match(app, /function setPublicationJobView\(projectId, jobId, publication, status, target = publication\?\.publisher\) \{[\s\S]*state\.publicationJobViews\.set\(projectId, \{ jobId, publication: structuredClone\(publication\), status, releaseId, target \}\);/, 'a job view keeps the provider, slug, the release it works on and its target publisher');
  assert.match(app, /const jobView = state\.publicationJobViews\.get\(job\.projectId\);[\s\S]*const publisher = jobView\?\.target \?\? publicationJobTarget\(job, p\?\.manifest\?\.publication\)\.target \?\? publication\?\.publisher;/, 'publication completion updates the job\'s own provider instead of selecting another provider');
  assert.match(app, /job\.state === 'queued' \|\| job\.state === 'running'[\s\S]*Number\(b\.state === 'running'\)/, 'the executing publication takes precedence over later queued work for the same project');
  assert.match(app, /activePublicationJobs[\s\S]*const \{ publication, target \} = publicationJobTarget\(job, project\?\.manifest\?\.publication\);[\s\S]*setPublicationJobView\(project\.id, job\.id, publication, status, target\)/, 'reloading restores queued publication identity from the jobs API');
  assert.match(app, /async function rebasePublicationSettings[\s\S]*api\('GET', projectUrl\(p\.id\)\)[\s\S]*\.\.\.latest\.manifest[\s\S]*publication: \{ \.\.\.desired[\s\S]*mtimeMs: latest\.manifestMtimeMs/, 'a stale publication edit rebases only publication data onto current settings');
  assert.match(app, /editingPublication && error instanceof ApiError && error\.status === 409[\s\S]*await rebasePublicationSettings\(p, m\.publication\)/, 'Publisher and Slug conflicts retry automatically');
  assert.doesNotMatch(app, /Settings changed on disk/, 'publication and ordinary settings never open the generic conflict dialog');
  assert.match(app, /if \(editingPublication\) saved = await rebasePublicationSettings\(p, m\.publication, \['publication-route'\]\)/, 'confirmed route moves also use the latest manifest');
  assert.match(app, /tone: reachable \? 'ok' : 'warn',\r?\n      tooltip: reachable \? '' : `Not served right now\. \$\{reason\}`,/, 'a live row says whether it is served by its edge bar alone, the reason as its tooltip');
  assert.doesNotMatch(app, /publication-live-state/, 'no dot before the address');
  assert.match(app, /url\.replace\(\/\^\[a-z\]\[a-z0-9\+\.-\]\*:\\\/\\\/\/i, ''\)/, 'the address is shown without its scheme');
  assert.doesNotMatch(app, /publication-history|publication-deployment/, 'published routes are not repeated in a green result block');
  assert.doesNotMatch(app, /title: esc\(p\.manifest\.name\)/, 'publication blocks no longer repeat the project title');
  assert.doesNotMatch(app, /<h2>Published<\/h2>/);
  assert.match(app, /\/build-web/);
  assert.match(app, /\/package/);
  assert.doesNotMatch(app, /id="act-package"[^>]*title=/, 'Build package has no tooltip');
  assert.doesNotMatch(app, /id="act-web"/);
  assert.doesNotMatch(app, /function webBuildStatus/);
  assert.doesNotMatch(app, />last \$\{esc\(pkg\.lastPackaged\)\}</);
  assert.match(await fs.readFile(path.join(ui, 'pages/style.css'), 'utf8'), /\.settings-toolbar \{ display: grid; grid-template-columns: minmax\(0, auto\) 1fr auto; align-items: end;/, 'run options align with the titled tab row');
  assert.match(app, /const packaging = p\.packagingChoices\?\.\[/, 'every Platform choice uses preloaded packaging details');
  assert.match(app, /project = \{ \.\.\.project, manifest: next, packaging, publication: target === 'webxr' && !next\.platform \? project\.publicationStandalone/, 'standalone publication controls are preloaded before rendering');
  assert.match(platformState, /effects: \[\{ type: 'preview-platform', projectId, choice \}, \{ type: 'write-platform', projectId, surface, choice \}\]/, 'Platform controls render before their save completes (the write names the tab it was pressed on)');
  assert.match(platformState, /const queued = \{ surface: event\.surface, choice: event\.choice, requests: \[\.\.\.\(write\.queued\?\.requests \?\? \[\]\), event\.request\] \};[\s\S]*?type: 'preview-platform', projectId, choice: event\.choice/, 'rapid Platform clicks render immediately and replace the queued choice');
  assert.match(platformState, /if \(queued && \(queued\.choice !== write\.choice \|\| queued\.surface !== write\.surface\)\)[\s\S]*?startWrite\(state, projectId, queued\.surface, queued\.choice, queued\.requests\)/, 'only the latest queued Platform choice is persisted after the active save');
  assert.match(app, /async function rebasePlatformChoice[\s\S]*api\('GET', projectUrl\(p\.id\)\)[\s\S]*platformChoiceManifest\(p, latest\.manifest, choice\)[\s\S]*mtimeMs: latest\.manifestMtimeMs/, 'a stale Platform save rebases the choice onto current settings');
  assert.match(platformState, /const \{ surface, choice: rebasing \} = write\.queued \?\? write/, 'a conflicting Platform save retries the latest queued choice');
  assert.match(platformSave, /async function rebasePlatformWrite\(projectId, surface, choice\) \{\s*if \(surface === 'build'\) await rebasePlatformChoice\([\s\S]*?else await saveRunPlatform\(/);
  assert.doesNotMatch(platformSave, /Settings changed on disk/, 'background Platform saves never open the generic conflict dialog');
  assert.doesNotMatch(app, /state\.savingPlatform === p\.id \|\| button\.disabled/, 'a pending save does not ignore later Platform clicks');
  assert.match(app, /restore: \(\{ project \}\) => renderPlatformChange\(project\.id, false\)/, 'a failed Platform save shows the controls of what the panel has saved again');
  assert.match(platformAdapters, /if \(effects\.some\(other => other\.type === 'write-platform' && other\.projectId === p\.id\)\) bases\.set\(p\.id, io\.snapshot\(p\)\)/);
  assert.doesNotMatch(app, /<legend>Platform/);
  assert.doesNotMatch(app, /class="row settings-header"/);
  assert.match(app, /Unpublish WebXR app\?/);
  assert.match(app, /title: 'Move published route\?', message: `\$\{error\.message\} The old route is not kept automatically\.`, ok: 'Move'/, 'route move confirmation uses polished copy and a compact action label');
  assert.match(app, /`action-button \$\{danger \? 'danger-solid' : 'primary'\}`/, 'dialog confirmation actions share button dimensions');
  assert.match(app, /function projectFolderAction[\s\S]*surface === 'publish'\) return null;/, 'Publish omits the folder menu item');
  assert.doesNotMatch(app, /publicationHeroLink|id="publication-links"/, 'no header address or destination menu');
  assert.doesNotMatch(app, /publication-result good/, 'the large success block is not repeated below');
  assert.match(app, /document\.addEventListener\('contextmenu', \(event\) => event\.preventDefault\(\)\)/, 'the browser context menu is suppressed outside panel-owned actions');
  assert.doesNotMatch(app, /no-package-fields/);
  assert.doesNotMatch(app, /<h2>Built packages<\/h2>/);
  assert.doesNotMatch(app, /note: ago\(k\.builtMs\)/);
  assert.doesNotMatch(app, /k\.version \?\? '\?'/);
  assert.match(app, /pkg\.channel === channel && \(pkg\.id === packageId \|\| pkg\.id === null\)/, 'package history follows the current package channel and identity, and keeps a package whose identity cannot be read');
  assert.match(app, /if \(!p\.packaging\?\.setupSupported\) return \{ state: 'ready' \}/, 'legacy packagers keep the normal action');
  assert.match(app, /if \(platformFlow\.saving\(p\.id\)\) return \{ state: 'checking' \}/, 'an unsaved Platform selection does not check the previous packager');
  assert.match(app, /state\.packageSetupChecks\.get\(key\) !== request\) return null/, 'outdated prerequisite responses cannot repaint the selected Platform');
  assert.match(app, /if \(acceptTerms && !\(await ask\([\s\S]*link: status\.termsUrl[\s\S]*Accept and install/, 'third-party terms require explicit consent and a link');
  assert.match(app, /showProgressDialog\('setup', job\)/, 'installation gets its own live-log progress state');
  const consoleSource = await fs.readFile(path.join(ui, 'features/console/console.ts'), 'utf8');
  assert.match(consoleSource, /const \{ jobs: list, latestMaintenance[^}]*\} = await get\('\/api\/jobs'\);[\s\S]*?for \(const j of list\) jobs\.set\(j\.id, snapshotJob\(j, jobs\.get\(j\.id\)\)\);/, 'reloading restores queued and running jobs through the snapshot merge');
  const { mergeJobSnapshot } = await import('../ui/shared/models/job-lines.ts');
  const savedJob = { id: 1, instance: 'job-1', kind: 'package', state: 'running', lines: ['pipeline: stage'] };
  assert.deepEqual(mergeJobSnapshot(savedJob, { ...savedJob, lines: [] }).lines, savedJob.lines, 'the merge restores saved log lines when the live stream has none');
  assert.deepEqual(mergeJobSnapshot(savedJob, { ...savedJob, instance: 'job-2', lines: ['another job'] }).lines, savedJob.lines, 'old panel output cannot be adopted by a new job');
  assert.match(app, /console: \{ jobs: state\.jobs, events: false \}/, 'the console fills the page\'s own jobs store');
  assert.match(app, /j\.kind === 'packager-setup' && j\.state === 'running'/, 'a restored setup job disables duplicate setup actions');
  assert.match(await fs.readFile(path.join(ui, 'features/console/console.ts'), 'utf8'), /const JOB_TONES(?:: Record<string, string>)? = \{ queued: 'warn', running: 'success'/, 'the console exposes queued publication jobs separately from running work');
  assert.match(await fs.readFile(path.join(ui, 'design-system/status-words.ts'), 'utf8'), /queued: \{ word: 'Queued', tone: 'busy' \}, running: \{ word: 'Running', tone: 'run' \}/, 'queued jobs use a distinct non-running state');
  assert.match(app, /\[\.\.\.statuses\]\.map\(\(\[publisher, status\]\) => effectivePublicationStatus\(p, publisher, status\)\?\.state\)/, 'idle sidebar publication state includes optimistic completion instead of waiting for polling');
  assert.match(app, /state\.jobs\.set\(job\.id,[\s\S]*renderJobsSoon\(\);[\s\S]*renderProjects\(\);[\s\S]*renderDetail\(\);/, 'an accepted publication request paints its sidebar job state immediately');
  assert.match(app, /state\.publicationOverrides\.set\(key, override\);[\s\S]*renderProjects\(\);[\s\S]*renderDetail\(true\)/, 'successful publication completion paints the final sidebar state before publisher polling');
  assert.match(app, /j\.kind === 'publication' && \(j\.state === 'queued' \|\| j\.state === 'running'\)[\s\S]*renderProjects\(\);/, 'queued-to-running publication events repaint the sidebar');
  assert.match(app, /prev\?\.state === 'running' && j\.state === 'failed'[\s\S]*publicationJobViews\.delete\(j\.projectId\)[\s\S]*renderProjects\(\);/, 'failed publication restores the prior sidebar state immediately');
  assert.match(app, /job\.state === 'done' && \(!status \|\| status\.state === 'ready' \|\| job\.result\?\.step\)\) \$\('#job-progress'\)\.close\(\)/, 'verified setup closes the dialog even after changing projects');
  assert.match(app, /progressError = status\.reason \?\? 'Package tools are not ready after setup\.'/, 'failed verification keeps the diagnostic dialog visible');
  assert.doesNotMatch(app, /No packages for this platform yet/);
  assert.match(app, /api\('DELETE', `\/api\/packages\/\$\{encodeURIComponent\(channel\)\}\/\$\{folder \? `\$\{encodeURIComponent\(folder\)\}\/` : ''\}\$\{encodeURIComponent\(file\)\}`\)/, 'a package in a version folder is deleted by its channel, version and name');
  assert.match(app, /id: 'out-path', label: 'Open package folder…'/, 'Build exposes its package folder in Project tools');
  assert.doesNotMatch(index, /id="packages"/, 'package history is not a permanent standalone card');
  assert.match(app, /\[\$\('#settings'\), \$\('#component-settings'\), \$\('#build-settings'\)\]\.filter\(Boolean\)/, 'the Build form is optional');
  assert.match(app, /showProgressDialog\('package', null\)[\s\S]*?progressJobId = job\.id/, 'package builds open the progress modal at once and attach the job');
  assert.match(app, /Package built/);
  assert.doesNotMatch(app, /built \$\{ago\(p\.webBuildMs\)\}/, 'project and Publish cards omit build-age labels');
});
test('eligible project context menus force rebuild and record its job without opening Activity', async () => {
  const app = await appSource();
  const index = await fs.readFile(path.join(ui, 'features/apps/page-menus.tsx'), 'utf8');
  assert.match(index, /<MenuItem data-act="rebuild-app" onClick=\{[^}]*\}>Rebuild<\/MenuItem>/);
  assert.match(index, /<MenuItem data-act="favicon" className="submenu-item" aria-haspopup="menu" aria-expanded="false" onClick=\{[^}]*\}>Favicon<\/MenuItem>/, 'the row menu offers the icon actions under Favicon');
  assert.match(app, /function openFaviconSubmenu\(item, id\)[\s\S]*openIconMenu\(rect\.right \+ 4, rect\.top, p\);[\s\S]*\$\('#ctx-menu'\)\.hidden = false;/, 'Favicon opens the icon menu beside the row menu, which stays open');
  assert.match(app, /if \(act === 'favicon'\) return openFaviconSubmenu/, 'choosing Favicon does not close the row menu');
  assert.match(app, /querySelector\('\[data-act="favicon"\]'\)\.hidden = !p\?\.manifest;/, 'a broken manifest offers no Favicon');
  assert.doesNotMatch(app, /#open-studio'\)\.addEventListener\('contextmenu'/, 'the project icon no longer has its own right-click menu');
  assert.match(app, /querySelector\('\[data-act="rebuild-app"\]'\)\.hidden = p\?\.manifest\?\.kind !== 'app' \|\| !p\.manifest\.scripts\?\.build/,
    'invalid, non-app and scriptless rows omit the action while live and archived apps remain eligible');
  // Exercise only rebuildApp: a whole-file regex used to match an unrelated maintenance
  // callback much later in app.js, falsely implying that background rebuild opens Activity.
  const rebuildSource = app.match(/^async function rebuildApp\(id\) \{[\s\S]*?^\}/m)?.[0];
  assert.ok(rebuildSource, 'the context-menu rebuild handler exists');
  for (const retainedLines of [[], ['output received before the POST response']]) {
    const job = { id: 42, kind: 'web-build', state: 'running', title: 'Rebuild app' };
    const jobs = new Map(retainedLines.length ? [[job.id, { ...job, lines: retainedLines }]] : []);
    const state = { jobs, activityTab: 'log' };
    const effects: string[] = [];
    let requestFails = false;
    const rebuild = runInNewContext(`(${rebuildSource})`, {
      state,
      projectUrl: (id: string) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`,
      api: async (method: string, url: string) => {
        assert.equal(method, 'POST');
        assert.equal(url, '/api/projects/core/my%20app/rebuild-app');
        if (requestFails) throw new Error('Rebuild refused');
        return job;
      },
      renderJobsSoon: () => effects.push('render'),
      openJobInActivity: () => effects.push('open'),
      showProgressDialog: () => effects.push('dialog'),
    });
    await rebuild('core/my app');
    assert.deepEqual(JSON.parse(JSON.stringify(jobs.get(job.id))), { ...job, lines: retainedLines },
      'the returned job is recorded with any output already received through job events');
    assert.deepEqual(effects, ['render'], 'background rebuild refreshes Jobs without opening Activity or a dialog');
    assert.equal(state.activityTab, 'log', 'Rebuild leaves the selected Activity tab unchanged');
    requestFails = true;
    await assert.rejects(rebuild('core/my app'), /Rebuild refused/);
    assert.deepEqual(effects, ['render'], 'a refused request propagates without repainting or navigating');
    assert.deepEqual(JSON.parse(JSON.stringify(jobs.get(job.id))), { ...job, lines: retainedLines },
      'a refused request preserves existing job output');
  }
  const consoleSource = await fs.readFile(path.join(ui, 'features/console/console.ts'), 'utf8');
  assert.match(app, /const openJobInActivity = \(jobId\) => activity\.showJob\(jobId\);/, 'opening a job opens the console on it');
  assert.match(consoleSource, /show\('jobs'\); renderJobs\(\);\r?\n    win\.requestAnimationFrame\(\(\) => \{[\s\S]*list\.scrollTop \+= card\.getBoundingClientRect\(\)\.top - list\.getBoundingClientRect\(\)\.top;[\s\S]*card\.scrollIntoView\(\{ block: 'nearest' \}\);/,
    'opening a job aligns its card header and status with the top of the Jobs viewport (behaviour: console-browser.test.ts)');
  assert.doesNotMatch(app, /rebuild-app[^\n]*(?:archived|running)/, 'eligibility does not disappear merely because an app is archived or running');
});

test('publication is offered only on the selected local project Publish surface', async () => {
  const app = await appSource();
  const index = await fs.readFile(path.join(ui, 'pages/index.html'), 'utf8');
  assert.doesNotMatch(index, /id="public-apps-open"/);
  assert.doesNotMatch(app, /remote-publications|renderRemoteDetail|\bloadRemote(?!Updates\b)\w*\b/);
  assert.match(app, /projectUrl\(p\.id\)\}\/\$\{route\}/);
});

test('project fields share responsive columns and stack only at the narrow breakpoint', async () => {
  const app = await appSource();
  const css = await fs.readFile(path.join(ui, 'pages/style.css'), 'utf8');
  const shared = await fs.readFile(path.join(ui, 'design-system/design-system.css'), 'utf8');
  assert.match(css, /\.publication-config \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/, 'Publisher and App slug use two equal columns like Display and Input');
  assert.match(css, /\.package-inline \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/, 'Package title and version use the same equal columns');
  assert.doesNotMatch(css, /\.runtime-settings > label \{ grid-column: 1 \/ -1;/, 'Display and Input keep the shared two-column grid');
  assert.match(css, /\.publication-fields \{ display: flex; flex-direction: column; gap: var\(--ds-space-12\); \}/);
  assert.match(css, /#build-settings\.has-package \.publication-fields \{ margin-top: var\(--ds-space-16\); \}/);
  assert.match(shared, /--card-head-h: 28px;/, 'one heading height for every card');
  assert.match(shared, /\.ds-card > :is\(\.row, \.ds-flex\):first-child, \.card > :is\(\.row, \.ds-flex\):first-child \{ min-height: var\(--card-head-h\); \}/, 'the project hero reserves the shared action-row height');
  assert.match(css, /#act-run, #act-stop, #act-web, #act-package, #act-publish, #act-update, #act-activate, #act-make-live \{ width: var\(--action-button-w\);/, 'all primary project actions keep the shared fixed width');
  assert.match(shared, /\.ds-spinner\.ds-spinner-small \{[^}]*width: 13px;[^}]*height: 13px;/, 'publication progress uses the shared inline spinner');assert.match(shared, /@keyframes ds-spin/, 'spinner animation belongs to the shared design system');
  assert.match(shared, /\.state\.live::before, \.state\.run::before \{[^}]*animation: ds-blink/, 'sidebar running publication state reuses the shared animated job dot');
  assert.doesNotMatch(css, /\.proj \.published \.state\.(?:ok|busy) \{/, 'sidebar publication badges do not override shared semantic colors');
  assert.doesNotMatch(css, /publication-enter|publication-leave|@keyframes publication-/, 'product CSS does not duplicate shared reveal behavior');
  assert.match(shared, /input\[aria-invalid="true"\], select\[aria-invalid="true"\] \{ border-color: var\(--ds-error\); \}/, 'inputs keep their normal surface and use only the semantic error border');
  assert.match(shared, /\.dropdown-btn\[aria-invalid="true"\] \{ border-color: var\(--ds-error\); \}[\s\S]*\.dropdown-btn\[aria-expanded="true"\], \.dropdown-btn:focus-visible/, 'dropdown errors use the same red border while focus retains the shared accent treatment');
  assert.match(shared, /\.ds-help\.field-error \{ color: var\(--ds-error\); \}/, 'field errors change only the semantic color');
  assert.match(shared, /\.ds-help\.field-error, \.ds-dialog-caption \{ font-size: var\(--ds-font-size-xs\); font-weight: var\(--ds-font-weight-regular\); line-height: var\(--ds-line-height-snug\); \}/, 'field errors retain the exact standard description typography shared with dialog captions');
  assert.doesNotMatch(shared, /\[aria-invalid="true"\][^{]*\{[^}]*var\(--ds-error-subtle\)/, 'invalid fields do not use a red-filled background');
  assert.match(shared, /input:disabled, select:disabled, textarea:disabled, input:read-only\[aria-disabled="true"\], \.dropdown-btn:disabled \{[^}]*opacity: var\(--ds-opacity-disabled\);/, 'disabled inputs, published read-only inputs and dropdowns share one muted look');
  assert.match(shared, /--action-button-w: 96px;/, 'confirmation actions keep the shared 96 px target');
  assert.match(shared, /\.ds-dialog-actions > button \{ min-inline-size: min\(var\(--action-button-w\), 100%\); max-inline-size: 100%;[^}]*overflow-wrap: anywhere;/, 'dialog actions stay inside the viewport and long labels can wrap');
  assert.match(shared, /\.item \.ds-icon-button:where\(:not\(\.ds-icon-button-danger\)\):hover:not\(:disabled\)/, 'ordinary item icons have a visible shared hover');
  assert.match(shared, /\.ds-icon-button\.ds-icon-button-danger:is\(:hover, :focus-visible\):not\(:disabled, \[aria-disabled="true"\]\) \{ color: var\(--ds-error\); background: var\(--ds-error-subtle\); \}/, 'item delete icons retain their shared danger hover and focus');
  assert.match(css, /\.publication-live-link \{ flex: 0 1 auto; min-width: 0; overflow: hidden; color: inherit; text-decoration: underline;[^}]*text-overflow: ellipsis; \}/, 'a long live address shortens instead of growing the row, underlined in the title colour');
  assert.match(css, /\.publication-live-tail \{ flex: none; white-space: pre; \}/, 'the version and age are never cut');
  assert.match(css, /\.publication-live-section \.item \.title \{ display: flex; min-width: 0; white-space: nowrap; \}/, 'the live title only lays out its address and tail: its text style is the Builds title');
  assert.match(css, /\.publication-config \{[^}]*align-items: start;/, 'publication field titles remain top-aligned when one field has an error');
  assert.doesNotMatch(css, /\.publication-action/, 'publication actions live in the hero instead of the fields grid');
  assert.match(css, /\.settings-toolbar \+ \.runtime-settings \{ margin-top: var\(--ds-space-12\); \}/);
  assert.match(css, /\.package-history \{/);
  assert.doesNotMatch(css, /\.publication-history/, 'the URL is not repeated in a result block');
  assert.doesNotMatch(css, /@media \(max-width: 720px\)/, 'fields keep their columns; below the minimum width the page scrolls');
  assert.doesNotMatch(css, /\.publication-fields[^}]*border-top/);
});
