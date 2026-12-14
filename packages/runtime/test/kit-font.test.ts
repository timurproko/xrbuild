import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as Kit from '../src/ui/index.ts';
import { recheckKitFonts } from '../src/ui/kit-font.ts';
import { setMuted } from '../src/ui/sound.ts';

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

test('a card whose body wraps to more lines once the face arrives grows and lays its text and actions out again', () => {
  const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);
  const text = 'Discover how the technology enables controlled drug release without changing the drug, and why that matters for every patient who needs it each week.';
  const card = new Kit.GlassCard({ title: 'Welcome', text, actions: ['Later', 'Continue'] });
  const parts = card as unknown as { heading: Kit.Label; body: Kit.Label; pane: THREE.Mesh };
  card.updateMatrixWorld(true);
  const before = card.height, lines = parts.body.value.split('\n').length;
  loaded = true;
  recheckKitFonts();
  card.updateMatrixWorld(true);
  assert.ok(parts.body.value.split('\n').length > lines, 'more lines with the wider face');
  assert.ok(card.height > before, 'the card grows');
  const pane = box(parts.pane), heading = box(parts.heading), body = box(parts.body);
  const actionY = card.actions[1].getWorldPosition(new THREE.Vector3()).y, pill = 0.028;  // the kit's 28 mm pill (its hidden title hangs below)
  assert.ok(Math.abs(pane.max.y - pane.min.y - card.height) < 1e-6, 'the pane has the new height');
  assert.ok(body.max.y <= heading.min.y + 1e-6, 'the body stays below the heading');
  assert.ok(actionY + pill / 2 <= body.min.y + 1e-6, 'the actions stay below the body');
  assert.ok(actionY - pill / 2 >= pane.min.y - 1e-6 && heading.max.y <= pane.max.y + 1e-6, 'everything inside the pane');
  card.dispose();
  loaded = false;
  recheckKitFonts();
});
