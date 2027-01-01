import { MODE_PARTS } from './mode-matrix.mjs';
import { buildNeedsFor } from './build-needs.mjs';
const specs = {
  inputs: [['hands', 'Hands only'], ['controllers', 'Controllers only'], ['both', 'Both']],
  handlook: [['vr','Hands preset · VR'], ['mr','Hands preset · MR']],
  mode: MODE_PARTS.map(l => [l.id, l.name]),
  render: [['auto','Defaults'], ['aa-on','Anti-aliasing On'], ['aa-off','Anti-aliasing Off'], ['scale-150','Render scale 150%'], ['foveation-live','Foveation 0 at startup, then 1 and 0 while running'], ['foveation-one','Foveation 1'], ['foveation-off','Foveation 0, then 1 · Anti-aliasing Off'], ['foveation-on','Foveation 0, then 1 · Anti-aliasing On, layer without depth'], ['live-layer','Anti-aliasing and Render scale while running']],
  wake: [['cable','Wake on Play and check after a timed wait']],
  headset: [['cable','Cable launch and reload'], ['wifi','Wi-Fi launch and reload']],
  'headset-package': [['library','Open from library'], ['offline','Open with Wi-Fi off'], ['ten-min','Still serving after 10 minutes']],
  hands: [['capture','Hand tracking capture']], delay: [['timeline','Hand delay timeline']],
  sync: [['on','Sync on'], ['off','Sync off']], record: [['capture','Record cameras']],
  eyewidth: [['full','Full'], ['panel','Panel'], ['visual','Visual comparison']],
  turn: [['capture','Record cameras'], ['trt','TensorRT: turn wait off and on'], ['cuda','CUDA: turn wait off and on']],
  tune: [['capture','Record cameras'], ...['Turn wait','Fresh frames','Second-hand search, depth and smoothing'].flatMap((name, i) => [['tensorrt','TensorRT'], ['cuda','CUDA']].map(([key,title]) => [`${i}-${key}`, `${name} · ${title}`]))],
  scene: ['High','Medium','Low'].map(name => [name.toLowerCase(),name]), cameraview: [['off','Camera view off'],['on','Camera view on']],
  present: [['off','Next-refresh present off'], ['on','Next-refresh present on']],
  shake: [['no-layer','No correction layer, Sync off'], ['sync-on','No correction layer, Sync on'], ...[0,50,100].map(n => [`smoothing-${n}`,`Smoothing, Prediction ${n}%`])],
  handpresets: [['first','First Hands preset'], ['second','Second Hands preset']],
  'installed-package': [['installed','Capture installed package']], launch: [['open','Open app'], ['reopen','Relaunch app'], ['stop-launching','Stop while the app is launching'], ['second-press','A second press while the app is launching'], ['monitors','Each connected monitor in turn']],
  connection: [['cable','Cable: idle, sleep, wake, Play and unplug'], ['recovery','Recovery: Cable after Wi-Fi, cable left in'], ['wifi','Wi-Fi: Play on a sleeping Quest']],
  recordings: [['capture','Photo and Hands'], ['video','Video']], 'webxr-hands': [['browser','Browser'], ['cable','Cable: MR, VR'], ['wifi','Wi-Fi: MR, VR']],
  eyes: [['cable','Cable: VR, MR, VR'], ['wifi','Wi-Fi: VR, MR, VR']],
  'voice-microphone': [['headset','Microphone, speech and Push to talk']],
  'pointer-input': [['models','Realistic models'], ['pointer','Live Pointer'], ['input','Live Input']],
};
const headset = new Set(['inputs','handlook','mode','eyes','webxr-hands','render','headset','wake','headset-package','connection','pointer-input','voice-microphone']);
/** The App launch steps a Headset run has: the readings and the three added steps are for Browser and Desktop. */
export const HEADSET_LAUNCH_PARTS = ['open', 'reopen'];
export const platformsFor = id => id === 'launch' ? ['desktop','browser','headset'] : [headset.has(id) ? 'headset' : 'desktop'];
export function partsFor(id) { return specs[id].map(([id, name]) => ({ id, name })); }
/** What `list` finds in each row, under the step `partOf` gives that row, so each step of a run shows its own result. */
export const underSteps = (rows, partOf, list) => rows.flatMap(row => list([row]).map(text => ({ part: partOf(row), text })));
/** The step of a check whose steps follow `table` in order, for a row copied from that table. */
export const stepAt = (check, table, row) => partsFor(check)[table.findIndex(entry => entry.name === row.name)]?.id;
export const prep = {
  workspace: 'Find the workspace', copy: 'Prepare the disposable app',
  fixture: 'Prepare UI Kit and check USB', build: 'Build the headset package', install: 'Transfer and install',
  verify: 'Verify the installed package', exe: 'Verify the Windows executable', bench: 'Check the camera benchmark', recording: 'Prepare a camera recording',
};
export function preparationFor(check, part) {
  if (check === 'headset-package') return [prep.fixture, prep.build, prep.install, prep.verify];
  if (check === 'installed-package') return [prep.exe];
  if (['turn','tune'].includes(check)) return part === 'all' || part === 'capture' ? [prep.bench] : [prep.bench, prep.recording];
  return check === 'record' ? [prep.workspace] : [prep.workspace, prep.copy];
}
/**
 * What a test needs installed, built or brought by Update before Play, each a group the panel lists under Prerequisites
 * and holds Play on until it is ready: 'headset-setup' (Headset setup's build tools and the test app's signing), 'adb'
 * (the Android platform-tools the panel reaches the Quest through), 'xr-build-dev' (XR Build Dev on the Quest, for the
 * steps that open the app in it), and the builds of buildNeedsFor (build-needs.mjs), which Rebuild or Update make ready.
 * A test never installs, rebuilds, updates or accepts a license in its own window.
 */
export function prerequisitesFor(check, platform, part = 'all') {
  if (check === 'headset-package') return ['headset-setup'];
  const builds = buildNeedsFor(check, part);
  if (builds.length) return builds;
  if (platform !== 'headset' || check === 'webxr-hands' && part === 'browser') return [];
  const runtime = check === 'mode' || check === 'eyes' || check === 'webxr-hands';
  return runtime ? ['adb', 'xr-build-dev'] : ['adb'];
}
/** Why a headset check cannot use the Quest it read: without Android platform-tools it names them, never an install. */
export const ADB_MISSING = 'Android platform-tools (adb) are missing.';
export const questReason = (device, fallback) => device.setup ? ADB_MISSING : device.reason ?? fallback;
export function selectedParts(check, part = 'all') {
  const parts = partsFor(check), selected = part === 'all' ? parts : parts.filter(p => p.id === part);
  if (!selected.length) throw new Error(`Unknown part for ${check}: ${part}`);
  return selected;
}
