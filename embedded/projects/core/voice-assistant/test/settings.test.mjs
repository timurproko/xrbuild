import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { componentMetadataErrors, componentSceneProps } from '@app/runtime/core';
import { componentLibrary, readVoiceSettings } from '../src/settings.ts';

const manifest = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'));

test('the library declares the first release settings with their approved defaults, under three headings', () => {
  const { parameters } = componentLibrary;
  assert.deepEqual(Object.entries(parameters).map(([name, p]) => [name, p.type, p.label, p.default]), [
    ['understandingHeading', 'heading', 'Understanding', undefined],
    ['unsure', 'choice', 'When unsure', 'ask'],
    ['multi', 'toggle', 'Several actions', 'on'],
    ['performanceHeading', 'heading', 'Performance', undefined],
    ['device', 'choice', 'Commands model on', 'gpu'],
    ['load', 'choice', 'Load models', 'start'],
    ['diagnosticsHeading', 'heading', 'Diagnostics', undefined],
    ['developer', 'toggle', 'Developer view', 'off'],
    ['keepText', 'toggle', 'Keep transcripts in logs', 'off'],
  ]);
  assert.deepEqual(parameters.device.options.map(o => o.label), ['Graphics card · 446 MB', 'Processor · 821 MB', 'Either · 1.25 GB']);
  assert.deepEqual([parameters.device.lock, parameters.load.lock, parameters.unsure.lock], ['next-start', 'next-start', undefined]);
});

test('the app manifest carries the same library the code declares, and it is a valid declaration', () => {
  assert.deepEqual(manifest.componentLibrary, JSON.parse(JSON.stringify(componentLibrary)));
  assert.deepEqual(componentMetadataErrors(manifest), []);
  assert.ok('bundled:voice-assistant' in manifest.componentLibraries);
});

test('the scene props carry every setting the code reads, as the panel stores them', () => {
  const props = componentSceneProps(manifest, { 'bundled:voice-assistant': { unsure: 'show', multi: 'off', device: 'either', load: 'first-use', developer: 'on', keepText: 'on' } });
  assert.deepEqual(readVoiceSettings(props), { unsure: 'show', multi: false, device: 'either', load: 'first-use', developer: true, keepText: true });
});

test('an app that was given no settings gets the approved defaults, and an unknown value falls back to its default', () => {
  assert.deepEqual(readVoiceSettings(componentSceneProps(manifest, {})), { unsure: 'ask', multi: true, device: 'gpu', load: 'start', developer: false, keepText: false });
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).unsure, 'ask');
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).device, 'gpu');
});
