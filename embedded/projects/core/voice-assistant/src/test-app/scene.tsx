import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame, useRuntime } from '@app/runtime/react';
import { accentThemeFor, COLORS, type Control, type Dial as DialObject, type Dialog as DialogObject, type Trackball as TrackballObject } from '@app/runtime/ui';
import { UiKitThemeProvider, Label, type UiKitThemeSelection } from '@app/ui-components';
import { useVoiceAction, useVoiceScene } from '../react.tsx';
import { VoiceButton, VoiceDial, VoiceDialog, VoiceSegmented, VoiceSlider, VoiceSwitch, VoiceTrackball } from '../adapters/ui-kit.tsx';
import { VoicePill } from '../pill/voice-pill.tsx';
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

/**
 * The grid, in metres at full size. Each column is as wide as its widest control with a gap between them, and each row's
 * titles share one line, as UI Kit's own rows do. The summary already says what is picked, so no control shows a status line.
 * Controls are written in the spec's order, the order they are declared to the assistant in, whatever cell they stand in.
 */
const COLUMN = [-0.13, 0.04, 0.17] as const;
const ROW = { title: 0.127, summary: 0.104, flat: 0.054, round: -0.041, actions: -0.121, pill: -0.15 } as const;
const FLAT_TITLE = 0.031, ROUND_TITLE = 0.046;
/**
 * The grid and the speech lines under it, as one block: its half extents, the height its centre sits below the grid's, and the
 * space kept clear at the window's edges. The block is moved up by that height so it scales about its own centre.
 */
const HALF = { width: 0.211, height: 0.21 }, CENTER = -0.056, EDGE = 0.02;
const quiet = (control: Control) => { control.status.visible = false; };

export interface TestSceneProps { theme?: UiKitThemeSelection; accentColor?: string }

/**
 * The first release's app: two states made only of controls UI Kit has today. Each control is declared to Voice Assistant by
 * its adapter, so what is said runs the handler a click or a drag runs.
 */
export function TestScene({ theme, accentColor }: TestSceneProps) {
  const selection = theme === 'accent' ? accentThemeFor(accentColor) : theme;
  return <UiKitThemeProvider theme={selection} defaultTheme="accent"><TestContent /></UiKitThemeProvider>;
}

/**
 * Shrinks the grid to the part of the panel the window shows: a mono view crops a window wider or narrower than the
 * display, so a fixed layout would lose its top or its sides there.
 */
function FitShown({ children }: { children: ReactNode }) {
  const app = useRuntime();
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    const shown = app.runtime.visibleDisplay(), metre = app.runtime.metre;
    const scale = Math.min(1, (shown.widthM * metre / 2 - EDGE) / HALF.width, (shown.heightM * metre / 2 - EDGE) / HALF.height);
    group.current?.scale.setScalar(Math.max(0.01, scale));
  });
  return <group ref={group}><group position={[0, -CENTER, 0]}>{children}</group></group>;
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
    <FitShown>
      <Label text={scene === 'design' ? design.title : review.title} size={0.014} weight={700} position={[0, ROW.title, 0]} />
      <Label text={summary} size={0.0095} tone="muted" position={[0, ROW.summary, 0]} />
      {scene === 'design' ? <group key={`design-${round}`}>
        <VoiceSegmented voiceId="color" voiceAliases={aliases('color')} optionAliases={optionAliases('color')} title="Color" options={names('color')} values={keys('color')} initialIndex={keys('color').indexOf(picked.color)}
          titleOffset={FLAT_TITLE} configure={quiet} position={[COLUMN[0], ROW.flat, 0]} onChange={event => change({ color: keys('color')[event.index as number] })} />
        <VoiceSlider voiceId="size" voiceAliases={aliases('size')} title="Size" range={spec(design, 'size').range} value={picked.size / 100} length={0.13}
          titleOffset={ROUND_TITLE} configure={quiet} position={[COLUMN[0], ROW.round, 0]} onChange={event => change({ size: Math.round((event.value as number) * 100) })} />
        <VoiceSegmented voiceId="ribbon" voiceAliases={aliases('ribbon')} optionAliases={optionAliases('ribbon')} title="Ribbon" options={names('ribbon')} values={keys('ribbon')} initialIndex={keys('ribbon').indexOf(picked.ribbon)}
          titleOffset={FLAT_TITLE} configure={quiet} position={[COLUMN[1], ROW.flat, 0]} onChange={event => change({ ribbon: keys('ribbon')[event.index as number] })} />
        <VoiceSwitch voiceId="gift-wrap" voiceAliases={aliases('gift-wrap')} title="Gift wrap" initialOn={picked.wrap}
          titleOffset={FLAT_TITLE} configure={quiet} position={[COLUMN[2], ROW.flat, 0]} onChange={event => change({ wrap: event.on as boolean })} />
        <VoiceDial voiceId="glow" voiceAliases={aliases('glow')} title="Glow" range={spec(design, 'glow').range}
          titleOffset={ROUND_TITLE} configure={(dial: DialObject) => { quiet(dial); dial.value = picked.glow / 100; }} position={[COLUMN[1], ROW.round, 0]}
          onChange={event => change({ glow: Math.round((event.value as number) * 100) })} />
        <VoiceTrackball voiceId="turn" voiceAliases={aliases('turn')} title="Turn" radius={0.04} axis={picked.turn as TrackballObject['axis']}
          titleOffset={ROUND_TITLE} configure={quiet} position={[COLUMN[2], ROW.round, 0]} onAxis={axis => change({ turn: axis })} />
        <VoiceButton voiceId="next" voiceAliases={aliases('next')} title="Next" text="Next" shape="pill" compact position={[COLUMN[2], ROW.actions, 0]} onClick={() => setScene('review')} />
      </group> : <group key={`review-${round}`}>
        <VoiceSlider voiceId="quantity" voiceAliases={aliases('quantity')} title="Quantity" range={spec(review, 'quantity').range} steps={5} value={(picked.quantity - 1) / 4} length={0.13}
          titleOffset={FLAT_TITLE} configure={quiet} position={[COLUMN[0], ROW.flat, 0]} onChange={event => change({ quantity: (event.step as number) + 1 })} />
        <VoiceSwitch voiceId="gift-card" voiceAliases={aliases('gift-card')} title="Gift card" initialOn={picked.card}
          titleOffset={FLAT_TITLE} configure={quiet} position={[COLUMN[2], ROW.flat, 0]} onChange={event => change({ card: event.on as boolean })} />
        <VoiceButton voiceId="back" voiceAliases={aliases('back')} title="Back" text="Back" shape="pill" compact position={[COLUMN[0], ROW.actions, 0]} onClick={() => setScene('design')} />
        <VoiceButton voiceId="order" voiceAliases={aliases('order')} title="Order" text="Order" shape="pill" compact position={[COLUMN[2], ROW.actions, 0]} onClick={event => confirmation.current?.open(event.source as 'hand' | 'mouse')} />
        <VoiceDialog voiceId="confirmation" voiceAliases={aliases('confirmation')} title="Order placed" text="Thank you. Your gift is on its way." ref={confirmation} />
      </group>}
      <VoicePill position={[0, ROW.pill, 0]} />
    </FitShown>
  </>;
}
