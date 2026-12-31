import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { componentSceneProps } from '@app/runtime';
import { componentLibrary, readVoiceSettings } from '../src/settings.ts';

const manifest = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const ALL = ['en', 'ru', 'uk', 'pl', 'de'];

test('the library declares the settings with their approved defaults, under four headings', () => {
  const { parameters } = componentLibrary;
  assert.deepEqual(Object.entries(parameters).map(([name, p]) => [name, p.type, p.label, p.default]), [
    ['voice', 'toggle', 'Voice', 'on'],
    ['microphone', 'device', 'Microphone', 'default'],
    ['listening', 'choice', 'Listening', 'continuous'],
    ['feedback', 'toggle', 'Action feedback', 'on'],
    ['captions', 'choice', 'Captions', 'live'],
    ['languagesHeading', 'heading', 'Languages', undefined],
    ['languages', 'several', 'Languages', 'en|ru|uk|pl|de'],
    ['spoken', 'choice', 'Spoken language', 'auto'],
    ['understandingHeading', 'heading', 'Understanding', undefined],
    ['unsure', 'choice', 'When unsure', 'ask'],
    ['multi', 'toggle', 'Several actions', 'on'],
    ['performanceHeading', 'heading', 'Performance', undefined],
    ['accuracy', 'choice', 'Speech accuracy', 'standard'],
    ['device', 'choice', 'Commands model on', 'gpu'],
    ['load', 'choice', 'Load models', 'start'],
    ['diagnosticsHeading', 'heading', 'Diagnostics', undefined],
    ['developer', 'toggle', 'Developer view', 'off'],
    ['keepText', 'toggle', 'Keep transcripts in logs', 'off'],
  ]);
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
  assert.deepEqual(readVoiceSettings(props), {
    voice: false, microphone: 'device:Desk USB', listening: 'push', feedback: false, captions: 'final', languages: ['ru', 'pl'], spoken: 'pl', accuracy: 'best',
    unsure: 'show', multi: false, device: 'either', load: 'first-use', developer: true, keepText: true });
});

test('an app that was given no settings gets the approved defaults, and an unknown value falls back to its default', () => {
  assert.deepEqual(readVoiceSettings(componentSceneProps(manifest, {})), {
    voice: true, microphone: 'default', listening: 'continuous', feedback: true, captions: 'live', languages: ALL, spoken: 'auto', accuracy: 'standard',
    unsure: 'ask', multi: true, device: 'gpu', load: 'start', developer: false, keepText: false });
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).unsure, 'ask');
  assert.equal(readVoiceSettings({ unsure: 'guess', device: 'tpu' }).device, 'gpu');
});

test('the languages setting keeps only the languages the app knows and never ends up empty', () => {
  assert.deepEqual(readVoiceSettings({ languages: 'de|xx|en' }).languages, ['de', 'en']);
  assert.deepEqual(readVoiceSettings({ languages: '' }).languages, ALL);
});
