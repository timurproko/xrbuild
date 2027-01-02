import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry } from '../src/index.ts';
import { TestScene } from '../src/test-app/scene.tsx';

// The test app mounted as main.tsx mounts it, with a commands model the test scripts instead of the 570 MB one.
const answers = new Map<string, string>();
export const script = (sentence: string, output: string) => { answers.set(sentence, output); };
/** three.js as the app has it, for a test that aims a press at the scene. */
export { THREE };
export const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: { async infer({ text }) { return { output: answers.get(text) ?? '', ms: 1 }; } }, fixedPhrases: false });
mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><TestScene theme="accent" /></VoiceAssistantProvider>, {
  camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
  runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
});

