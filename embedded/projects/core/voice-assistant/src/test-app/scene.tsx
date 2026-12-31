import { useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useRuntime } from '@app/runtime/react';
import { accentThemeFor, COLORS, type Dialog as DialogObject } from '@app/runtime/ui';
import { UiKitThemeProvider, Label, type UiKitThemeSelection } from '@app/ui-components';
import { useVoiceAction, useVoiceScene } from '../react.tsx';
import { VoiceButton, VoiceDial, VoiceDialog, VoiceSegmented, VoiceSlider, VoiceSwitch, VoiceTrackball } from '../adapters/ui-kit.tsx';
import { START_OVER, sceneSpec, type SceneId } from './spec.ts';

const design = sceneSpec('design'), review = sceneSpec('review');
const spec = (scene: typeof design, id: string) => scene.controls.find(control => control.id === id)!;
const everyControl = [...design.controls, ...review.controls];
const aliases = (id: string) => everyControl.find(control => control.id === id)?.aliases;
const optionAliases = (id: string) => design.controls.find(control => control.id === id)!.options!.map(option => option.aliases ?? []);
const names = (id: string) => spec(design, id).options!.map(option => option.label);
const keys = (id: string) => spec(design, id).options!.map(option => option.value);

interface Picked { color: string; size: number; ribbon: string; wrap: boolean; glow: number; turn: string; quantity: number; card: boolean }
const FIRST: Picked = { color: String(spec(design, 'color').initial), size: Number(spec(design, 'size').initial), ribbon: String(spec(design, 'ribbon').initial), wrap: false, glow: Number(spec(design, 'glow').initial), turn: 'free', quantity: 1, card: false };

export interface TestSceneProps { theme?: UiKitThemeSelection; accentColor?: string }

/**
 * The first release's app: two states made only of controls UI Kit has today. Each control is declared to Voice Assistant by
 * its adapter, so what is said runs the handler a click or a drag runs.
 */
export function TestScene({ theme, accentColor }: TestSceneProps) {
  const selection = theme === 'accent' ? accentThemeFor(accentColor) : theme;
  return <UiKitThemeProvider theme={selection} defaultTheme="accent"><TestContent /></UiKitThemeProvider>;
}

function TestContent() {
  const app = useRuntime();
  const [scene, setScene] = useState<SceneId>('design');
  const [picked, setPicked] = useState<Picked>(FIRST);
  const change = (patch: Partial<Picked>) => setPicked(current => ({ ...current, ...patch }));
  // A new round builds every control again with its first value; the kit controls keep their own state otherwise.
  const [round, setRound] = useState(0);
  const confirmation = useRef<DialogObject>(null);
  useVoiceScene(scene);
  useVoiceAction({ ...START_OVER, perform: () => { setPicked(FIRST); setScene('design'); setRound(r => r + 1); } });
  useLayoutEffect(() => {
    const before = app.scene.background;
    app.scene.background = new THREE.Color(COLORS.background);
    return () => { app.scene.background = before; };
  }, [app]);
  const summary = scene === 'design'
    ? `${picked.color}, size ${picked.size}%, ${picked.ribbon} ribbon, ${picked.wrap ? 'wrapped' : 'not wrapped'}, glow ${picked.glow}%`
    : `${picked.quantity} x ${picked.color} gift${picked.card ? ' with a card' : ''}`;
  return <>
    <hemisphereLight args={['#dfe8ff', '#1a1e26', 1.6]} />
    <directionalLight color="#ffffff" intensity={2.2} position={[-0.3, 0.5, 0.8]} />
    <Label text={scene === 'design' ? design.title : review.title} position={[0, 0.16, 0]} />
    <Label text={summary} position={[0, 0.135, 0]} />
    {scene === 'design' ? <group key={`design-${round}`}>
      <VoiceSegmented voiceId="color" voiceAliases={aliases("color")} optionAliases={optionAliases("color")} title="Color" options={names('color')} values={keys('color')} initialIndex={keys('color').indexOf(picked.color)} position={[-0.12, 0.07, 0]}
        onChange={event => change({ color: keys('color')[event.index as number] })} />
      <VoiceSlider voiceId="size" voiceAliases={aliases("size")} title="Size" range={spec(design, 'size').range} value={picked.size / 100} length={0.13} position={[0.12, 0.07, 0]}
        onChange={event => change({ size: Math.round((event.value as number) * 100) })} />
      <VoiceSegmented voiceId="ribbon" voiceAliases={aliases("ribbon")} optionAliases={optionAliases("ribbon")} title="Ribbon" options={names('ribbon')} values={keys('ribbon')} initialIndex={keys('ribbon').indexOf(picked.ribbon)} position={[-0.12, 0]}
        onChange={event => change({ ribbon: keys('ribbon')[event.index as number] })} />
      <VoiceSwitch voiceId="gift-wrap" voiceAliases={aliases("gift-wrap")} title="Gift wrap" position={[0.04, 0, 0]} initialOn={picked.wrap} onChange={event => change({ wrap: event.on as boolean })} />
      <VoiceDial voiceId="glow" voiceAliases={aliases("glow")} title="Glow" range={spec(design, 'glow').range} position={[0.15, 0, 0]} onChange={event => change({ glow: Math.round((event.value as number) * 100) })} />
      <VoiceTrackball voiceId="turn" voiceAliases={aliases("turn")} title="Turn" radius={0.04} position={[-0.04, -0.08, 0.02]} onAxis={axis => change({ turn: axis })} />
      <VoiceButton voiceId="next" voiceAliases={aliases("next")} title="Next" text="Next" shape="pill" position={[0.12, -0.08, 0]} onClick={() => setScene('review')} />
    </group> : <group key={`review-${round}`}>
      <VoiceSlider voiceId="quantity" voiceAliases={aliases("quantity")} title="Quantity" range={spec(review, 'quantity').range} steps={5} value={0} length={0.13} position={[-0.1, 0.05, 0]}
        onChange={event => change({ quantity: (event.step as number) + 1 })} />
      <VoiceSwitch voiceId="gift-card" voiceAliases={aliases("gift-card")} title="Gift card" position={[0.12, 0.05, 0]} initialOn={picked.card} onChange={event => change({ card: event.on as boolean })} />
      <VoiceButton voiceId="back" voiceAliases={aliases("back")} title="Back" text="Back" shape="pill" position={[-0.1, -0.05, 0]} onClick={() => setScene('design')} />
      <VoiceButton voiceId="order" voiceAliases={aliases("order")} title="Order" text="Order" shape="pill" position={[0.1, -0.05, 0]} onClick={event => confirmation.current?.open(event.source as 'hand' | 'mouse')} />
      <VoiceDialog voiceId="confirmation" voiceAliases={aliases("confirmation")} title="Order placed" text="Thank you. Your gift is on its way." ref={confirmation} />
    </group>}
  </>;
}
