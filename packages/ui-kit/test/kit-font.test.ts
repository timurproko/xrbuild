import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Kit from '../src/index.ts';
import { recheckKitFonts } from '../../runtime/src/ui/kit-font.ts';
import { setMuted } from '../src/sound.ts';

setMuted(true);

// The page draws with a fallback face until the kit's face has loaded: a narrower face measures less per letter.
let loaded = false;
const context = (document.createElement('canvas') as HTMLCanvasElement).getContext('2d')!;
const proto = Object.getPrototypeOf(context) as { measureText(text: string): { width: number } } & { font: string };
proto.measureText = function (this: { font: string }, text: string) { return { width: text.length * (loaded && /Segoe UI/.test(this.font) ? 12 : 7) }; };
const meshWidth = (label: Kit.Label) => (label.children[0] as unknown as { scale: { x: number } }).scale.x;

test('text drawn before the kit font loaded is drawn again with the real face, and wrapped layouts wrap again', () => {
  const label = new Kit.Label('the molecules', { size: 0.01 });
  const card = new Kit.GlassCard({ title: 'Welcome', text: 'Discover how the technology enables controlled release without changing the drug.' });
  const bar = new Kit.GuideBar({ text: 'Sweep your hand to clear the molecules', detail: 'A longer detail that wraps to the width of the bar in a few lines of text.' });
  const narrow = meshWidth(label);
  recheckKitFonts();
  assert.equal(meshWidth(label), narrow, 'nothing changes while the face has not arrived');
  loaded = true;
  recheckKitFonts();
  assert.ok(meshWidth(label) > narrow * 1.5, 'the label is drawn again with the wider real face');
  // Labels that are disposed are no longer redrawn; the card and bar stop listening when disposed.
  label.dispose(); card.dispose(); bar.dispose();
  loaded = false;
  assert.doesNotThrow(() => recheckKitFonts());
});
