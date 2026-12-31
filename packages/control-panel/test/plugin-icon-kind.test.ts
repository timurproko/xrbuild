import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pluginIconKind } from '../ui/features/plugins/plugin-icon-kind.ts';

test('hand-mesh and declared hand input share Hands, while authored art wins', () => {
  for (const plugin of [{ type:'hand mesh', title:'MANO' }, { type:'hand mesh', title:'SOMA' }, { type:'input', providesHands:true, title:'Sample hands' }]) {
    assert.equal(pluginIconKind({ ...plugin, enabled:false }), 'hands');
    assert.equal(pluginIconKind({ ...plugin, icon:'/own.svg' }), null);
    assert.equal(pluginIconKind({ ...plugin, glyph:'★' }), null);
  }
  assert.equal(pluginIconKind({ type:'input', title:'Hand tracker' }), 'puzzle', 'no display-name guessing');
});

test('a declared display or display provider uses sunglasses unless it has its own icon', () => {
  assert.equal(pluginIconKind({ type:'display', enabled:false }), 'sunglasses');
  assert.equal(pluginIconKind({ providers:[{role:'display'}] }), 'sunglasses');
  assert.equal(pluginIconKind({ type:'display', glyph:'◉' }), null);
  assert.equal(pluginIconKind({ type:'plugin', title:'Display' }), 'puzzle');
});

test('only the station platform uses a monitor', () => {
  assert.equal(pluginIconKind({ type:'platform', packagerName:'station', enabled:false }), 'monitor');
  assert.equal(pluginIconKind({ type:'platform', packagerName:'unknown', title:'Station' }), 'puzzle');
  assert.equal(pluginIconKind({ packagerName:'station', icon:'/own.svg' }), null);
});

test('the headset platform gets a visor, not the station monitor or default puzzle', () => {
  assert.equal(pluginIconKind({ type:'platform', packagerName:'headset', enabled:false }), 'visor');
  assert.equal(pluginIconKind({ type:'platform', title:'Headset' }), 'puzzle');
  assert.equal(pluginIconKind({ packagerName:'headset', glyph:'◉' }), null);
});

test('Azure gets a plain cloud by publisher identity, also while disabled', () => {
  assert.equal(pluginIconKind({ publisherNames:['azure'] }), 'cloud');
  assert.equal(pluginIconKind({ key:'bundled:publisher-azure', enabled:false }), 'cloud');
  assert.equal(pluginIconKind({ type:'publisher', title:'Azure' }), 'puzzle');
  assert.equal(pluginIconKind({ publisherNames:['azure'], icon:'/own.svg' }), null);
});

test('WebXR gets a globe by publisher identity, not merely a WebXR target', () => {
  assert.equal(pluginIconKind({ publisherNames:['webxr'] }), 'globe');
  assert.equal(pluginIconKind({ key:'bundled:publisher-webxr', enabled:false }), 'globe');
  assert.equal(pluginIconKind({ type:'publisher', panelTargets:['webxr'], title:'WebXR' }), 'puzzle');
  assert.equal(pluginIconKind({ publisherNames:['webxr'], glyph:'★' }), null);
});

test('the bundled Recorder gets the video camera; any other recording reader keeps the joystick', () => {
  assert.equal(pluginIconKind({ inputRecordingReader:true, enabled:false }), 'joystick');
  assert.equal(pluginIconKind({ key:'bundled:hand-recorder', inputRecordingReader:true, enabled:false }), 'video-camera');
  assert.equal(pluginIconKind({ title:'Recorder' }), 'puzzle');
  assert.equal(pluginIconKind({ inputRecordingReader:true, icon:'/own.svg' }), null);
});
