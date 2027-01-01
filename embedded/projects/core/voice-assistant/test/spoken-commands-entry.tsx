import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, VoiceSpeechProvider, type SpeechController } from '../src/index.ts';
import { TestScene } from '../src/test-app/scene.tsx';

// The test app mounted as main.tsx mounts it, with the speech controller the test builds on the real recogniser.
export function boot(makeSpeech: (assistant: VoiceAssistant) => SpeechController) {
  const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: { async infer() { return { output: '', ms: 0 }; } }, fixedPhrases: true });
  const speech = makeSpeech(assistant);
  mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><VoiceSpeechProvider controller={speech}><TestScene theme="accent" /></VoiceSpeechProvider></VoiceAssistantProvider>, {
    camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
    runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
  });
  return { assistant, speech };
}
