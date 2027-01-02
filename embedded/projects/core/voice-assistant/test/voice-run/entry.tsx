import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, VoiceSpeechProvider, type CommandsModel, type SpeechController, type VoiceSettings } from '../../src/index.ts';
import { TestScene } from '../../src/test-app/scene.tsx';

// The test app mounted as main.tsx mounts it, with the commands model, settings and speech controller the run chose.
export function boot(options: { model: CommandsModel; settings: Partial<VoiceSettings>; fixedPhrases: boolean }, makeSpeech: (assistant: VoiceAssistant) => SpeechController) {
  const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: options.model, settings: options.settings, fixedPhrases: options.fixedPhrases });
  const speech = makeSpeech(assistant);
  mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><VoiceSpeechProvider controller={speech}><TestScene theme="accent" /></VoiceSpeechProvider></VoiceAssistantProvider>, {
    camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
    runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
  });
  return { assistant, speech };
}
