import React, { useState } from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { UiKitThemeProvider } from '@app/ui-components';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, type VoiceSettings } from '../src/index.ts';
import { VoiceOptionTiles, VoiceStepBar, VoiceStepper, VoiceSwatches } from '../src/adapters/ui-kit.tsx';

// Swatches, option tiles, a stepper and a step bar as an app declares them, in the names of five languages.
const SWATCHES = [{ value: 'red', label: 'Red', color: '#d9443b' }, { value: 'gold', label: 'Gold', color: '#d8a93b' }, { value: 'blue', label: 'Blue', color: '#4a7dff' }];
const SWATCH_NAMES = [['красн', 'червон', 'czerwon', 'rot'], ['золот', 'złot'], ['син', 'синій', 'niebiesk', 'blau']];
const STEPS = ['Gift', 'Customize', 'Card', 'Done'];
const STEP_NAMES = [[], ['настро', 'налашт', 'dostosow', 'anpass'], ['открыт', 'листів', 'kartk', 'karte'], []];
const TILE_NAMES = [['коробк', 'коробц', 'pudełk', 'schachtel', 'box'], ['мишк', 'ведмед', 'mis', 'teddy']];

/** What the app shows, read by the test. */
export const shown = { step: 2, quantity: 2 };

function Scene() {
  const [step, setStep] = useState(2), [quantity, setQuantity] = useState(2);
  shown.step = step; shown.quantity = quantity;
  const [tiles] = useState(() => [{ value: 'box', label: 'Gift box', caption: 'Wrapped', model: new THREE.Group() }, { value: 'teddy', label: 'Teddy bear', caption: 'Soft', model: new THREE.Group() }]);
  return <UiKitThemeProvider theme="accent">
    <VoiceSwatches voiceId="color" title="Color" items={SWATCHES} initialIndex={0} optionAliases={SWATCH_NAMES} voiceAliases={['цвет', 'колір', 'kolor', 'farbe']} position={[-0.1, 0.1, 0]} />
    <VoiceOptionTiles voiceId="present" title="Present" items={tiles} optionAliases={TILE_NAMES} voiceAliases={['подарок', 'подарунок', 'prezent', 'geschenk']} position={[0.1, 0.1, 0]} />
    <VoiceStepper voiceId="quantity" title="Quantity" value={quantity} min={1} max={9} voiceAliases={['количество', 'кількість', 'ilość', 'menge']} onChange={event => setQuantity(event.value as number)} position={[-0.1, -0.05, 0]} />
    <VoiceStepBar voiceId="steps" names={STEPS} current={step} reached={2} stepAliases={STEP_NAMES} onChange={event => setStep(event.index as number)} position={[0.1, -0.05, 0]} />
  </UiKitThemeProvider>;
}

/** Mounts the scene as an app does, with a commands model that is never asked: every sentence here is read by rules. */
export function boot(settings: Partial<VoiceSettings> = {}) {
  const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: { async infer() { throw new Error('the model was asked'); } }, settings });
  mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><Scene /></VoiceAssistantProvider>, {
    camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
    runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
  });
  return assistant;
}
