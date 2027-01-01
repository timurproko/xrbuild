import { MODE_LANES, NATIVE_STEP } from './mode-matrix.mjs';
const specs = {
  inputs: [['hands', 'Hands only'], ['controllers', 'Controllers only'], ['both', 'Both']],
  handlook: [['vr','Hands preset · VR'], ['mr','Hands preset · MR']],
  mode: [...MODE_LANES.map(l => [l.id, l.name]), [NATIVE_STEP.id, NATIVE_STEP.name]],
  render: [['auto','Defaults'], ['aa-on','Anti-aliasing On'], ['aa-off','Anti-aliasing Off'], ['scale-150','Render scale 150%'], ['foveation-live','Foveation 0 at startup, then 1 and 0 while running'], ['foveation-one','Foveation 1'], ['foveation-off','Foveation 0, then 1 · Anti-aliasing Off'], ['foveation-on','Foveation 0, then 1 · Anti-aliasing On, layer without depth'], ['live-layer','Anti-aliasing and Render scale while running']],
  wake: [['cable','Wake on Play and check after a timed wait']],
  headset: [['cable','Cable launch and reload'], ['wifi','Wi-Fi launch and reload']],
  'headset-package': [['library','Open from library'], ['ten-min','Still serving after 10 minutes'], ['offline','Open with Wi-Fi off']],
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
  connection: [['cable','Cable: idle, sleep, wake, Play and unplug'], ['wifi','Wi-Fi: Play on a sleeping Quest'], ['recovery','Recovery: Cable after Wi-Fi, cable left in']],
  recordings: [['capture','Photo and Hands'], ['video','Video']], 'webxr-hands': [['browser','Browser'], ['cable','Cable: VR, MR'], ['wifi','Wi-Fi: VR, MR']],
  eyes: [['cable','Cable: VR, MR, VR'], ['wifi','Wi-Fi: VR, MR, VR']],
  'voice-microphone': [['headset','Microphone, speech and Push to talk']],
  'pointer-input': [['models','Realistic models'], ['pointer','Live Pointer'], ['input','Live Input']],
};
const headset = new Set(['inputs','handlook','mode','eyes','webxr-hands','render','headset','wake','headset-package','connection','pointer-input','voice-microphone']);
/** The App launch steps a Headset run has: the readings and the three added steps are for Browser and Desktop. */
export const HEADSET_LAUNCH_PARTS = ['open', 'reopen'];
export const platformsFor = id => id === 'launch' ? ['desktop','browser','headset'] : [headset.has(id) ? 'headset' : 'desktop'];
export function partsFor(id) { return specs[id].map(([id, name]) => ({ id, name })); }
export const prep = {
  workspace: 'Find the workspace', setup: 'Check Headset Setup', copy: 'Prepare the disposable app',
  fixture: 'Prepare UI Kit and check USB', build: 'Build the headset package', install: 'Transfer and install',
  verify: 'Verify the installed package', exe: 'Verify the Windows executable', bench: 'Check the camera benchmark', recording: 'Prepare a camera recording',
};
export function preparationFor(check, part) {
  if (check === 'headset-package') return [prep.setup, prep.fixture, prep.build, prep.install, prep.verify];
  if (check === 'installed-package') return [prep.exe];
  if (['turn','tune'].includes(check)) return part === 'all' || part === 'capture' ? [prep.bench] : [prep.bench, prep.recording];
  return check === 'record' ? [prep.workspace] : [prep.workspace, prep.copy];
}
export function selectedParts(check, part = 'all') {
  const parts = partsFor(check), selected = part === 'all' ? parts : parts.filter(p => p.id === part);
  if (!selected.length) throw new Error(`Unknown part for ${check}: ${part}`);
  return selected;
}
