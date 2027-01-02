// The finished voice pill: Voice Assistant's one surface under an app. Mic with its state ring, waveform, caption,
// language chip, result and the clarification choices, drawn with UI Kit parts in the Accent theme.
import * as THREE from 'three';
import { Mic, MicOff, PenLine } from 'lucide';
import { PokeTarget, type Interactor } from '@app/runtime';
import { Button, Control, Icon, Label, keepTextFocus, material, play, puck, roundedBox, type UiKitTheme } from '@app/runtime/ui';
import type { PillMode } from './model.ts';

export type { PillMode } from './model.ts';
const INK = { text: '#e8ecf2', muted: '#8a94a6', well: '#1a1e25', capDark: '#38404d', track: '#39414f', done: '#5bd18b' };
const ACCENT = '#4a7dff', ACCENT_HOVER = '#8fb0ff';
let measureContext: CanvasRenderingContext2D | null = null;
/** Measures text as a Label draws it, in metres. */
function textWidth(text: string, size: number, weight = 400, family = 'Segoe UI, system-ui, sans-serif') {
  // Tests run the scene without a canvas: an average glyph width then stands in.
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return text.length * size * 0.55;
  measureContext ??= document.createElement('canvas').getContext('2d')!;
  measureContext.font = `${weight} 64px ${family}`;
  return measureContext.measureText(text).width * (size / 64);
}

export const PILL_W = 0.34;
const ROW_H = 0.044, CHOICE_H = 0.044;
const ease = (c: number, t: number, dt: number, r = 14) => c + (t - c) * (1 - Math.exp(-r * dt));
export const LANG_NAMES: Record<string, string> = { en: 'English', ru: 'Русский', uk: 'Українська', pl: 'Polski', de: 'Deutsch' };

/** The mic: a small puck that is pressed like a button (hold it in Push to talk). */
class MicPuck extends Control {
  readonly poke: PokeTarget;
  private readonly cap = new THREE.Group();
  private readonly capMat: THREE.MeshStandardMaterial;
  readonly icon: Icon;
  private hover = 0;
  color = INK.capDark;
  constructor() {
    super('Microphone', -0.03);
    this.title.visible = this.status.visible = false;
    this.capMat = material(INK.capDark, { roughness: 0.4 });
    this.add(new THREE.Mesh(puck(0.0155, 0.003), material(INK.well)));
    this.cap.add(new THREE.Mesh(puck(0.0128, 0.007), this.capMat));
    this.icon = new Icon(Mic, { size: 0.0135, color: '#ffffff', stroke: 2.2 }); this.icon.position.z = 0.0074;
    this.cap.add(this.icon); this.cap.position.z = 0.003;
    this.add(this.cap);
    this.poke = this.target(new PokeTarget(this, { inside: (x, y) => Math.hypot(x, y) < 0.015, top: 0.01, travel: 0.004 }));
    this.listen(this.poke, (e) => { if (e.type === 'start') { play('press'); this.emit('down', {}); } if (e.type === 'end' || e.type === 'cancel') this.emit('up', {}); });
  }
  update(dt: number) {
    const s = this.poke.state;
    this.hover = ease(this.hover, s.hovering || s.mouseOver ? 1 : 0, dt, 20);
    this.cap.position.z = 0.003 - (s.held ? 0.003 : 0);
    this.capMat.color.set(this.color).lerp(new THREE.Color('#ffffff'), this.hover * 0.12);
  }
}

export interface PillChoice { label: string; primary?: boolean; run(): void }

export class VoicePill extends THREE.Group {
  mode: PillMode = 'listening';
  captions: 'live' | 'final' | 'off' = 'live';
  private readonly theme: UiKitTheme;
  private readonly interactor: Interactor;
  private readonly body: THREE.Mesh;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private bodyH = ROW_H;
  private readonly mic = new MicPuck();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly bars: THREE.Mesh[] = [];
  private readonly barMat = new THREE.MeshBasicMaterial({ color: ACCENT_HOVER });
  private readonly caption = new Label('', { size: 0.0088, weight: 500, align: 'left' });
  private readonly chip: THREE.Mesh;
  private readonly chipMat: THREE.MeshStandardMaterial;
  private chipW = 0;
  private readonly lang = new Label('EN', { size: 0.0072, weight: 700 });
  private readonly langChip: THREE.Mesh;
  private readonly langMat: THREE.MeshStandardMaterial;
  private langW = 0.026;
  private langTarget = 0.026;
  private langBuilt = 0.026;
  private langFlash = 0;
  private langFull = 0;
  private readonly progress: THREE.Mesh;
  private readonly progressTrack: THREE.Mesh;
  private choices: Button[] = [];
  private choiceOffs: Array<() => void> = [];
  private readonly choiceRow = new THREE.Group();
  private readonly question = new Label('', { size: 0.0078, weight: 600, align: 'left', tone: 'muted' });
  level = 0;
  private shownLevel = 0;
  private t = 0;
  private modeTime = 0;
  private code = 'en';
  private captionText = '';
  private captionColor = INK.text;
  private progressValue = 0;
  onMicDown?: () => void;
  onMicUp?: () => void;
  /** A press on the pill, its mic and its answers included, keeps the text field being written in. */
  private readonly unkeep = keepTextFocus(this);

  constructor(theme: UiKitTheme, interactor: Interactor) {
    super();
    this.theme = theme; this.interactor = interactor;
    this.bodyMat = material('#1e232b', { roughness: 0.6, metalness: 0.04 });
    this.body = new THREE.Mesh(this.bodyGeometry(ROW_H), this.bodyMat);
    this.body.position.z = -0.0065;
    this.add(this.body);
    const rowY = -ROW_H / 2;
    this.mic.position.set(-PILL_W / 2 + 0.0225, rowY, 0.002);
    this.mic.setTheme(theme); this.mic.attach(interactor);
    this.mic.on('down', () => this.onMicDown?.()); this.mic.on('up', () => this.onMicUp?.());
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.0158, 0.0178, 48), new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthWrite: false }));
    this.ring.position.set(this.mic.position.x, rowY, 0.0035); this.ring.raycast = () => {};
    this.add(this.mic, this.ring);
    for (let i = 0; i < 9; i++) {
      const bar = new THREE.Mesh(roundedBox(0.0016, 0.016, 0.001, 0.0008, 0.0002), this.barMat);
      bar.position.set(-PILL_W / 2 + 0.047 + i * 0.0032, rowY, 0.0005); this.bars.push(bar); this.add(bar);
    }
    this.chipMat = material('#1d3b2b', { roughness: 0.6 });
    this.chip = new THREE.Mesh(roundedBox(0.05, 0.024, 0.002, 0.012, 0.0006), this.chipMat);
    this.chip.position.set(0, rowY, -0.0012); this.chip.visible = false;
    this.caption.position.set(-PILL_W / 2 + 0.082, rowY, 0.0012);
    this.langMat = material(INK.capDark, { roughness: 0.5 });
    this.langChip = new THREE.Mesh(roundedBox(0.026, 0.018, 0.002, 0.009, 0.0006), this.langMat);
    this.langChip.position.set(PILL_W / 2 - 0.02, rowY, -0.0012);
    this.lang.position.set(PILL_W / 2 - 0.02, rowY, 0.0012);
    this.progressTrack = new THREE.Mesh(roundedBox(0.16, 0.003, 0.001, 0.0015, 0.0003), new THREE.MeshBasicMaterial({ color: INK.track }));
    this.progressTrack.position.set(-PILL_W / 2 + 0.082 + 0.08, rowY - 0.0105, 0.0006);
    this.progress = new THREE.Mesh(roundedBox(0.16, 0.003, 0.001, 0.0015, 0.0003), new THREE.MeshBasicMaterial({ color: ACCENT }));
    this.progress.position.copy(this.progressTrack.position); this.progress.position.z += 0.0004;
    this.add(this.chip, this.caption, this.langChip, this.lang, this.progressTrack, this.progress);
    this.question.position.set(-PILL_W / 2 + 0.02, -ROW_H - 0.006, 0.0012);
    this.choiceRow.position.set(0, -ROW_H - CHOICE_H / 2 - 0.006, 0);
    this.add(this.question, this.choiceRow);
    this.set('listening');
  }

  private bodyGeometry(h: number) {
    const g = roundedBox(PILL_W, h, 0.006, Math.min(ROW_H / 2, h / 2), 0.002);
    g.translate(0, -h / 2, 0);
    return g;
  }

  get language() { return this.code; }
  /** Shows the language heard: a change flashes the chip and spells the language out for a moment. */
  setLanguage(code: string) {
    if (code === this.code) return;
    this.code = code; this.langFlash = 1; this.langFull = 1.6;
  }

  set(mode: PillMode, text = '', extra: { progress?: number; field?: string } = {}) {
    if (mode !== this.mode) this.modeTime = 0;
    this.mode = mode;
    if (extra.progress !== undefined) this.progressValue = extra.progress;
    if (mode !== 'clarify' && mode !== 'proposal') this.clearChoices();
    const colors: Partial<Record<PillMode, string>> = { result: INK.done, declined: '#f0b35b', undone: '#c9d3e3', blocked: '#ff8a80', paused: INK.muted, 'push-idle': INK.muted, listening: INK.muted, loading: INK.text };
    const defaults: Partial<Record<PillMode, string>> = {
      listening: 'Listening · say a command', paused: 'Paused · press the mic to listen', 'push-idle': 'Hold the mic or V to talk', working: 'Working…',
      blocked: 'Microphone blocked · choose one in App > Audio', loading: 'Getting voice ready',
    };
    let shown = text || defaults[mode] || '';
    if (mode === 'result') shown = `✓  ${text}`;
    if (mode === 'undone') shown = `↶  Undone: ${text}`;
    if (mode === 'dictating') shown = text ? text : `Writing in ${extra.field ?? 'the field'} · say "Done" to finish`;
    if (mode === 'loading') shown = `${defaults.loading} · ${Math.round(this.progressValue * 100)} %`;
    this.captionText = shown;
    this.captionColor = colors[mode] ?? INK.text;
    this.drawCaption();
    this.mic.icon.set(mode === 'blocked' ? MicOff : mode === 'dictating' ? PenLine : Mic, '#ffffff');
  }

  /** Words heard so far: shown as they come (Live), as dots until the sentence ends (Final), or not at all (Off). */
  hear(partial: string) {
    this.set('hearing', this.captions === 'live' ? partial : this.captions === 'final' ? '…' : '');
  }

  private drawCaption() {
    const bars = this.mode === 'hearing' || this.mode === 'dictating' || this.mode === 'listening';
    const max = PILL_W - (bars ? 0.082 : 0.046) - (this.mode === 'blocked' || this.mode === 'loading' ? 0.012 : 0.045);
    let t = this.captionText;
    const size = 0.0088;
    if (textWidth(t, size, 500) > max) { while (t.length > 2 && textWidth(`…${t}`, size, 500) > max) t = t.slice(1); t = `…${t}`; }
    this.caption.set(t, this.captionColor);
    const chip = this.mode === 'result' || this.mode === 'undone' || this.mode === 'declined';
    this.chip.visible = chip;
    if (chip) {
      const w = textWidth(t, size, 500) + 0.018;
      if (Math.abs(w - this.chipW) > 0.0005) { this.chip.geometry.dispose(); this.chip.geometry = roundedBox(w, 0.024, 0.002, 0.012, 0.0006); this.chipW = w; }
      this.chip.position.x = -PILL_W / 2 + 0.082 - 0.009 + w / 2;
      this.chipMat.color.set(this.mode === 'result' ? '#1d3b2b' : this.mode === 'declined' ? '#3d3020' : '#2a303a');
    }
  }

  /** Clarification or proposal: the question on the pill and its answers as UI Kit buttons under it. */
  ask(mode: 'clarify' | 'proposal', question: string, heard: string, choices: PillChoice[]) {
    this.set(mode, question);
    this.clearChoices();
    this.question.set(this.fit(heard, PILL_W - 0.04, 0.0078, 600));
    const w = 0.07, gap = 0.008, total = choices.length * w + (choices.length - 1) * gap;
    choices.forEach((c, i) => {
      const b = new Button({ title: '', shape: 'pill', text: c.label, theme: this.theme });
      b.title.visible = b.status.visible = false;
      b.position.set(-total / 2 + w / 2 + i * (w + gap), 0, 0.001);
      b.attach(this.interactor);
      this.choiceOffs.push(b.subscribe('click', () => c.run()));
      this.choiceRow.add(b); this.choices.push(b);
    });
  }
  /** Keeps the start of a long line and ends it with an ellipsis, so it stays inside the pill. */
  private fit(text: string, max: number, size: number, weight: number) {
    let t = text;
    while (t.length > 2 && textWidth(t, size, weight) > max) t = t.slice(0, -2).trimEnd() + '…';
    return t;
  }
  private clearChoices() {
    for (const off of this.choiceOffs) off();
    for (const b of this.choices) b.dispose();
    this.choices = []; this.choiceOffs = [];
    this.question.set('');
  }

  dispose() {
    this.unkeep();
    this.clearChoices();
    this.mic.dispose();
    for (const mesh of [this.body, this.chip, this.langChip, this.progress, this.progressTrack, this.ring, ...this.bars]) mesh.geometry.dispose();
    this.removeFromParent();
  }

  get expanded() { return this.mode === 'clarify' || this.mode === 'proposal'; }

  update(dt: number) {
    this.t += dt; this.modeTime += dt;
    const targetH = this.expanded ? ROW_H + CHOICE_H + 0.026 : ROW_H;
    const h = ease(this.bodyH, targetH, dt, 16);
    if (Math.abs(h - this.bodyH) > 0.0002) { this.bodyH = h; this.body.geometry.dispose(); this.body.geometry = this.bodyGeometry(h); }
    const open = THREE.MathUtils.clamp((this.bodyH - ROW_H) / (CHOICE_H + 0.026), 0, 1);
    this.choiceRow.visible = this.question.visible = open > 0.6;
    this.choiceRow.scale.setScalar(0.92 + 0.08 * open);
    for (const b of this.choices) b.update(dt);
    this.mic.update(dt);
    // The state ring: breathes while listening, follows the voice while hearing, spins while working.
    const live = this.mode === 'hearing' || this.mode === 'dictating';
    const level = live ? this.level : 0;
    this.shownLevel = ease(this.shownLevel, level, dt, 22);
    const listening = this.mode === 'listening' || this.mode === 'result' || this.mode === 'declined' || this.mode === 'undone' || this.mode === 'clarify' || this.mode === 'proposal';
    const ringOpacity = this.mode === 'blocked' ? 0.9 : live ? 0.55 + 0.45 * this.shownLevel : this.mode === 'working' ? 0.8 : listening ? 0.3 + 0.2 * Math.sin(this.t * 2.4) : 0;
    this.ring.material.opacity = ringOpacity;
    this.ring.material.color.set(this.mode === 'blocked' ? '#ff6b6b' : this.mode === 'working' ? ACCENT_HOVER : ACCENT);
    this.ring.scale.setScalar(1 + (live ? 0.22 * this.shownLevel : this.mode === 'working' ? 0.06 * Math.sin(this.t * 10) : 0));
    this.mic.color = live ? ACCENT : this.mode === 'blocked' ? '#6b2f2f' : this.mode === 'paused' || this.mode === 'push-idle' || this.mode === 'loading' ? INK.capDark : '#3a4a72';
    // Waveform: tall bars while a voice is heard, a low ripple while waiting for one.
    const showBars = live || this.mode === 'listening';
    this.bars.forEach((bar, i) => {
      const wave = live ? 0.25 + this.shownLevel * (0.5 + 0.5 * Math.sin(this.t * 17 + i * 1.7) * Math.sin(this.t * 5.3 + i)) : 0.12 + 0.06 * Math.sin(this.t * 3 + i * 0.8);
      bar.scale.y = showBars ? Math.max(0.1, wave) : 0.001;
      bar.visible = showBars;
    });
    this.barMat.color.set(live ? ACCENT_HOVER : INK.muted);
    // Caption position follows the waveform's presence.
    this.caption.position.x = -PILL_W / 2 + (showBars ? 0.082 : 0.046);
    if (this.chip.visible) this.chip.position.x = this.caption.position.x - 0.009 + this.chipW / 2;
    if (this.mode === 'working' && this.captionText === 'Working…') { const dots = '.'.repeat(1 + Math.floor(this.t * 4) % 3); this.caption.set(`Working${dots}`, INK.text); }
    // Progress bar while the models load.
    this.progressTrack.visible = this.progress.visible = this.mode === 'loading';
    this.progress.scale.x = Math.max(0.001, this.progressValue);
    this.progress.position.x = this.progressTrack.position.x - 0.08 * (1 - this.progressValue);
    // The language chip: accent flash and the language's own name on a change, then its code again.
    this.langFlash = Math.max(0, this.langFlash - dt * 1.2);
    this.langFull = Math.max(0, this.langFull - dt);
    const label = this.langFull > 0 ? LANG_NAMES[this.code] ?? this.code : this.code.toUpperCase();
    this.lang.set(label, this.langFlash > 0 ? '#ffffff' : INK.text);
    this.langTarget = textWidth(label, 0.0072, 700) + 0.014;
    this.langW = ease(this.langW, this.langTarget, dt, 18);
    if (Math.abs(this.langW - this.langBuilt) > 0.0006) { this.langBuilt = this.langW; this.langChip.geometry.dispose(); this.langChip.geometry = roundedBox(this.langW, 0.018, 0.002, 0.009, 0.0006); }
    const right = PILL_W / 2 - 0.008;
    this.langChip.position.x = this.lang.position.x = right - this.langW / 2;
    this.langMat.color.set(INK.capDark).lerp(new THREE.Color(ACCENT), Math.min(1, this.langFlash * 1.4));
    this.langChip.visible = this.lang.visible = this.mode !== 'loading' && this.mode !== 'blocked';
  }
}
