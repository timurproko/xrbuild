import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { appSource } from './app-source.ts';
import { pluginApiPath } from '../src/plugin-api-location.ts';
import { Panel } from '../src/panel.ts';
import { runDotPhase } from '../ui/features/shell/run-status.js';

const ui = path.resolve(import.meta.dirname, '../ui');

test('project 2D mode replaces global camera settings and keeps the remaining controls explicit', async t => {
  const [html, app, navigation, style, design, panel, server, fullscreenHtml, fullscreenApp] = await Promise.all([
    ...['pages/index.html', 'pages/app.js', 'features/shell/navigation.js', 'pages/style.css', 'design-system/design-system.css'].map((file) => /(?:^|\/)app\.js$/.test(file) ? appSource() : fs.readFile(path.join(ui, file), 'utf8')),
    Promise.all(['../src/features/run/launch-core.ts', '../src/panel.ts'].map(file => fs.readFile(path.resolve(import.meta.dirname, file), 'utf8'))).then(parts => parts.join('\n')),
    fs.readFile(path.resolve(import.meta.dirname, '../src/server.ts'), 'utf8'),
    fs.readFile(path.join(ui, 'pages/fullscreen-preview.html'), 'utf8'),
    fs.readFile(path.join(ui, 'pages/fullscreen-preview.js'), 'utf8'),
  ]);
  // Run's own fields (Display, Input, Fullscreen, Camera Projection, Dev server) are declared data drawn by one renderer.
  const [declarations, page] = await Promise.all(['shared/models/platform-declarations.ts', 'shared/models/run-page-model.ts'].map((file) => /(?:^|\/)app\.js$/.test(file) ? appSource() : fs.readFile(path.join(ui, file), 'utf8')));
  assert.match(html, /id="global-settings"/);
  assert.match(navigation, /id:'settings',label:'Settings'/);
  assert.doesNotMatch(app, /camera-channel-options|camera-projection-options|Camera projection|saveCameraProjection|globalSettings/);
  assert.doesNotMatch(server, /readGlobalSettings|saveGlobalSettings|settings-changed/);
  assert.doesNotMatch(panel, /XRB_DISTRIBUTION_CHANNEL|XRB_CAMERA_PROJECTION|appBuildContext/);
  const root = await temporaryDirectory(t, { prefix: 'camera-env' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace);
  const running = new Panel(core, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
  onTeardown(t, () => running.dispose());
  assert.deepEqual(running.appEnv(), { XRB_CORE: core, XRB_PLUGIN_API: pluginApiPath(core) }, 'an app script gets its core tree and plugin API, never a camera or channel key');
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
  assert.match(design, /\.run-dot\.running \{ background: var\(--ds-success\); box-shadow: var\(--ds-shadow-halo-success\); \}/);
  assert.deepEqual(['Running', 'Paused', 'Stopping', 'Launching'].map(runDotPhase),
    ['running', 'paused', 'stopping', 'launching'], 'the list bulb follows the header status tone');
  assert.doesNotMatch(html, /id="project-heading"|>Activity<\/h2>/);
  assert.match(declarations, /const DEV = Object\.freeze\(\{ id: 'dev', label: 'Dev server'[\s\S]*?preset: false, summary: false, placement: 'platform-row'/, 'only Dev server stays on the Platform row, never in the dialog');
  assert.doesNotMatch(app, /runParameterHtml\(p, \{ dialog: true \}\)/, 'no Run adjust dialog: Settings holds these fields');
  assert.match(app, /const surfaceKey = \(\) => 'panel\.surface'/);
  // Opening a tab goes through the platform flow, before any per-surface form handling, and saves no platform.
  const selectSurface = app.slice(app.indexOf('async function selectProjectSurface(p, surface) {'), app.indexOf('\n}\n', app.indexOf('async function selectProjectSurface(p, surface) {')));
  assert.match(app, /const choosePlatform = \(p, surface, choice\) => platformFlow\.press\(p, surface, choice\);/);
  assert.doesNotMatch(selectSurface, /choosePlatform\(|runSettings\./, 'opening Publish from a Headset app replaces no saved platform');
  assert.match(selectSurface, /await platformFlow\.switchSurface\(p, surface\);[\s\S]*if \(surface === 'publish' && projectSurface\(p\) === 'publish'/);
  assert.doesNotMatch(selectSurface, /writePlatformChoice\(|rebasePlatformChoice\(|selectPlatform\(|settingsWriter\.enqueue\(/, 'surface selection cannot bypass the platform flow');
  assert.match(style, /\.project-workflow-tabs \{ margin-bottom: var\(--ds-space-4\); \}/);
  assert.doesNotMatch(style, /\.project-hero-top \{/, 'the app icon and name live in the header, not a title row in the card');
  assert.match(design, /\.ds-tabs\.ds-tabs-compact/);
  // Item 31: a live view switch is temporary like any run-time change, so it never saves the camera choice.
  assert.match(app, /if \(effects\.live\) \{[\s\S]*?followRunningView\(p, edit\.preference, input\);\s*after\(\);\s*return;/);
  assert.doesNotMatch(app, /\$\{publicationLink\}/, 'the header shows no published address: the Publish tab\'s Live list does');
  assert.match(app, /function projectFolderAction[\s\S]*id: 'out-path'[\s\S]*id: 'open-dir'/);
  const general = await fs.readFile(new URL('../ui/features/settings/sections/general.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /function runSwitch[^}]*debugSelect/, 'the Debug profile belongs to its own card header');
  assert.match(declarations, /forced: \{ when: EXTERNAL, value: true, reason: '3D displays always run fullscreen\.' \}/);
  assert.match(html, /<div id="display-menu" class="menu ds-menu" role="menu" aria-label="Display actions" hidden><\/div>/);
  assert.match(await fs.readFile(new URL('../ui/features/apps/page-menus.tsx', import.meta.url), 'utf8'), /data-act="refresh-displays" onClick=\{[^}]*\}>Refresh displays/);
  assert.match(app, /name="display"[\s\S]*closest\('\.dropdown'\)[\s\S]*contextmenu/);
  assert.match(app, /mountDisplayMenu\(\$\('#display-menu'\)[\s\S]*await loadMonitors\(\);[\s\S]*renderDetail\(false\);/);
  assert.doesNotMatch(app, /refreshedDesktopDisplay/, 'refreshing the displays never replaces the chosen one');
  assert.match(app, /viewSwitchable: started && !!run\.channelUrl && \(!run\.switchView \|\| !!run\.switchable\)/);
  assert.match(declarations, /Camera projection is perspective when on and orthographic \(flat\) when off\./);
  assert.match(app, /previewPath[\s\S]*app-preview-projection/);
  assert.match(panel, /url\.searchParams\.set\('app-camera', projection\)[\s\S]*url\.searchParams\.set\('app-preview-route', route\)/);
  assert.match(app, /signalPreviewProjection\(p, preference\.value\)/);
  assert.match(app, /sessionStorage\.getItem\(previewTokenKey\(p\)\)[\s\S]*api\('POST', '\/api\/preview\/projection', \{ route, token, projection \}\)/);
  assert.match(page, /if \(field\.group === 'platform-row'\) return \{ id: `act-\$\{field\.id\}`/, 'Dev server keeps its act-dev id');
  assert.match(page, /\{ labelId, id: `act-\$\{field\.id\}`, attributes: \{\} \}/, 'Fullscreen and Camera Projection keep their act- ids on Run');
  assert.match(app, /general: generalModel\(p, rp, \{ renderShown: !!render \}\)/, 'the remaining Run fields are in the Runtime section');
  assert.match(declarations, /id: 'display', label: 'Output', control: 'dropdown', optionSource: 'displays'[\s\S]*id: 'display', label: 'Output', control: 'dropdown', optionSource: 'monitors'/);
  assert.match(general, /<div className="settings-grid ds-field-grid inline runtime-settings">[\s\S]*registerSection\(\{ key: 'general'/);
  assert.doesNotMatch(app, /openPreviewTarget|window\.open/);
  assert.match(app, /function startManagedRun\(p, mode, flat, request(?:, \{ headset = false(?:, attempt = null)? \} = \{\})?\)[\s\S]*phase: 'starting'[\s\S]*await request\((?:attempt)?\)[\s\S]*await loadRun\(\)/);
  assert.match(app, /function stopManagedRun\(\)[\s\S]*phase: 'stopping'[\s\S]*api\('POST', '\/api\/run\/stop'\)[\s\S]*await loadRun\(\)/);
  // The header can Stop a Headset launch; other starts and all stops disable the control.
  assert.match(app, /const pending = running && \(state\.run\?\.phase === 'starting' && !state\.run\.headset \|\| state\.run\?\.phase === 'stopping'\);[\s\S]*disabled: (?:state\.lastKnown \|\| )?pending \|\|/);
  assert.match(app, /async function startProjectRun[\s\S]*withRunReceipt\(p\.id, receipt => (?:assertPressLive\(current\) \?\? )?api\('POST', `\$\{projectUrl\(p\.id\)\}\/\$\{headset \? 'headset-run' : 'preview'\}`, \{ receipt, mode, token,\s*\.\.\.\(headset \? \{ connection: headsetConnection\(\), clickedAt, sentAt: Date\.now\(\), clientSteps: steps \} : \{\}\) \}\)[\s\S]*withRunReceipt\(p\.id, \(receipt\) => (?:assertPressLive\(current\) \?\? )?api\('POST', `\$\{projectUrl\(p\.id\)\}\/run`, \{\s*receipt, mode/, 'a launch names the saved settings, never values of its own');
  assert.doesNotMatch(app, /Enter fullscreen|requestFullscreen/);
  // The Browser preview's window is launched from its own module (moved out of panel.ts).
  assert.match(await fs.readFile(path.resolve(import.meta.dirname, '../src/preview-browser.ts'), 'utf8'), /Get-NetTCPConnection[\s\S]*--window-position[\s\S]*--kiosk/);
  assert.match(fullscreenHtml, /iframe[^>]+xr-spatial-tracking/);
  assert.match(fullscreenApp, /BroadcastChannel\('app-preview-projection'\)[\s\S]*postMessage\(\{ \.\.\.event\.data, token \}/);
  assert.match(app, /api\('POST', '\/api\/run\/view', \{ flat: preference\.value \}\)/);

  const { settingsFilters } = await import('../ui/shared/models/plugin-model.ts');
  assert.deepEqual([...settingsFilters([{ id: 'tracker', settings: [{}] }] as any[]).ids], ['all', 'control-panel', 'tracker'], 'All leads when a plugin has settings');
  assert.deepEqual([...settingsFilters([]).ids], ['control-panel'], 'Apps alone when none has');
  assert.match(app, /\{ id: 'all', name: 'All', meta: 'Settings'/);
  assert.match(app, /\{ id: 'control-panel', name: 'Apps', meta: 'Core'/);
  assert.doesNotMatch(app, /state\.appSettings|app-preferences|\/api\/app-settings/);
  assert.match(app, /requestedFilter && !filters\.has\(requestedFilter\)[\s\S]*searchParams\.delete\('module'\)/);
  assert.match(await fs.readFile(path.resolve(ui, 'features/plugins/plugin-settings.tsx'), 'utf8'), /data-plugin-settings=/);
  assert.match(app, /panelSettings/);
  assert.match(style, /settings-toolbar \.display-options \{[^}]*gap: var\(--ds-space-chip\);/);
  assert.doesNotMatch(style, /\.display-field|\.refresh-displays/);
  assert.doesNotMatch(style, /settings-camera-field/);
  assert.match(design, /\.ds-app-bar, \.top[^}]*z-index: var\(--ds-z-chrome\)/);
  const runDock = await fs.readFile(new URL('../ui/features/apps/run-dock.tsx', import.meta.url), 'utf8');
  assert.match(html, /<div id="run-dock" class="run-dock" hidden><\/div>/);
  assert.match(runDock, /className="run-project ds-run-control" data-panel-run-control="">[\s\S]*className="ds-run-button"[\s\S]*className="ds-run-button ds-run-pause" data-run-pause=""[\s\S]*<span id="run-state" className="ds-run-status" role="status"><span className="ds-run-status-text">Ready<\/span><\/span>/,
    'the selected app header retains Start/Stop, Pause and status inside the neutral contribution mount');
  assert.match(runDock, /const label = model\.running \? 'Stop' : 'Start';/, 'the header icon flips at once with the run state');
  assert.match(app, /updateRunDock\(\{ running, hidden: !running && !runnable, title,\s*disabled: (?:state\.lastKnown \|\| )?pending \|\|/,
    'the header button stays disabled while starting or stopping');
});
