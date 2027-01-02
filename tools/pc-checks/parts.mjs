import { MODE_PARTS } from './mode-matrix.mjs';
import { buildNeedsFor } from './build-needs.mjs';
import { familyOf, runsStep } from './splits.mjs';
const specs = {
  environment: [['compare', 'Color and HDR']],
  inputs: [['hands', 'Hands only'], ['controllers', 'Controllers only'], ['both', 'Both']],
  handlook: [['vr','Hands preset · VR'], ['mr','Hands preset · MR']],
  mode: MODE_PARTS.map(l => [l.id, l.name]),
  render: [['auto','Defaults'], ['aa-on','Anti-aliasing On'], ['aa-off','Anti-aliasing Off'], ['scale-150','Render scale 150%'], ['foveation-live','Foveation 0 at startup, then 1 and 0 while running'], ['foveation-one','Foveation 1'], ['foveation-off','Foveation 0, then 1 · Anti-aliasing Off'], ['foveation-on','Foveation 0, then 1 · Anti-aliasing On, layer without depth'], ['live-layer','Anti-aliasing and Render scale while running']],
  wake: [['cable','Wake on Play and check after a timed wait']],
  headset: [['cable','Cable launch and reload'], ['wifi','Wi-Fi launch and reload']],
  'headset-package': [['library','Open from library'], ['offline','Open with Wi-Fi off'], ['three-min','Still serving after 3 minutes']],
  hands: [['capture','Hand tracking capture']], delay: [['timeline','Hand delay timeline']],
  sync: [['on','Sync on'], ['off','Sync off']], record: [['capture','Record cameras']],
  eyewidth: [['full','Full'], ['panel','Panel'], ['visual','Visual comparison']],
  turn: [['trt','TensorRT: 2 replay cases, wait off and on'], ['cuda','CUDA: 2 replay cases, wait off and on'], ['windows','Compare 40 and 60 seconds · TensorRT and CUDA']],
  // The step ids keep the numbers they had while Turn wait was step 0 of this test, so the steps of results saved then still read.
  tune: [['Fresh frames', 1], ['14 replay cases, under 5 min each', 2]].flatMap(([name, i]) => [['tensorrt','TensorRT'], ['cuda','CUDA']].map(([key,title]) => [`${i}-${key}`, `${name} · ${title}`])),
  scene: ['High','Medium','Low'].map(name => [name.toLowerCase(),name]), cameraview: [['off','Camera view off'],['on','Camera view on']],
  present: [['off','Next-refresh present off'], ['on','Next-refresh present on']],
  shake: [['no-layer','No correction layer, Sync off'], ['sync-on','No correction layer, Sync on'], ...[0,50,100].map(n => [`smoothing-${n}`,`Smoothing, Prediction ${n}%`])],
  handpresets: [['first','First Hands preset'], ['second','Second Hands preset']],
  'installed-package': [['installed','Capture installed package']], launch: [['open','Open app'], ['reopen','Relaunch app'], ['stop-launching','Stop while the app is launching'], ['second-press','A second press while the app is launching'], ['monitors','Each connected monitor in turn']],
  connection: [['cable','Cable'], ['recovery','Cable after Wi-Fi'], ['wifi','Wi-Fi']],
  recordings: [['capture','Photo and Hands']], 'recorder-video': [['video','Video']], 'webxr-hands': [['browser','Browser'], ['cable','Cable: MR, VR'], ['wifi','Wi-Fi: MR, VR']],
  eyes: [['cable','Cable: VR, MR, VR'], ['wifi','Wi-Fi: VR, MR, VR']],
  hvideo: [['cable','Cable: MR, VR'], ['wifi','Wi-Fi: MR, VR'], ['cap','Cable: run to the cap'], ['near-cap','Cable: Stop near the cap'], ['loss','Wi-Fi: drop while recording']],
  'voice-microphone': [['headset','Microphone, speech and Push to talk']],
  'voice-quest': [['automatic','Load times, memory, frame times and reply times'], ['spoken','Three spoken phrases']],
  'pointer-input': [['models','Realistic models'], ['pointer','Live Pointer'], ['input','Live Input']],
};
const headset = new Set(['environment','inputs','handlook','mode','eyes','hvideo','webxr-hands','render','headset','wake','headset-package','connection','pointer-input','voice-microphone','voice-quest']);
/** The App launch steps a Headset run has: the readings and the three added steps are for Browser and Desktop. */
export const HEADSET_LAUNCH_PARTS = ['open', 'reopen'];
export const platformsFor = id => id === 'launch' ? ['desktop','browser','headset'] : [headset.has(familyOf(id)) ? 'headset' : 'desktop'];
/** Every step of a family, in the order its runner takes them, whichever of its tests runs (splits.mjs). */
export function stepsOf(family) { return specs[family].map(([id, name]) => ({ id, name })); }
/** The steps of a test: its family's, less those a split leaves to the family's other tests. */
export function partsFor(id) { return stepsOf(familyOf(id)).filter(part => runsStep(id, part.id)); }
/** What `list` finds in each row, under the step `partOf` gives that row, so each step of a run shows its own result. */
export const underSteps = (rows, partOf, list) => rows.flatMap(row => list([row]).map(text => ({ part: partOf(row), text })));
/** The step of a check whose steps follow `table` in order, for a row copied from that table. */
export const stepAt = (check, table, row) => stepsOf(familyOf(check))[table.findIndex(entry => entry.name === row.name)]?.id;
/**
 * The preparation rows a test declares, each a Prerequisites row the panel makes ready before Play with its own button and
 * progress (packages/control-panel/src/debug-test-preparation.ts). After Play a test only reads the rows again and starts
 * the app: it never copies, builds, transfers, installs, exports or verifies anything in its window.
 * - 'app-copy': the test copy of the chosen app (Prepare), kept and reused while the app's sources are unchanged.
 * - 'test-package': the Embedded Headset package built from UI Kit (Build), reused while UI Kit, its saved Headset settings
 *   and XR Build are unchanged.
 * - 'test-install': that package installed and verified on the Quest connected by USB (Install).
 * - 'exe': the chosen installed Windows executable, identified beside its app.json (Verify).
 * - 'quest-wifi': Wi-Fi debugging to the Quest, switched on over the cable (Set up), for the steps that run over Wi-Fi.
 * The Quest rows ('test-install', 'quest-wifi') come after the rows that need no headset; the connected Quest is the last row.
 */
export const PREPARATION = Object.freeze({ 'app-copy': 'Test copy of the app', 'environment-color-package': 'Color package', 'environment-hdr-package': 'HDR package', 'test-package': 'Test app package', 'test-install': 'Test app on the Quest', exe: 'Windows executable', 'quest-wifi': 'Wi-Fi to the Quest' });
const WIFI_PARTS = { headset: ['wifi'], connection: ['recovery', 'wifi'], eyes: ['wifi'], hvideo: ['wifi', 'loss'], 'webxr-hands': ['wifi'] };
/** A step that runs over Wi-Fi alone, with no cable: its last Prerequisites row is the Quest connected over Wi-Fi. */
export const wifiOnly = (check, part = 'all') => part === 'wifi' && ['eyes', 'webxr-hands'].includes(check) || ['hvideo-wifi', 'hvideo-loss'].includes(check);
export function preparationFor(check, platform, part = 'all') {
  const family = familyOf(check);
  if (family === 'environment') return ['app-copy', 'environment-color-package', 'environment-hdr-package'];
  if (family === 'headset-package') return ['test-package', 'test-install'];
  if (family === 'installed-package') return ['exe'];
  // The camera tests run no app: Camera recording records as its first step, and the replays need the builds and its recording.
  if (['record', 'turn', 'tune'].includes(family)) return [];
  const wifi = platform === 'headset' && (WIFI_PARTS[family] ?? []).some(id => runsStep(check, id) && (part === 'all' || part === id));
  return wifi ? ['app-copy', 'quest-wifi'] : ['app-copy'];
}
/**
 * What a test needs installed, built or brought by Update before Play, each a group the panel lists under Prerequisites
 * and holds Play on until it is ready: 'headset-setup' (Headset setup's build tools and the test app's signing), 'adb'
 * (the Android platform-tools the panel reaches the Quest through), 'xr-build-dev' (XR Build Dev on the Quest, for the
 * steps that open the app in it), the builds of buildNeedsFor (build-needs.mjs), which Rebuild or Update make ready, and
 * 'camera-recording' (a kept Camera recording result, for the tests that replay one). A test never installs, rebuilds,
 * updates or accepts a license in its own window.
 */
export function prerequisitesFor(check, platform, part = 'all') {
  const family = familyOf(check);
  if (family === 'environment') return ['headset-setup', 'adb', 'xr-build-dev'];
  if (family === 'headset-package') return ['headset-setup'];
  const builds = buildNeedsFor(check, part);
  if (['turn', 'tune'].includes(family)) return [...builds, 'camera-recording'];
  // The Quest test also needs the Quest's own rows, after the model files it serves.
  if (builds.length) return family === 'voice-quest' && platform === 'headset' ? ['adb', 'xr-build-dev', ...builds] : builds;
  if (platform !== 'headset' || family === 'webxr-hands' && part === 'browser') return [];
  const runtime = family === 'mode' || family === 'eyes' || family === 'hvideo' || family === 'webxr-hands' || family === 'voice-quest';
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
