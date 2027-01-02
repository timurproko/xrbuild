import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { componentSceneProps } from '@app/runtime';
import { componentLibrary, readVoiceSettings } from '../src/settings.ts';

const manifest = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const ALL = ['en', 'ru', 'uk', 'pl', 'de'];

test('the library declares the settings with their approved defaults, under five small tabs, and needs its voice models', () => {
  const { parameters } = componentLibrary;
  assert.deepEqual(Object.entries(parameters).map(([name, p]) => [name, p.type, p.label, p.default]), [
    ['generalTab', 'heading', 'General', undefined],
    ['listening', 'choice', 'Listening', 'continuous'],
    ['captions', 'choice', 'Captions', 'live'],
    ['unsure', 'choice', 'When unsure', 'ask'],
    ['feedback', 'toggle', 'Action feedback', 'on'],
    ['multi', 'toggle', 'Several actions', 'on'],
    ['audioTab', 'heading', 'Audio', undefined],
    ['microphone', 'device', 'Microphone', 'default'],
    ['languages', 'several', 'Languages', 'en|ru|uk|pl|de'],
    ['spoken', 'choice', 'Spoken language', 'auto'],
    ['performanceTab', 'heading', 'Performance', undefined],
    ['accuracy', 'choice', 'Speech accuracy', 'standard'],
    ['device', 'choice', 'Commands model on', 'gpu'],
    ['load', 'choice', 'Load models', 'start'],
    ['modelsTab', 'heading', 'Models', undefined],
    ['debugTab', 'heading', 'Debug', undefined],
    ['developer', 'toggle', 'Developer view', 'off'],
    ['keepText', 'toggle', 'Keep transcripts in logs', 'off'],
  ]);
  assert.deepEqual(componentLibrary.required, [{ id: 'voice-models', label: 'Voice models', subtab: 'modelsTab' }]);
  assert.deepEqual(parameters.device.options.map(o => o.label), ['Graphics card · 570 MB', 'Processor · 570 MB', 'Either · 570 MB']);
  assert.deepEqual(parameters.languages.options.map(o => o.value), ALL);
  assert.deepEqual([parameters.device.lock, parameters.load.lock, parameters.languages.lock, parameters.unsure.lock, parameters.listening.lock], ['next-start', 'next-start', 'next-start', undefined, undefined]);
});

test('the app manifest carries the same library the code declares', () => {
  assert.deepEqual(manifest.componentLibrary, JSON.parse(JSON.stringify(componentLibrary)));
  assert.ok('bundled:voice-assistant' in manifest.componentLibraries);
});

test('the app manifest declares the push to talk controller action', () => {
  assert.deepEqual(manifest.controllerActions, [{ id: 'push-to-talk', label: 'Push to talk', kind: 'button' }]);
});

test('the scene props carry every setting the code reads, as the panel stores them', () => {
  const props = componentSceneProps(manifest, { 'bundled:voice-assistant': {
    voice: 'off', microphone: 'device:Desk USB', listening: 'push', feedback: 'off', captions: 'final', languages: 'ru|pl', spoken: 'pl', accuracy: 'best',
    unsure: 'show', multi: 'off', device: 'either', load: 'first-use', developer: 'on', keepText: 'on' } });
  // Voice is always on: a saved Voice value is no longer a setting and has no effect.
  assert.deepEqual(readVoiceSettings(props), {
    voice: true, microphone: 'device:Desk USB', listening: 'push', feedback: false, captions: 'final', languages: ['ru', 'pl'], spoken: 'pl', accuracy: 'best',
    unsure: 'show', multi: false, device: 'either', load: 'first-use', developer: true, keepText: true });
});

test('an app that was given no settings gets the approved defaults, and an unknown value falls back to its default', () => {
  assert.deepEqual(readVoiceSettings(componentSceneProps(manifest, {})), {
    voice: true, microphone: 'default', listening: 'continuous', feedback: true, captions: 'live', languages: ALL, spoken: 'auto', accuracy: 'standard',
    unsure: 'ask', multi: true, device: 'gpu', load: 'start', developer: false, keepText: false });
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).unsure, 'ask');
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).device, 'gpu');
});

test('Spoken language offers only the chosen languages, and one that is not chosen reads as Detect automatically', () => {
  assert.equal(componentLibrary.parameters.spoken.optionsFrom, 'languages');
  assert.equal(readVoiceSettings({ languages: 'en|ru', spoken: 'ru' }).spoken, 'ru');
  assert.equal(readVoiceSettings({ languages: 'en|ru', spoken: 'uk' }).spoken, 'auto', 'no speech pack is loaded for a language that is off');
  assert.equal(readVoiceSettings({ languages: 'xx', spoken: 'de' }).spoken, 'de', 'with no known language chosen, all five are on');
});

test('the languages setting keeps only the languages the app knows and never ends up empty', () => {
  assert.deepEqual(readVoiceSettings({ languages: 'de|xx|en' }).languages, ['de', 'en']);
  assert.deepEqual(readVoiceSettings({ languages: '' }).languages, ALL);
});
