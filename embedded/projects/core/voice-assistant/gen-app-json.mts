import fs from 'node:fs';
import { componentLibrary } from './src/settings.ts';
import { TALK_ACTION } from './src/speech/talk.ts';
const props = Object.fromEntries(Object.entries(componentLibrary.parameters).filter(([, p]) => p.type !== 'heading').map(([k]) => [k, k]));
const defaults = Object.fromEntries(Object.entries(componentLibrary.parameters).filter(([, p]) => p.type !== 'heading').map(([k, p]) => [k, (p as { default: string }).default]));
const app = {
  name: 'Voice Assistant', kind: 'app', componentLibrary,
  componentLibraries: { 'bundled:voice-assistant': { props, defaults }, 'bundled:ui-kit': { props: { theme: 'theme', accentColor: 'accentColor' }, defaults: { theme: 'accent', accentColor: '#4a7dff' } } },
  description: 'Control an app by voice. Library with a test app of two states.',
  entry: 'dist', scripts: { build: 'build', dev: 'dev' }, icon: 'icon.png', iconColor: 'blue', display: 'desktop', inputs: [], fullscreen: false,
  controllerActions: [{ id: TALK_ACTION, label: 'Push to talk', kind: 'button' }],
};
fs.writeFileSync('app.json', JSON.stringify(app, null, 2) + '\n');
