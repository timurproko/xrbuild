import * as THREE from 'three';
import type { DisplayInfo } from './host.ts';
import { KP } from './hands.ts';
import { Interactor } from './interaction/core/interactor.ts';
import type { AnyTarget } from './interaction/core/targets.ts';
import type { SceneHand } from './scene-hands.ts';
import { NOMINAL_EYE, type AppCamera, type EyePair, type PanelFrame } from './stereo.ts';
import { clearLayerDepth } from './draw-layers.ts';
import { isWebGPURenderer, type AppRenderer } from './renderer-choice.ts';
import { Button } from './ui/button.ts';
import { EyeFrost } from './ui/eye-frost.ts';
import { FROSTED_SHEET, frostedPillTheme } from './ui/frosted-dialog-style.ts';
import { Dialog } from './ui/dialog.ts';
import { KIT_PILL } from './ui/theme.ts';
import { wrapText } from './ui/label.ts';
import { accentTheme, glassTheme } from './ui/visual-theme.ts';
import { HandRays, type HandRayInput } from './xr-hand-rays.ts';

export type CloseAction = 'cancel' | 'confirm';
export type CloseChoice = CloseAction | 'backdrop';
const actions = ['cancel', 'confirm'] as const;
const label = { cancel: 'Cancel', confirm: 'Confirm' };
const titleSize = .0135; // Kit loading heading size; stays below the Settings heading on a short prompt.
const actionX = KIT_PILL.width * FROSTED_SHEET.pillScale[0] / 2 + FROSTED_SHEET.inset / 2;
// The Settings/HUD anchors fit a .55 × .336 m panel and lift the sheet 30 mm toward a 600 mm nominal eye.
const lift = .03, projectionScale = 1 - lift / NOMINAL_EYE[2];

export function closeConfirmationDom(doc: Document, title: string, scene: boolean) {
  const root = doc.createElement('div'), panel = doc.createElement('div'), heading = doc.createElement('h2');
  const buttons = { cancel: doc.createElement('button'), confirm: doc.createElement('button') };
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', title);
  heading.textContent = title;
  for (const action of actions) { const button = buttons[action]; button.type = 'button'; button.textContent = label[action]; }
  panel.append(heading, buttons.cancel, buttons.confirm); root.append(panel);
  if (scene) {
    // Focus and assistive semantics only. Stereo never draws or hit-tests a DOM imitation of the Kit controls.
    Object.assign(root.style, { position: 'fixed', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(100%)',
      opacity: '0', pointerEvents: 'none' });
  } else {
    const { family, color } = glassTheme.typography;
    Object.assign(root.style, { all: 'initial', position: 'fixed', inset: '0', display: 'grid', placeItems: 'center',
      background: '#0008', zIndex: '2147483646', fontFamily: family, color });
    Object.assign(panel.style, { padding: '22px', borderRadius: '20px', textAlign: 'center', background: '#353d47cc', backdropFilter: 'blur(14px)' });
    Object.assign(heading.style, { font: `700 18px ${family}`, margin: '0 0 18px' });
    for (const action of actions) Object.assign(buttons[action].style, { all: 'initial', margin: '0 5px', padding: '8px 20px',
      font: `600 14px ${family}`, borderRadius: '99px', color, background: action === 'confirm' ? accentTheme.colors.cap : accentTheme.colors.capDark });
  }
  return {
    root, buttons,
    sync(cursor: string, focus: CloseAction) {
      if (scene) return;
      root.style.setProperty('cursor', cursor, 'important');
      for (const action of actions) {
        buttons[action].style.setProperty('cursor', cursor, 'important');
        buttons[action].style.outline = focus === action ? '2px solid currentColor' : 'none';
      }
    },
    hit(target: EventTarget | null): CloseChoice | null {
      return target === root ? 'backdrop' : target === buttons.cancel ? 'cancel' : target === buttons.confirm ? 'confirm' : null;
    },
  };
}

/** A real Kit Dialog in a dedicated foreground scene, with its own interaction scope and the ordinary eye cameras. */
export class SceneCloseConfirmation {
  readonly scene = new THREE.Scene();
  private readonly fallbackLights = [new THREE.HemisphereLight('#f5fcff', '#adcde6', .8), new THREE.DirectionalLight('#fbfdff', 2.4)];
  readonly interaction = new Interactor();
  readonly dialog: Dialog;
  readonly buttons: Record<CloseAction, Button>;
  private readonly frame = new THREE.Group();
  private readonly frost = new EyeFrost();
  private readonly rays = new HandRays(this.interaction, (() => { let next = -20; return () => next--; })());
  private readonly subscriptions: (() => void)[];
  private readonly fadeMaterials = new Map<THREE.Material, number>();
  private readonly centreEye = new THREE.Vector3();
  private readonly cameraRotation = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private last?: number;
  private ready = false;
  private readonly approached = new Set<number>();
  private hands: SceneHand[] = [];
  private readonly display: DisplayInfo;

  constructor(title: string, display: DisplayInfo, action: (choice: CloseAction) => void) {
    this.display = display;
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.font = `${FROSTED_SHEET.titleWeight} 64px ${glassTheme.typography.family}`;
    const width = THREE.MathUtils.clamp(probe.measureText(title).width / 64 * titleSize + 2 * (FROSTED_SHEET.inset + .002), .22, .318);
    const lines = wrapText(title, width - 2 * FROSTED_SHEET.inset, titleSize, glassTheme.typography.family, FROSTED_SHEET.titleWeight);
    const titleLine = titleSize * 1.3, actionInset = FROSTED_SHEET.inset * 1.5;
    // Leave one title line of breathing room below the laid-out heading, like the welcome panel.
    const height = FROSTED_SHEET.titleInset + (lines.length / 2 + 1) * titleLine + actionInset
      + KIT_PILL.height * FROSTED_SHEET.pillScale[1] / 2;
    this.dialog = new Dialog({ title: lines.join('\n'), text: '', closable: false, appearance: 'frosted-settings', frost: 'light',
      headingSize: titleSize, width, height, lift: lift / projectionScale });
    this.dialog.name = 'app-debug-close-confirmation-dialog';
    this.dialog.attach(this.interaction).open();
    // The usual Dialog face holds actual Kit buttons; both SDK touch and ray input use the controls' own targets.
    const face = this.dialog.closeButton.parent!;
    const pane = face.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    pane.renderOrder = -10;
    this.frost.use(pane.material, FROSTED_SHEET.coverage);
    this.buttons = { cancel: new Button({ title: '', text: 'Cancel', shape: 'pill', theme: frostedPillTheme('neutral') }),
      confirm: new Button({ title: '', text: 'Confirm', shape: 'pill', theme: frostedPillTheme('primary') }) };
    for (const choice of actions) {
      const button = this.buttons[choice];
      button.name = `app-debug-close-${choice}`;
      button.title.visible = button.status.visible = false;
      button.scale.set(...FROSTED_SHEET.pillScale);
      button.position.set(choice === 'cancel' ? -actionX : actionX, -height / 2 + actionInset, FROSTED_SHEET.faceZ);
      button.traverse(o => {
        if ((o as THREE.Group).isGroup) o.renderOrder = 1;
        const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
        if (!mesh.isMesh || !mesh.material.isMeshPhysicalMaterial) return;
        mesh.material.transparent = true;
        mesh.renderOrder = -1;
      });
      face.add(button); button.attach(this.interaction);
    }
    this.focus('cancel');
    this.subscriptions = actions.map(choice => this.buttons[choice].subscribe('click', event => {
      // Mouse commits on its matching native release/click; direct poke and hand-ray use the normal Kit press edge.
      if (event.source === 'hand' || event.source === 'hand-ray') action(choice);
    }));
    this.dialog.traverse(o => {
      const m = (o as THREE.Mesh).material;
      if (!m || Array.isArray(m) || m instanceof THREE.ShaderMaterial || m.opacity <= 0) return;
      this.fadeMaterials.set(m, m.opacity); m.transparent = true;
    });
    this.frame.matrixAutoUpdate = false;
    this.scene.name = 'app-debug-close-confirmation-stereo';
    this.fallbackLights[1].position.set(-1.5, 2.2, 4);
    this.scene.add(this.frame);
    this.frame.add(this.dialog);
  }

  focus(action: CloseAction): void { for (const choice of actions) this.buttons[choice].setFocused(choice === action); }

  dismiss(): void { this.interaction.setInputBlocked(true); this.dialog.close(); }

  private choice(target: AnyTarget | null): CloseChoice | null {
    if (!target) return 'backdrop';
    for (const action of actions) if (target.object === this.buttons[action]) return action;
    return null; // Glass inside the panel is not its backdrop.
  }

  mouse(ray: THREE.Ray, phase: 'move' | 'down' | 'up' | 'hit'): CloseChoice | null {
    if (!this.ready || !this.dialog.isOpen) return null;
    const ix = this.interaction;
    ix.pointerMove(ray);
    if (phase === 'down') return ix.pointerDown(ray) ? this.choice(ix.pointer?.target ?? null) : 'backdrop';
    if (phase === 'up') ix.pointerUp();
    return this.choice(ix.targetUnder(ray));
  }

  /** Retain the pressed faces until their fingertips lift/leave, even after the controls are disposed. */
  releaseBarrier(): (hands: SceneHand[]) => boolean {
    const contacts = this.hands.flatMap(h => {
      const target = this.interaction.captured(h.hand.id);
      if (target?.kind !== 'poke') return [];
      const inverse = target.object.matrixWorld.clone().invert();
      return [{ id: h.hand.id, target, inverse, point: new THREE.Vector3() }];
    });
    return hands => hands.some(h => h.hand.pinching || h.hand.grabbing || contacts.some(contact => {
      if (contact.id !== h.hand.id) return false;
      const p = contact.point.copy(h.tip).applyMatrix4(contact.inverse);
      return p.z < contact.target.top + .012 && contact.target.inside(p.x, p.y);
    }));
  }

  update(panel: PanelFrame, camera: AppCamera, stereo: boolean, eyes: EyePair, hands: SceneHand[], now: number,
    reduced: boolean, visible: { x: number; y: number }, handRays?: readonly HandRayInput[]) {
    const dt = this.last === undefined ? 1 / 60 : Math.min(.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.hands = hands;
    const w = this.display.widthM * visible.x, h = this.display.heightM * visible.y;
    const fit = Math.min(w / .55, h / .336);
    const s = fit * projectionScale;
    const z = lift * fit;
    const ortho = camera as THREE.OrthographicCamera;
    if (!stereo && ortho.isOrthographicCamera) {
      camera.updateWorldMatrix(true, false);
      const { left, right, top, bottom, near, far, zoom } = ortho;
      const metre = Math.min((right - left) / (this.display.widthM * zoom), (top - bottom) / (this.display.heightM * zoom));
      this.centreEye.set((left + right) / 2, (top + bottom) / 2, -(near + Math.min((far - near) / 2, .5))).applyMatrix4(camera.matrixWorld);
      camera.getWorldQuaternion(this.cameraRotation);
      this.frame.matrix.compose(this.centreEye, this.cameraRotation, this.scale.setScalar(metre * s));
    } else {
      const eyeZ = Math.max(.18, (eyes.left[2] + eyes.right[2]) / 2);
      const midX = (eyes.left[0] + eyes.right[0]) / 2, midY = (eyes.left[1] + eyes.right[1]) / 2;
      this.frame.matrix.copy(panel.toWorld).multiply(new THREE.Matrix4().makeTranslation(midX * z / eyeZ, midY * z / eyeZ, 0).scale(this.scale.setScalar(s)));
    }
    this.frame.matrixWorldNeedsUpdate = true;
    this.dialog.update(reduced ? 1 : dt);
    this.dialog.updateWorldMatrix(true, true);
    // Fullscreen desktop has tracked joints, not WebXR aim poses. Use the same fingertip sightline as hand mouse
    // emulation and let the Kit's normal HandRays arbitration prefer a direct poke near the sheet.
    const eye = panel.pointToWorld([(eyes.left[0] + eyes.right[0]) / 2, (eyes.left[1] + eyes.right[1]) / 2,
      (eyes.left[2] + eyes.right[2]) / 2]);
    const accepting = this.dialog.isOpen && this.dialog.reveal === 1;
    // Geometry motion isn't finger travel. Once settled, each finger must first be outside the button press
    // zones. A hand already in a zone (or already pinching) has to disengage before it can operate the sheet.
    const present = new Set(hands.map(h => h.hand.id));
    for (const id of this.approached) if (!accepting || !present.has(id)) this.approached.delete(id);
    const eligible = accepting ? hands.filter(h => {
      if (this.approached.has(h.hand.id)) return true;
      if (h.hand.coasting || h.hand.pinching || h.hand.grabbing || actions.some(choice => this.interaction.inPokeApproachZone(this.buttons[choice], h.tip))) return false;
      this.approached.add(h.hand.id);
      return true;
    }) : [];
    if (accepting) this.rays.update(handRays ?? eligible.map(hand => ({ handId: hand.hand.id,
      ray: new THREE.Ray(eye, hand.points[KP.INDEX_TIP].clone().sub(eye).normalize()) })), eligible);
    // This Interactor only owns the sheet. Use its actual metre scale so the Kit's poke thresholds and ray planes
    // follow the animated button geometry, including the fit scale on panels of different sizes.
    const { x, y, z: depthScale } = this.buttons.cancel.getWorldScale(this.scale);
    this.interaction.update(eligible, (x + y + depthScale) / 3);
    for (const choice of actions) this.buttons[choice].update(dt);
    for (const [material, opacity] of this.fadeMaterials) material.opacity = opacity * this.dialog.reveal;
    this.ready = accepting;
  }

  render(renderer: AppRenderer, camera: THREE.Camera, world: THREE.Scene, input: readonly THREE.Object3D[]) {
    const lights: THREE.Object3D[] = [];
    world.traverseVisible(o => { if ((o as THREE.Light).isLight) lights.push(o); });
    if (!lights.length) lights.push(...this.fallbackLights);
    this.scene.environment = world.environment;
    this.scene.environmentIntensity = world.environmentIntensity;
    this.scene.environmentRotation.copy(world.environmentRotation);
    // Sample the finished app eye only inside frosted surfaces; never replace the whole image.
    // The frost samples the finished eye with a raw WebGL copy; a WebGPURenderer skips it until the Kit glass is ported.
    if (!isWebGPURenderer(renderer) && (renderer as Partial<THREE.WebGLRenderer>).copyFramebufferToTexture) this.frost.capture(renderer);
    const count = this.scene.children.length, clear = renderer.autoClear;
    const dialog = this.scene.children.slice();
    // A WebGPURenderer cannot clear depth inside one draw, so there the dialog draws first and the hands and cursor follow as
    // their own draw after a depth clear; a WebGLRenderer draws them with the dialog and they clear depth themselves.
    const split = isWebGPURenderer(renderer);
    const visible = dialog.map(o => o.visible);
    this.scene.children.push(...lights, ...(split ? [] : input)); // Draw with the app's lighting and cursor, without reparenting them.
    try {
      renderer.autoClear = false;
      // Between two draws, not inside one, so it works on both renderers.
      if (split || (renderer as THREE.WebGLRenderer).state?.buffers) clearLayerDepth(renderer);
      renderer.render(this.scene, camera);
      if (split) {
        this.scene.children.length = count;
        this.scene.children.push(...lights, ...input);
        dialog.forEach(o => { o.visible = false; });
        clearLayerDepth(renderer);
        renderer.render(this.scene, camera);
      }
    } finally {
      this.scene.children.length = count;
      dialog.forEach((o, i) => { o.visible = visible[i]; });
      renderer.autoClear = clear;
    }
  }

  dispose() {
    this.rays.reset();
    for (const off of this.subscriptions) off();
    for (const button of Object.values(this.buttons)) button.dispose();
    this.dialog.dispose(); this.frost.dispose(); this.scene.clear();
  }
}