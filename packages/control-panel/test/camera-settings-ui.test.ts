import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';

const ui = path.resolve(import.meta.dirname, '../ui');

test('project 2D mode replaces global camera settings and keeps the remaining controls explicit', async () => {
  const [html, app, navigation, style, design, panel, server, fullscreenHtml, fullscreenApp] = await Promise.all([
    ...['index.html', 'app.js', 'navigation.js', 'style.css', 'design-system.css'].map((file) => fs.readFile(path.join(ui, file), 'utf8')),
    fs.readFile(path.resolve(import.meta.dirname, '../src/panel.ts'), 'utf8'),
    fs.readFile(path.resolve(import.meta.dirname, '../src/server.ts'), 'utf8'),
    fs.readFile(path.join(ui, 'fullscreen-preview.html'), 'utf8'),
    fs.readFile(path.join(ui, 'fullscreen-preview.js'), 'utf8'),
  ]);
  // Run's own fields (Display, Input, Fullscreen, Camera Projection, Dev server) are declared data drawn by one renderer.
  const [declarations, page] = await Promise.all(['platform-declarations.js', 'run-page-model.js'].map((file) => fs.readFile(path.join(ui, file), 'utf8')));
  assert.match(html, /id="global-settings"/);
  assert.match(navigation, /id:'settings',label:'Settings'/);
  assert.doesNotMatch(app, /camera-channel-options|camera-projection-options|Camera projection|saveCameraProjection|globalSettings/);
  assert.doesNotMatch(server, /readGlobalSettings|saveGlobalSettings|settings-changed/);
  assert.doesNotMatch(panel, /XRB_DISTRIBUTION_CHANNEL|XRB_CAMERA_PROJECTION|appBuildContext/);
  assert.match(panel, /appEnv\(\)[\s\S]*XRB_CORE: this\.repo/);
  assert.match(panel, /resolveRun\(\{ operation: 'host-runtime', backend: 'native', display: selection\.display, flat \}\)/);
  assert.match(panel, /--camera-projection=\$\{runtime\.cameraProjection\}/);
  assert.match(panel, /switchView: runtime\.external/);
  assert.match(panel, /runtime\.view \? \[`--view=\$\{runtime\.view\}`\]/);
  assert.match(panel, /async preview\(p: Project, mode: RunMode[\s\S]*runner\.startPreview[\s\S]*case 'preview'/);

  // Exact key/alias precedence and copy timing execute in run-page-adapters and run-page-model tests.
  assert.match(app, /function devPreference\(p\) \{[\s\S]*runPreferenceRead\(keys, keys\.map\(key => localStorage\.getItem\(key\)\)\)[\s\S]*localStorage\.setItem\(resolved\.copy\.key, resolved\.copy\.value\)/);
  assert.doesNotMatch(app, /panel\.(flat|fullscreen|runPreset|platformSlot)\b/, 'the app\'s Run choices are kept by the panel, not by the browser');
  assert.match(app, /const devMode = \(p\) => runPreference\('dev', p\)/);
  assert.match(app, /const flatMode = \(p\) => runPreference\('flat', p\)/);
  assert.match(page, /value: index < 0 \? undefined : saved\[index\] === '1'/, 'an unsaved preference reads its declared default');
  assert.match(style, /\.run-dot\.running \{ background: var\(--ok\); box-shadow: 0 0 0 3px var\(--ok-soft\); \}/);
  assert.match(app, /return tone === 'live' \? 'running' : tone === 'paused' \? 'paused' : tone === 'stopping' \? 'stopping' : 'launching';/, 'the list bulb follows the header status tone');
  assert.doesNotMatch(html, /id="project-heading"|>Activity<\/h2>/);
  assert.match(app, /const workflowTabs = m \? `<div class="project-workflow-tabs xrb-tabs"[\s\S]*data-surface="display"[\s\S]*>Run<[\s\S]*data-surface="build"[\s\S]*>Build</);
  assert.match(app, /platformField\(buildPin \? settingsManifestFor\(m, buildPin\.choice\) : m, surface\)/);
  assert.match(app, /const displayOptions = displaySurface \? runRowHtml\(rp\)/);
  assert.match(declarations, /const DEV = Object\.freeze\(\{ id: 'dev', label: 'Dev server'[\s\S]*?preset: false, summary: false, placement: 'platform-row'/, 'only Dev server stays on the Platform row, never in the dialog');
  assert.doesNotMatch(app, /runParameterHtml\(p, \{ dialog: true \}\)/, 'no Run adjust dialog: Settings holds these fields');
  assert.match(app, /const buildSettings = !displaySurface[\s\S]*id="build-settings" class="xrb-stack/);
  assert.match(app, /const surfaceKey = \(\) => 'panel\.surface'/);
  // Opening a tab goes through the platform flow, before any per-surface form handling, and saves no platform.
  const selectSurface = app.slice(app.indexOf('async function selectProjectSurface(p, surface) {'), app.indexOf('/** Dev server is how this browser'));
  assert.match(app, /const choosePlatform = \(p, surface, choice\) => platformFlow\.press\(p, surface, choice\);/);
  assert.doesNotMatch(selectSurface, /choosePlatform\(|runSettings\./, 'opening Publish from a Headset app replaces no saved platform');
  assert.match(selectSurface, /await platformFlow\.switchSurface\(p, surface\);[\s\S]*if \(surface === 'publish' && projectSurface\(p\) === 'publish'/);
  assert.doesNotMatch(selectSurface, /writePlatformChoice\(|rebasePlatformChoice\(|selectPlatform\(|settingsWriter\.enqueue\(/, 'surface selection cannot bypass the platform flow');
  assert.match(app, /const renderPlatformChange = \(id, animate\) => \{[^\n]*animateDetailHeights\(\(\) => renderDetail\(true\)\)/);
  assert.match(style, /\.project-workflow-tabs \{ margin-bottom: 4px; \}/);
  assert.doesNotMatch(style, /\.project-hero-top \{/, 'the app icon and name live in the header, not a title row in the card');
  assert.match(design, /\.xrb-tabs\.xrb-tabs-compact/);
  // Item 31: a live view switch is temporary like any run-time change, so it never saves the camera choice.
  assert.match(app, /if \(effects\.live\) \{[\s\S]*?followRunningView\(p, edit\.preference, input\);\s*after\(\);\s*return;/);
  assert.match(app, /displayOptions \? `<div class="settings-tools"><span class="display-options">\$\{displayOptions\}/);
  assert.match(app, /const manifestButton = `[\s\S]*id="project-tools"[\s\S]*aria-label="Project tools"[\s\S]*iconSvg\('more-vertical'\)/);
  assert.match(app, /function openProjectTools[\s\S]*id="open-manifest"[\s\S]*Open JSON/);
  assert.match(app, /<div class="hero-actions">\$\{projectActions\}<\/div><\/div>/, 'Project tools stays at the identity row\'s right edge');
  assert.match(app, /const actionRow = heroButton \? `<div class="project-actions">\$\{heroButton\}<\/div>` : '';/, 'the primary action row sits below the surface content');
  assert.match(app, /data-surface="build"[\s\S]*<span class="spacer"><\/span><div class="hero-actions">__PROJECT_ACTIONS__<\/div>/, 'the tabs row ends with the project actions');
  assert.doesNotMatch(app, /\$\{publicationLink\}/, 'the header shows no published address: the Publish tab\'s Live list does');
  assert.match(app, /const projectActions = manifestButton;/);
  assert.match(app, /function projectFolderAction[\s\S]*id: 'out-path'[\s\S]*id: 'open-dir'/);
  assert.match(app, /const lock = lockedByRun \? 'inert data-locked-by-run title="Stop the running app to publish or build"' : '';/);
  assert.match(app, /const surfaceBody = lockedByRebuild \? '<p class="empty-note" data-locked-by-rebuild>Locked until rebuild\.<\/p>'\s*: lock \? `<fieldset class="xrb-locked-group" disabled>\$\{settings\}\$\{buildSettings\}\$\{actionRow\}\$\{builds\}<\/fieldset>` : `\$\{settings\}\$\{buildSettings\}\$\{actionRow\}\$\{builds\}`;/,
    'surface controls remain explicit and become disabled during a run, or replaced by the pending-rebuild notice');
  assert.match(app, /renderProjectHero\(el, `<section class="card hero project-hero">\$\{top\}<div class="project-surface-content" \$\{lock\}>\$\{surfaceBody\}<\/div><\/section>`, p\.id\)/);
  const general = await fs.readFile(new URL('../ui/react/sections/general.tsx', import.meta.url), 'utf8');
  assert.match(general, /\{groupSwitches && rows\.length \? <div className="xrb-field-switches">\{rows\}<\/div> : rows\}/, 'only plugin switches need a grouped row');
  assert.match(app, /groupSwitches: !core/);
  assert.doesNotMatch(app, /function runSwitch[^}]*debugSelect/, 'the Debug profile belongs to its own card header');
  assert.match(declarations, /forced: \{ when: EXTERNAL, value: true, reason: '3D displays always run fullscreen\.' \}/);
  assert.match(html, /id="display-menu"[\s\S]*data-act="refresh-displays"[^>]*>Refresh displays/);
  assert.match(app, /name="display"[\s\S]*closest\('\.dropdown'\)[\s\S]*contextmenu/);
  assert.match(app, /dataset\.act !== 'refresh-displays'[\s\S]*await loadMonitors\(\);[\s\S]*renderDetail\(false\);/);
  assert.doesNotMatch(app, /refreshedDesktopDisplay/, 'refreshing the displays never replaces the chosen one');
  assert.match(app, /viewSwitchable: started && !!run\.channelUrl && \(!run\.switchView \|\| !!run\.switchable\)/);
  assert.match(declarations, /Camera projection is perspective when on and orthographic \(flat\) when off\./);
  assert.match(app, /previewPath[\s\S]*app-preview-projection/);
  assert.match(panel, /url\.searchParams\.set\('app-camera', projection\)[\s\S]*url\.searchParams\.set\('app-preview-route', route\)/);
  assert.match(app, /signalPreviewProjection\(p, preference\.value\)/);
  assert.match(app, /sessionStorage\.getItem\(previewTokenKey\(p\)\)[\s\S]*api\('POST', '\/api\/preview\/projection', \{ route, token, projection \}\)/);
  assert.match(page, /if \(field\.group === 'platform-row'\) return \{ id: `act-\$\{field\.id\}`/, 'Dev server keeps its act-dev id');
  assert.match(page, /\{ labelId, id: `act-\$\{field\.id\}`, attributes: \{\} \}/, 'Fullscreen and Camera Projection keep their act- ids on Run');
  assert.match(app, /general: generalModel\(rp, \{ renderShown: !!render \}\)/, 'the remaining Run fields are Runtime\'s GENERAL section');
  assert.match(declarations, /id: 'display', label: 'Display', control: 'dropdown', optionSource: 'displays'[\s\S]*id: 'display', label: 'Display', control: 'dropdown', optionSource: 'monitors'/);
  assert.match(general, /<div className="settings-grid xrb-field-grid inline runtime-settings">[\s\S]*registerSection\(\{ key: 'general', title: 'General'/);
  assert.doesNotMatch(app, /openPreviewTarget|window\.open/);
  assert.match(app, /function startManagedRun\(p, mode, flat, request\)[\s\S]*phase: 'starting'[\s\S]*await request\(\)[\s\S]*await loadRun\(\)/);
  assert.match(app, /function stopManagedRun\(\)[\s\S]*phase: 'stopping'[\s\S]*api\('POST', '\/api\/run\/stop'\)[\s\S]*await loadRun\(\)/);
  // Run's one Start/Stop is the header's: disabled while the run starts or stops.
  assert.match(app, /const pending = running && \(state\.run\?\.phase === 'starting' \|\| state\.run\?\.phase === 'stopping'\);[\s\S]*btn\.disabled = pending \|\|/);
  assert.match(app, /async function startProjectRun[\s\S]*withRunReceipt\(p\.id, \(receipt\) => api\('POST', `\$\{projectUrl\(p\.id\)\}\/preview`, \{ receipt, mode, token \}\)\)[\s\S]*withRunReceipt\(p\.id, \(receipt\) => api\('POST', `\$\{projectUrl\(p\.id\)\}\/run`, \{\s*receipt, mode/, 'a launch names the saved settings, never values of its own');
  assert.doesNotMatch(app, /Enter fullscreen|requestFullscreen/);
  // The Browser preview's window is launched from its own module (moved out of panel.ts).
  assert.match(await fs.readFile(path.resolve(import.meta.dirname, '../src/preview-browser.ts'), 'utf8'), /Get-NetTCPConnection[\s\S]*--window-position[\s\S]*--kiosk/);
  assert.match(fullscreenHtml, /iframe[^>]+xr-spatial-tracking/);
  assert.match(fullscreenApp, /BroadcastChannel\('app-preview-projection'\)[\s\S]*postMessage\(\{ \.\.\.event\.data, token \}/);
  assert.match(app, /api\('POST', '\/api\/run\/view', \{ flat: preference\.value \}\)/);

  assert.match(app, /const filters = new Set\(\[\.\.\.\(plugins\.length \? \['all'\] : \[\]\), 'control-panel', \.\.\.plugins\.map/);
  assert.match(app, /\{ id: 'all', name: 'All', meta: 'settings'/);
  assert.match(app, /\{ id: 'control-panel', name: 'Apps', meta: 'core'/);
  assert.doesNotMatch(app, /state\.appSettings|app-preferences|\/api\/app-settings/);
  assert.match(app, /requestedFilter && !filters\.has\(requestedFilter\)[\s\S]*searchParams\.delete\('module'\)/);
  assert.match(app, /data-plugin-settings/);
  assert.match(app, /panelSettings/);
  assert.match(style, /settings-toolbar \.display-options \{ display: inline-flex; gap: 8px; \}/);
  assert.doesNotMatch(style, /\.display-field|\.refresh-displays/);
  assert.doesNotMatch(style, /settings-camera-field/);
  assert.match(design, /\.xrb-app-bar, \.top[^}]*z-index: 4/);
  assert.match(html, /id="run-dock"[\s\S]*class="run-project xrb-run-control" data-panel-run-control><button type="button" class="xrb-run-button"><\/button><button type="button" class="xrb-run-button xrb-run-pause" data-run-pause aria-label="Pause" disabled><\/button><span id="run-state" class="xrb-run-status" role="status">Ready<\/span>/,
    'the selected app header retains Start/Stop, Pause and status inside the neutral contribution mount');
  assert.match(app, /setRunButtonLabel\(btn, running \? 'Stop' : 'Start'\);[\s\S]*btn\.disabled = pending \|\|/,
    'the header icon flips at once and stays disabled while starting or stopping, never showing "..."');
});
