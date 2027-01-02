import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame, useRuntime } from '@app/runtime/react';
import { accentThemeFor, COLORS as KIT_COLORS, Label as KitLabel, material, puck, type Keyboard as KeyboardObject, type Label as LabelObject, type OptionTiles as OptionTilesObject, type TextField as TextFieldObject } from '@app/runtime/ui';
import { UiKitThemeProvider, Board, Keyboard, Label, type UiKitThemeSelection } from '@app/ui-components';
import { useVoiceAction, useVoiceScene } from '../react.tsx';
import { VoiceButton, VoiceGlassCard, VoiceOptionTiles, VoiceSegmented, VoiceSlider, VoiceStepBar, VoiceStepper, VoiceSwatches, VoiceSwitch, VoiceTextField } from '../adapters/ui-kit.tsx';
import { VoicePill } from '../pill/voice-pill.tsx';
import { Completion, GiftModel, GreetingCard, ShippingLabel, type CardStyle, type GiftKind, type PackKind, type RibbonKind } from './gifts.ts';
import { COLORS, FIELDS, GIFTS, GO_WORDS, PACKS, QUANTITY_MAX, REQUIRED, RIBBONS, SCENES, START_OVER, STEP_NAMES, STEP_SCENES, STYLES, stepWhy, type SceneId } from './spec.ts';

const BOARD_W = 0.56, BOARD_H = 0.36;
/** The board's rounded outline; the dimmer is drawn a little nearer than the board, so it is scaled down to end with the board's own corners. */
const dimmerShape = (() => {
  const w = BOARD_W / 2, h = BOARD_H / 2, r = 0.0135, shape = new THREE.Shape();
  shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r); shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h); shape.lineTo(-w + r, h); shape.quadraticCurveTo(-w, h, -w, h - r); shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return new THREE.ShapeGeometry(shape);
})();
const LEFT = -BOARD_W / 2 + 0.025, RIGHT = BOARD_W / 2 - 0.025;
const NAV_Y = -BOARD_H / 2 + 0.028, TOP_Y = BOARD_H / 2 - 0.028;
/** The voice pill hangs from this height, just under the board; the headset keyboard lies under it. */
const PILL_Y = -BOARD_H / 2 - 0.012, PILL_H = 0.044, KEYBOARD_H = 0.111, KEYBOARD_GAP = 0.016;
const AMBER = '#f0b35b';

const controlSpec = (id: string) => SCENES.flatMap(scene => scene.controls).find(control => control.id === id)!;
const aliases = (id: string) => controlSpec(id).aliases;
const optionAliases = (id: string) => controlSpec(id).options!.map(option => option.aliases ?? []);
const SEGMENT = (count: number) => count * 0.034 + (count - 1) * 0.003 + 0.008;

interface Workshop {
  step: number; reached: number; gift: string; color: string; size: number; ribbon: RibbonKind; pack: PackKind; deco: boolean; style: CardStyle;
  text: Record<string, string>; quantity: number; dialog: boolean; errors: Record<string, string>; hint: boolean;
}
const fresh = (): Workshop => ({ step: 0, reached: 0, gift: '', color: 'gold', size: 5, ribbon: 'silk', pack: 'box', deco: true, style: 'classic',
  text: Object.fromEntries(FIELDS.map(field => [field.id, ''])), quantity: 1, dialog: false, errors: {}, hint: false });

export interface TestSceneProps {
  theme?: UiKitThemeSelection; accentColor?: string;
  /** `field` shows the keyboard whenever a text field has the focus, on a desktop too; the default shows it in a headset only. */
  keyboardWhen?: 'headset' | 'field';
}

/**
 * The Gift Workshop: six steps made only of UI Kit controls, each declared to Voice Assistant by its adapter, so what is said runs
 * the handler a click, a drag or a poke runs. The voice pill hangs under the board and the keyboard under the pill in a headset.
 */
export function TestScene({ theme, accentColor, keyboardWhen }: TestSceneProps) {
  const selection = theme === 'accent' ? accentThemeFor(accentColor) : theme;
  return <UiKitThemeProvider theme={selection} defaultTheme="accent"><Workshop keyboardWhen={keyboardWhen} /></UiKitThemeProvider>;
}

/** Shrinks the workshop to the part of the panel the window shows, so a window of another shape crops none of it. */
function FitShown({ children, keyboard }: { children: ReactNode; keyboard: boolean }) {
  const app = useRuntime();
  const group = useRef<THREE.Group>(null);
  const top = BOARD_H / 2 + 0.005, bottom = PILL_Y - 0.114 - (keyboard ? KEYBOARD_GAP + KEYBOARD_H - 0.02 : 0);
  const half = { width: BOARD_W / 2 + 0.01, height: (top - bottom) / 2 }, centre = (top + bottom) / 2;
  useFrame(() => {
    const shown = app.runtime.visibleDisplay(), metre = app.runtime.metre;
    const scale = Math.min(1, (shown.widthM * metre / 2 - 0.015) / half.width, (shown.heightM * metre / 2 - 0.015) / half.height);
    group.current?.scale.setScalar(Math.max(0.01, scale));
  });
  return <group ref={group}><group position={[0, -centre, 0]}>{children}</group></group>;
}

/** A step slides in a short way as it is shown. */
function Slide({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame(({ deltaSeconds }) => {
    t.current = Math.min(1, t.current + Math.min(0.1, deltaSeconds) / 0.28);
    const e = 1 - Math.pow(1 - t.current, 3);
    group.current?.position.set((1 - e) * 0.025, 0, (1 - e) * -0.01);
  });
  return <group ref={group}>{children}</group>;
}

/** A gift that keeps the look it is given: colour, size, bow and decoration. */
function useGift(kind: string, look: { color: string; size: number; ribbon: RibbonKind; deco: boolean }) {
  const model = useMemo(() => new GiftModel({ kind: kind as GiftKind, color: look.color, size: look.size, ribbon: look.ribbon, decoration: look.deco }), [kind]);
  const shown = useRef({ ribbon: look.ribbon, deco: look.deco });
  useEffect(() => () => { model.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) mesh.geometry.dispose(); }); }, [model]);
  useLayoutEffect(() => {
    model.setColor(look.color); model.setSize(look.size);
    if (shown.current.ribbon !== look.ribbon) { model.setRibbon(look.ribbon); shown.current.ribbon = look.ribbon; }
    if (shown.current.deco !== look.deco) { model.setDecoration(look.deco); shown.current.deco = look.deco; }
  }, [model, look.color, look.size, look.ribbon, look.deco]);
  useFrame(({ deltaSeconds }) => { model.update(Math.min(0.1, deltaSeconds)); });
  return model;
}

function Turning({ children, position, tilt, spin }: { children: ReactNode; position: [number, number, number]; tilt: number; spin: (time: number) => number }) {
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  useFrame(({ deltaSeconds }) => { time.current += Math.min(0.1, deltaSeconds); if (group.current) group.current.rotation.y = spin(time.current); });
  return <group position={position} rotation={[tilt, 0, 0]}><group ref={group}>{children}</group></group>;
}

function GiftStage({ gift, color, size, ribbon, deco }: { gift: string; color: string; size: number; ribbon: RibbonKind; deco: boolean }) {
  const model = useGift(gift, { color, size, ribbon, deco });
  const plinth = useMemo(() => { const mesh = new THREE.Mesh(puck(0.06, 0.008), material('#2a313c', { roughness: 0.55 })); mesh.rotation.x = -Math.PI / 2; mesh.position.y = -0.05; return mesh; }, []);
  const big = useMemo(() => { const holder = new THREE.Group(); model.scale.setScalar(1.5); model.position.y = -0.006; holder.add(model); return holder; }, [model]);
  return <Turning position={[-0.165, -0.004, 0.045]} tilt={0.22} spin={time => Math.sin(time * 0.5) * 0.5 + time * 0.15}><primitive object={plinth} /><primitive object={big} /></Turning>;
}

function SmallGift({ gift, color, size, ribbon, deco }: { gift: string; color: string; size: number; ribbon: RibbonKind; deco: boolean }) {
  const model = useGift(gift, { color, size, ribbon, deco });
  const holder = useMemo(() => { const group = new THREE.Group(); model.scale.setScalar(0.95); group.add(model); return group; }, [model]);
  return <Turning position={[0.17, 0.035, 0.05]} tilt={0.18} spin={time => -0.4 + Math.sin(time * 0.6) * 0.25}><primitive object={holder} /></Turning>;
}

/** The greeting card and the shipping label draw their text on a canvas, again when what they show changes. */
function CardFace({ text, width, height, position, rotation }: { text: ConstructorParameters<typeof Object>[0] & { to: string; from: string; message: string; style: CardStyle }; width: number; height: number; position: [number, number, number]; rotation: [number, number, number] }) {
  const card = useMemo(() => new GreetingCard(width, height), [width, height]);
  useLayoutEffect(() => { card.draw(text); }, [card, text.to, text.from, text.message, text.style]);
  return <primitive object={card} position={position} rotation={rotation} />;
}

function LabelFace({ text }: { text: { name: string; street: string; city: string; postal: string; country: string } }) {
  const label = useMemo(() => new ShippingLabel(0.15, 0.1), []);
  useLayoutEffect(() => { label.draw(text); }, [label, text.name, text.street, text.city, text.postal, text.country]);
  return <primitive object={label} position={[0.16, 0.004, 0.03]} rotation={[-0.04, -0.28, 0.02]} />;
}

/** The finished order: the gift is packed, tied and sent off, then the check and the words stay. 3.6 seconds. */
function Finish({ G, onReady }: { G: Workshop; onReady(): void }) {
  const title = useRef<LabelObject>(null);
  const [words, setWords] = useState(false);
  const done = useRef(false);
  const completion = useMemo(() => {
    const tick = new KitLabel('✓', { size: 0.024, weight: 700, color: '#ffffff' });
    const color = COLORS.find(item => item.value === G.color)?.hex ?? '#d8a93b';
    const made = new Completion({ kind: (G.gift || 'box') as GiftKind, color, size: G.size, ribbon: G.ribbon, decoration: G.deco }, G.pack, { to: G.text.to, from: G.text.from, message: G.text.message, style: G.style }, tick);
    made.position.set(0, 0, 0.03); made.check.position.y = 0.035;
    return made;
  }, []);
  useEffect(() => () => { completion.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) mesh.geometry.dispose(); }); }, [completion]);
  useFrame(({ deltaSeconds }) => {
    completion.update(Math.min(0.1, deltaSeconds));
    const shown = completion.t > 3.05 ? Math.min(1, (completion.t - 3.05) / 0.35) : 0;
    if (shown > 0 && !words) setWords(true);
    title.current?.scale.setScalar(0.92 + 0.08 * shown);
    if (title.current) title.current.position.y = -(1 - shown) * 0.008;
    if (shown > 0.5 && !done.current) { done.current = true; onReady(); }
  });
  return <>
    <primitive object={completion} />
    <Label ref={title} text="The gift is on its way" size={0.017} weight={700} position={[0, -0.03, 0.001]} visible={words} />
    <Label text="Simulated order: nothing was paid or sent." size={0.0082} weight={500} tone="muted" position={[0, -0.058, 0.001]} visible={words} />
  </>;
}

function Workshop({ keyboardWhen }: { keyboardWhen?: 'headset' | 'field' }) {
  const app = useRuntime();
  const [G, setG] = useState<Workshop>(fresh);
  // Handlers read the latest state at once, so a sentence such as "teddy bear and continue" sees the bear when Continue runs.
  const latest = useRef(G);
  const update = (patch: Partial<Workshop> | ((now: Workshop) => Partial<Workshop>)) => {
    latest.current = { ...latest.current, ...(typeof patch === 'function' ? patch(latest.current) : patch) };
    setG(latest.current);
  };
  // A new round builds every control again with its first value; the kit controls keep their own state otherwise.
  const [round, setRound] = useState(0);
  const [ready, setReady] = useState(false);
  const fields = useRef(new Map<string, TextFieldObject>());
  const tiles = useRef<OptionTilesObject>(null);
  const keyboard = useRef<KeyboardObject>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useVoiceScene(G.dialog ? 'review-dialog' : STEP_SCENES[G.step]);
  useLayoutEffect(() => {
    const before = app.scene.background;
    app.scene.background = new THREE.Color(KIT_COLORS.background);
    return () => { app.scene.background = before; };
  }, [app]);

  const giftTiles = useMemo(() => GIFTS.map(gift => ({ value: gift.value as string, label: gift.label as string, caption: gift.caption as string,
    model: new GiftModel({ kind: gift.value, color: '#d8a93b', size: 5, ribbon: 'none', decoration: false }) })), []);
  const hex = COLORS.find(item => item.value === G.color)?.hex ?? '#d8a93b';
  const giftName = GIFTS.find(item => item.value === G.gift)?.label ?? 'No gift chosen';
  const colorName = COLORS.find(item => item.value === G.color)!.label;
  const live = !G.dialog;

  const goto = (step: number) => {
    const now = latest.current;
    if (step < 0 || step > 5 || step > now.reached + 1 && step !== 5) return;
    for (const field of fields.current.values()) if (field.focused) field.blur('code');
    setReady(false);
    update({ step, reached: Math.max(now.reached, step), dialog: false, hint: false });
  };
  const startAgain = () => { latest.current = fresh(); setG(latest.current); setReady(false); setRound(r => r + 1); };
  useVoiceAction({ ...START_OVER, perform: startAgain });

  /** Continue stays pressable: what is missing is said where it is, and the person is not moved on. */
  const next = () => {
    const now = latest.current;
    if (now.step === 0 && !now.gift) {
      update({ hint: true });
      tiles.current?.setHighlighted(true);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => { tiles.current?.setHighlighted(false); }, 1500);
      return;
    }
    const missing = FIELDS.filter(field => field.scene === STEP_SCENES[now.step] && REQUIRED.has(field.id) && !now.text[field.id].trim());
    if (missing.length) { update({ errors: { ...now.errors, ...Object.fromEntries(missing.map(field => [field.id, `${field.label} is needed`])) } }); return; }
    goto(now.step + 1);
  };
  const reset = () => { update({ color: 'gold', size: 5, ribbon: 'silk', pack: 'box', deco: true }); setRound(r => r + 1); };
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);

  const nextField = (id: string) => {
    const ids = FIELDS.filter(field => field.scene === STEP_SCENES[latest.current.step]).map(field => field.id);
    const following = ids[ids.indexOf(id) + 1];
    if (following) fields.current.get(following)?.focus('keyboard');
  };
  const field = (id: string, x: number, y: number, width: number, lines = 1) => {
    const spec = FIELDS.find(item => item.id === id)!;
    return <VoiceTextField key={id} voiceId={id} voiceAliases={spec.aliases} title={spec.label} placeholder={spec.placeholder} width={width} lines={lines} required={REQUIRED.has(id)}
      value={G.text[id]} error={G.errors[id] ?? ''} enabled={live} position={[x, y, 0]}
      ref={object => { if (object) fields.current.set(id, object); else fields.current.delete(id); }}
      onChange={event => update(now => ({ text: { ...now.text, [id]: event.value as string }, errors: { ...now.errors, [id]: '' } }))}
      onAction={event => { if (event.type === 'next') nextField(id); }} />;
  };
  const nav = (id: 'back' | 'reset' | 'continue', text: string, x: number, click: () => void, submit = false) =>
    <VoiceButton key={id} voiceId={id} voiceAliases={aliases(id)} title={text} text={text} shape="pill" compact enabled={live} submit={submit} position={[x, NAV_Y, 0]} onClick={click} />;

  const keyboardSpace = keyboardWhen === 'field' || app.runtime.presenting;
  const cardText = { to: G.text.to, from: G.text.from, message: G.text.message, style: G.style };
  const fit = (text: string, limit = 64) => text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
  const ribbonName = G.ribbon === 'none' ? 'no ribbon' : `${RIBBONS.find(item => item.value === G.ribbon)!.label.toLowerCase()} ribbon`;
  const reviewRows: Array<[string, string, string]> = [
    ['Gift', 'gift', giftName],
    ['Customize', 'customize', `${colorName}, size ${G.size}, ${ribbonName}, in a ${G.pack}${G.deco ? ', decorated' : ''}`],
    ['Card', 'card', G.text.to || G.text.message ? `${STYLES.find(item => item.value === G.style)!.label} card to ${G.text.to || '…'}: “${G.text.message || '…'}”` : 'No card written yet'],
    ['Delivery', 'delivery', [G.text['recipient-name'], G.text['street-address'], [G.text['postal-code'], G.text.city].filter(Boolean).join(' '), G.text.country].filter(Boolean).join(', ') || 'No address yet'],
  ];
  const orderText = `${G.quantity} × ${GIFTS.find(item => item.value === G.gift)?.label.toLowerCase() ?? 'gift'}, ${colorName.toLowerCase()}, to ${G.text['recipient-name'] || 'the recipient'} in ${G.text.city || 'their city'}.\nThis is a simulated order: nothing is paid or sent.`;

  return <>
    <hemisphereLight args={['#dfe8ff', '#1a1e26', 1.6]} />
    <directionalLight color="#ffffff" intensity={2.2} position={[-0.3, 0.5, 0.8]} />
    <FitShown keyboard={keyboardSpace}>
      <Board width={BOARD_W} height={BOARD_H} position={[0, 0, -0.01]} />
      <Label text="Gift Workshop" size={0.0125} weight={700} align="left" position={[LEFT, TOP_Y, 0.001]} />
      <VoiceStepBar voiceId="steps" names={STEP_NAMES} current={G.step} reached={G.reached} lockAtEnd enabled={live} position={[RIGHT - 0.178, TOP_Y, 0]}
        stepAliases={STEP_NAMES.map((_, index) => GO_WORDS[index] ?? [])} stepWhy={index => stepWhy(index, G.gift)} onChange={event => goto(event.index as number)} />
      <Slide key={`${G.step}-${round}`}>
        {G.step === 0 && <>
          <Label text="What would you like to send?" size={0.0108} weight={700} align="left" position={[LEFT, 0.118, 0.001]} />
          <Label text={G.hint ? 'Choose a gift first' : 'Point at a gift, or say its name.'} size={0.0076} weight={500} align="right" tone={G.hint ? undefined : 'muted'} color={G.hint ? AMBER : undefined} position={[RIGHT, 0.118, 0.001]} />
          <VoiceOptionTiles voiceId="gift" voiceAliases={aliases('gift')} optionAliases={optionAliases('gift')} title="Gift" items={giftTiles} compact enabled={live} position={[0, -0.016, 0]}
            ref={tiles} onChange={event => update({ gift: event.value as string, hint: false })} />
          {nav('continue', 'Continue', RIGHT - 0.039, next)}
        </>}
        {G.step === 1 && <>
          <GiftStage gift={G.gift || 'box'} color={hex} size={G.size} ribbon={G.ribbon} deco={G.deco} />
          <Label text={`${giftName} · ${colorName} · Size ${G.size}`} size={0.0078} weight={500} tone="muted" position={[-0.165, -0.102, 0.001]} />
          <VoiceSwatches voiceId="color" voiceAliases={aliases('color')} optionAliases={optionAliases('color')} title="Color" titleAbove items={COLORS.map(item => ({ value: item.value, label: item.label, color: item.hex }))}
            initialIndex={COLORS.findIndex(item => item.value === G.color)} enabled={live} position={[-0.0007, 0.078, 0]} onChange={event => update({ color: event.value as string })} />
          <VoiceSlider voiceId="size" voiceAliases={aliases('size')} title="Size" titleAbove range={{ min: 1, max: 10, step: 1 }} length={0.105} steps={10} labelSide="none" value={(G.size - 1) / 9}
            enabled={live} position={[0.191, 0.078, 0]} onChange={event => update({ size: (event.step as number) + 1 })} />
          <VoiceSegmented voiceId="ribbon" voiceAliases={aliases('ribbon')} optionAliases={optionAliases('ribbon')} values={RIBBONS.map(item => item.value)} title="Ribbon" titleAbove
            options={RIBBONS.map(item => item.label)} initialIndex={RIBBONS.findIndex(item => item.value === G.ribbon)} enabled={live} position={[-0.06 + SEGMENT(4) / 2, 0, 0]}
            onChange={event => update({ ribbon: RIBBONS[event.index as number].value })} />
          <VoiceSegmented voiceId="packaging" voiceAliases={aliases('packaging')} optionAliases={optionAliases('packaging')} values={PACKS.map(item => item.value)} title="Packaging" titleAbove
            options={PACKS.map(item => item.label)} initialIndex={PACKS.findIndex(item => item.value === G.pack)} enabled={live} position={[RIGHT - SEGMENT(3) / 2, 0, 0]}
            onChange={event => update({ pack: PACKS[event.index as number].value })} />
          <VoiceSwitch voiceId="decoration" voiceAliases={aliases('decoration')} title="Decoration" titleAbove initialOn={G.deco} enabled={live} position={[-0.028, -0.078, 0]}
            onChange={event => update({ deco: event.on as boolean })} />
          {nav('back', 'Back', LEFT + 0.039, () => goto(G.step - 1))}
          {nav('reset', 'Reset', 0, reset)}
          {nav('continue', 'Continue', RIGHT - 0.039, next)}
        </>}
        {G.step === 2 && <>
          {field('to', LEFT + 0.0725, 0.085, 0.145)}
          {field('from', LEFT + 0.3 - 0.0725, 0.085, 0.145)}
          {field('message', LEFT + 0.15, 0.004, 0.3, 3)}
          <VoiceSegmented voiceId="card-style" voiceAliases={aliases('card-style')} optionAliases={optionAliases('card-style')} values={STYLES.map(item => item.value)} title="Card style" titleAbove
            options={STYLES.map(item => item.label)} initialIndex={STYLES.findIndex(item => item.value === G.style)} enabled={live} position={[LEFT + SEGMENT(3) / 2, -0.086, 0]}
            onChange={event => update({ style: STYLES[event.index as number].value })} />
          <CardFace text={cardText} width={0.18} height={0.126} position={[0.155, 0, 0.03]} rotation={[-0.04, -0.28, 0.02]} />
          <Label text="Live preview" size={0.0068} weight={600} tone="muted" position={[0.155, -0.082, 0.001]} />
          {nav('back', 'Back', LEFT + 0.039, () => goto(G.step - 1))}
          {nav('continue', 'Continue', RIGHT - 0.039, next, true)}
        </>}
        {G.step === 3 && <>
          {field('recipient-name', LEFT + 0.15, 0.092, 0.3)}
          {field('street-address', LEFT + 0.15, 0.03, 0.3)}
          {field('city', LEFT + 0.095, -0.032, 0.19)}
          {field('postal-code', LEFT + 0.25, -0.032, 0.1)}
          {field('country', LEFT + 0.095, -0.094, 0.19)}
          <LabelFace text={{ name: G.text['recipient-name'], street: G.text['street-address'], city: G.text.city, postal: G.text['postal-code'], country: G.text.country }} />
          <Label text="Shipping label" size={0.0068} weight={600} tone="muted" position={[0.16, -0.07, 0.001]} />
          {nav('back', 'Back', LEFT + 0.039, () => goto(G.step - 1))}
          {nav('continue', 'Continue', RIGHT - 0.039, next, true)}
        </>}
        {G.step === 4 && <>
          {reviewRows.map(([name, key, value], index) => {
            const y = 0.094 - index * 0.046;
            return <group key={key}>
              <Label text={name} size={0.0066} weight={700} align="left" tone="muted" tracking={0.12} uppercase position={[LEFT, y + 0.0075, 0.001]} />
              <Label text={fit(value)} size={0.0086} weight={500} align="left" position={[LEFT, y - 0.0065, 0.001]} />
              {index < 3 && <mesh position={[LEFT + 0.15, y - 0.023, 0.0005]}><planeGeometry args={[0.3, 0.0006]} /><meshBasicMaterial color="#2c333e" /></mesh>}
              <VoiceButton voiceId={`edit-${key}`} voiceAliases={aliases(`edit-${key}`)} title={`Edit ${key}`} text="Edit" shape="pill" compact enabled={live} position={[0.02, y, 0]} onClick={() => goto(index)} />
            </group>;
          })}
          <SmallGift gift={G.gift || 'box'} color={hex} size={G.size} ribbon={G.ribbon} deco={G.deco} />
          <CardFace text={cardText} width={0.07} height={0.049} position={[0.215, 0, 0.035]} rotation={[0, -0.45, 0.08]} />
          <VoiceStepper voiceId="quantity" voiceAliases={aliases('quantity')} title="Quantity" titleAbove value={G.quantity} min={1} max={QUANTITY_MAX} unit={['gift', 'gifts']} enabled={live} position={[0.17, -0.085, 0]}
            onChange={event => update({ quantity: event.value as number })} />
          <Label text="Simulated order: nothing is paid or sent." size={0.0068} weight={500} align="left" tone="muted" position={[LEFT, -0.1, 0.001]} />
          {nav('back', 'Back', LEFT + 0.039, () => goto(G.step - 1))}
          <VoiceButton key="confirm-order" voiceId="confirm-order" voiceAliases={aliases('confirm-order')} title="Confirm order" text="Confirm order" shape="pill" compact enabled={live} position={[RIGHT - 0.039, NAV_Y, 0]}
            onClick={() => update({ dialog: true })} />
        </>}
        {G.step === 5 && <>
          <Finish G={latest.current} onReady={() => setReady(true)} />
          <VoiceButton voiceId="start-again" voiceAliases={aliases('start-again')} title="Start again" text="Start again" shape="pill" compact enabled={ready} visible={ready} position={[0, NAV_Y, 0]} onClick={startAgain} />
        </>}
      </Slide>
      {G.dialog && <>
        <mesh position={[0, -0.006, 0.055]} scale={0.95}><primitive object={dimmerShape} attach="geometry" /><meshBasicMaterial color="#0b0d11" transparent opacity={0.55} depthWrite={false} /></mesh>
        <VoiceGlassCard voiceId="order" voiceAliases={{ Cancel: controlSpec('order-cancel').aliases!, 'Place order': controlSpec('order-place-order').aliases! }} voiceWindow={{ dismiss: 'Cancel', guarded: ['Place order'] }}
          title="Place the order?" text={orderText} actions={['Cancel', 'Place order']} width={0.3} position={[0, 0.005, 0.07]}
          onAction={event => { if ((event.index as number) === 1) update({ dialog: false, step: 5, reached: 5 }); else update({ dialog: false }); if ((event.index as number) === 1) setReady(false); }} />
      </>}
      <VoicePill position={[0, PILL_Y, 0.004]} />
      <Keyboard ref={keyboard} showWhen={keyboardWhen} position={[0, PILL_Y - PILL_H - KEYBOARD_GAP - KEYBOARD_H / 2, 0.03]} />
    </FitShown>
  </>;
}
