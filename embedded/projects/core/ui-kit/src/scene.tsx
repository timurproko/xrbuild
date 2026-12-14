import React, { useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useRuntime, useFrame } from '@app/runtime/react';
import { useThree } from '@react-three/fiber';
import { UiKitThemeProvider, useUiKitTheme, type UiKitThemeSelection, Board, Button, Dialog, Switch, Slider, Trackball, Segmented, Dial, GuideBar, GlassCard, Press, Wipe, Rotate, Pinch } from '@app/runtime/ui/react';
import { COLORS, accentThemeFor, type Control, type Dialog as DialogObject, type Trackball as TrackballObject } from '@app/runtime/ui';
import { ArrowRight } from 'lucide';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { uiKitTheme } from './theme.ts';

/**
 * The guide bar demo: Next steps through these instructions; Clear shows the progress fill (it runs while shown),
 * Press has a detail the chevron opens. Docked at the bottom centre, floating in front of the board.
 */
const GUIDE_STEPS = [
  { label: 'Press', text: 'Start the lesson', icon: Press, gesture: 'press', detail: 'Press the round button with a fingertip, or click it with the mouse. The chevron opens a short detail like this one.' },
  { label: 'Clear', text: 'Wipe the molecules away', icon: Wipe, gesture: 'wipe', progress: true },
  { label: 'Rotate', text: 'Turn the molecule to see its linker', icon: Rotate, gesture: 'rotate' },
  { label: 'Pinch', text: 'Pick up the drug and place it', icon: Pinch, gesture: 'pinch' },
] as const;
const GUIDE_AT: [number, number, number] = [0, -0.0665, 0.002];

/** The middle row (round button, trackball, dial) shares one title line under its centres. */
const MIDDLE_TITLE = 0.05;

/** Scene content only: importing this module never starts an app or changes the page. */
export interface UiKitSceneProps {
  theme?: UiKitThemeSelection; accentColor?: string;
  /** The controls fly in from outside the view, one after another, and settle in their places when the scene mounts. */
  reveal?: boolean;
  /** Replaces the bottom-left stepped slider in place: named steps, the initial one and a callback with the chosen index. */
  stepper?: UiKitStepper;
}
export interface UiKitStepper { title: string; labels: readonly string[]; labelSide?: 'top' | 'bottom' | 'none'; initialStep?: number; onStep?: (step: number) => void }
export function UiKitScene({ theme, accentColor, stepper, reveal }: UiKitSceneProps = {}) {
  // Accent is built around the chosen colour; one cached definition per colour, so this never restyles needlessly.
  const selection = theme === 'accent' ? accentThemeFor(accentColor) : theme;
  return <UiKitThemeProvider theme={selection} defaultTheme={uiKitTheme.defaultTheme}><UiKitContent stepper={stepper} reveal={reveal} /></UiKitThemeProvider>;
}
/** Reveal timing: each control's flight, the delay between controls, and how far outside its place it starts. */
const REVEAL_S = 0.7, REVEAL_STAGGER_S = 0.05, REVEAL_FROM_M = 0.55;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
function UiKitContent({ stepper, reveal }: { stepper?: UiKitStepper; reveal?: boolean }) {
  const app = useRuntime();
  const controls = useRef(new Map<string, Control>());
  const dialog = useRef<DialogObject>(null), trackball = useRef<TrackballObject>(null);
  const [enabled, setEnabled] = useState(true);
  const [guide, setGuide] = useState<number | null>(null), [cardOpen, setCardOpen] = useState(false), [progress, setProgress] = useState(0);
  const step = guide === null ? GUIDE_STEPS[0] : GUIDE_STEPS[guide];
  // Keep the completed instruction mounted through its check and exit. Only a new step resets the meter.
  const [finished, setFinished] = useState(false);
  const showing = guide !== null && !finished;
  const progressRef = useRef(0);
  function selectGuide(index: number | null) {
    progressRef.current = 0;
    setProgress(0); setFinished(false); setGuide(index);
  }
  useFrame(({ deltaSeconds }) => {
    if (!showing || !('progress' in step) || progressRef.current === 1) return;
    const next = Math.min(1, progressRef.current + Math.min(0.1, deltaSeconds) / 4);
    progressRef.current = next;
    if (next === 1 || next - progress >= 0.01) setProgress(next);
  });
  const remember = (name: string) => (control: Control | null) => {
    if (control) controls.current.set(name, control); else controls.current.delete(name);
  };
  useLayoutEffect(() => {
    const previous = app.scene.background;
    app.scene.background = new THREE.Color(COLORS.background);
    return () => { app.scene.background = previous; };
  }, [app]);
  // Reveal: each control's own offset inside its placed group goes from outside the view to zero, outward from the
  // centre along its direction, so React's placement is never touched.
  const flights = useRef<{ control: Control; from: THREE.Vector3; delay: number }[] | null>(null);
  const elapsed = useRef(0);
  useLayoutEffect(() => {
    if (!reveal) return;
    const placed = [...controls.current.values()].filter(control => control.parent)
      .sort((a, b) => a.parent!.position.x - b.parent!.position.x || b.parent!.position.y - a.parent!.position.y);
    flights.current = placed.map((control, i) => {
      const at = control.parent!.position, out = new THREE.Vector3(at.x, at.y, 0);
      if (out.lengthSq() < 1e-6) out.set(0, -1, 0);
      const from = out.normalize().multiplyScalar(REVEAL_FROM_M);
      control.position.copy(from);
      return { control, from, delay: i * REVEAL_STAGGER_S };
    });
    elapsed.current = 0;
    return () => { for (const flight of flights.current ?? []) flight.control.position.set(0, 0, 0); flights.current = null; };
  }, [reveal]);
  useFrame(({ deltaSeconds }) => {
    if (!flights.current) return;
    elapsed.current += Math.min(0.1, deltaSeconds);
    let flying = false;
    for (const { control, from, delay } of flights.current) {
      const t = Math.min(1, Math.max(0, (elapsed.current - delay) / REVEAL_S));
      control.position.copy(from).multiplyScalar(1 - easeOut(t));
      if (t < 1) flying = true;
    }
    if (!flying) flights.current = null;
  });
  const themeId = useUiKitTheme().id;
  return <>
    {themeId === 'glass' || themeId === 'hardware' ? <RoomLight intensity={themeId === 'glass' ? 0.3 : 0.4} /> : null}
    {themeId === 'glass' ? <GlassBackdrop /> : null}
    {/* Glass and Hardware controls sit on their panel: a frosted window, or a machined plate. */}
    {themeId === 'glass' || themeId === 'hardware' ? <Board width={0.62} height={0.36} position={[0, 0.008, -0.014]} /> : null}
    <hemisphereLight args={['#dfe8ff', '#1a1e26', 1.6]} />
    <directionalLight color="#ffffff" intensity={2.2} position={[-0.3, 0.5, 0.8]} />
    <Button ref={remember('pill')} title="Button (pill)" shape="pill" text="Press" position={[-0.215, 0.125, 0]} enabled={enabled} />
    <Button ref={remember('round')} title="Button (round)" shape="round" text="" icon={ArrowRight} titleOffset={MIDDLE_TITLE} position={[-0.215, 0.018, 0]} enabled={enabled} />
    <Switch ref={remember('toggle')} title="Switch" position={[0.075, 0.125, 0]} enabled={enabled} />
    <Switch ref={remember('interactable')} title="Interactable" initialOn position={[0.215, 0.125, 0]}
      configure={control => control.status.set('On')}
      onChange={event => {
        const on = event.on as boolean;
        // Retain immediate SDK disable semantics, not only React's scheduled commit.
        for (const [name, control] of controls.current) if (name !== 'interactable') control.setEnabled(on);
        controls.current.get('interactable')?.status.set(on ? 'On' : 'Off: other controls ignore input');
        setEnabled(on);
      }} />
    {stepper
      // Keyed by what is fixed at construction (title, names, their side), so a different stepper builds a new slider.
      ? <Slider key={`stepper:${stepper.title}:${stepper.labels.join('|')}:${stepper.labelSide ?? 'top'}`} ref={remember('stepped')} title={stepper.title} labels={stepper.labels} labelSide={stepper.labelSide} value={(stepper.initialStep ?? 0) / Math.max(1, stepper.labels.length - 1)} length={0.13} position={[-0.19, -0.105, 0]} enabled={enabled}
        onChange={event => stepper.onStep?.(event.step as number)} />
      : <Slider key="stepped" ref={remember('stepped')} title="Stepped slider" steps={5} value={0.25} length={0.13} position={[-0.19, -0.105, 0]} enabled={enabled} />}
    <Slider ref={remember('slider')} title="Slider" value={0.5} length={0.13} position={[0.19, -0.105, 0]} enabled={enabled} />
    <Trackball ref={value => { trackball.current = value; remember('trackball')(value); }} title="Trackball" radius={0.05} titleOffset={MIDDLE_TITLE} position={[0, 0.018, 0.02]} enabled={enabled} />
    {/* The trackball's axis switcher is its own control, titled by its kind like the others, with its status below it. */}
    <Segmented ref={remember('mode')} title="Segmented" options={['Full', 'X', 'Y', 'Z']} initialIndex={0} latchSelected={false} position={[0, -0.105, 0]} enabled={enabled}
      onChange={event => { if (trackball.current) trackball.current.axis = (['free', 'x', 'y', 'z'] as const)[event.index as number]; }} />
    <Dial ref={remember('dial')} title="Dial" titleOffset={MIDDLE_TITLE} position={[0.215, 0.018, 0]} enabled={enabled} />
    <Button ref={remember('dialogButton')} title="Dialog" shape="pill" text="Open" position={[-0.075, 0.125, 0]} enabled={enabled}
      onClick={event => dialog.current?.open(event.source as 'hand' | 'mouse')} />
    <Dialog ref={dialog} title="Dialog Title" text={'A sheet 7 cm in front of the board.\nThe board shows through, blurred.'} />
    {/* The guide bar and the glass card: shown from the two buttons between the middle row's controls. */}
    <Button ref={remember('guideButton')} title="Guide bar" shape="pill" text={showing ? 'Hide' : 'Show'} titleOffset={MIDDLE_TITLE} position={[-0.105, 0.018, 0]} enabled={enabled}
      onClick={() => selectGuide(showing ? null : 0)} />
    <Button ref={remember('cardButton')} title="Glass card" shape="pill" text="Show" titleOffset={MIDDLE_TITLE} position={[0.105, 0.018, 0]} enabled={enabled}
      onClick={() => setCardOpen(true)} />
    <GuideBar label={step.label} text={step.text} icon={step.icon} gesture={step.gesture} detail={'detail' in step ? step.detail : undefined} next
      progress={'progress' in step ? progress : null} shown={showing} position={GUIDE_AT}
      onComplete={() => setFinished(true)} onNext={() => selectGuide(((guide ?? 0) + 1) % GUIDE_STEPS.length)} />
    <GlassCard title="Glass card" text="A block for an app's own content on the Board's surface: a bold title, a body that wraps to the card, and the kit's buttons along its bottom."
      actions={['Close', 'Got it']} position={[0, 0.01, 0.08]} visible={cardOpen} interactive={cardOpen} onAction={() => setCardOpen(false)} />
  </>;
}

/**
 * Glass needs something behind it to refract: a soft, warm room of colour far behind the controls, and a room
 * environment for the reflections along the glass edges. Showcase scenery only, shown with the Glass style.
 */
const backdropFragment = /* glsl */ `
varying vec2 vUv;
float blob(vec2 p, vec2 c, float r) { return exp(-dot(p - c, p - c) / (r * r)); }
float box(vec2 p, vec2 lo, vec2 hi, float soft) { vec2 d = max(lo - p, p - hi); return 1.0 - smoothstep(0.0, soft, max(d.x, d.y)); }
void main() {
  // A neutral room: pale walls, a dark shelf and a window's light, already out of focus.
  vec2 p = vUv * vec2(1.6, 1.0);
  vec3 col = mix(vec3(0.20, 0.20, 0.21), vec3(0.44, 0.44, 0.43), smoothstep(0.0, 0.9, vUv.y));
  col = mix(col, vec3(0.16, 0.14, 0.13), 0.85 * box(p, vec2(0.95, 0.18), vec2(1.32, 0.78), 0.06));
  col = mix(col, vec3(0.42, 0.33, 0.24), 0.5 * box(p, vec2(1.0, 0.42), vec2(1.27, 0.46), 0.03));
  col = mix(col, vec3(0.80, 0.81, 0.82), 0.7 * box(p, vec2(1.38, 0.1), vec2(1.62, 1.0), 0.08));
  col = mix(col, vec3(0.22, 0.22, 0.23), 0.6 * box(p, vec2(-0.1, -0.1), vec2(1.7, 0.16), 0.08));
  col += vec3(0.95, 0.82, 0.62) * 0.18 * blob(p, vec2(0.2, 0.75), 0.3);
  gl_FragColor = vec4(col, 1.0);
}`;
/** A room environment for the reflections of glass edges and machined metal. */
function RoomLight({ intensity }: { intensity: number }) {
  const app = useRuntime(), gl = useThree(state => state.gl);
  useLayoutEffect(() => {
    // Scenery only: a renderer that cannot build the map (headless, a test double) shows the scene without it.
    let pmrem: THREE.PMREMGenerator;
    try { pmrem = new THREE.PMREMGenerator(gl); } catch { return; }
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04).texture, previous = app.scene.environment, before = app.scene.environmentIntensity;
    app.scene.environment = environment; app.scene.environmentIntensity = intensity;
    return () => { app.scene.environment = previous; app.scene.environmentIntensity = before; environment.dispose(); room.dispose(); pmrem.dispose(); };
  }, [app, gl, intensity]);
  return null;
}
function GlassBackdrop() {
  return <mesh position={[0, 0, -0.35]} raycast={() => null}>
    <planeGeometry args={[1.6, 1.0]} />
    <shaderMaterial vertexShader={'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'} fragmentShader={backdropFragment} />
  </mesh>;
}
