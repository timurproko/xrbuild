// The gifts, the greeting card, the shipping label and the parcel the Gift Workshop shows, drawn in code from primitives: no model files.
import * as THREE from 'three';
import { material, roundedBox } from '@app/runtime/ui';

export type GiftKind = 'train' | 'bear' | 'box';
export type RibbonKind = 'none' | 'silk' | 'gold' | 'striped';
export type PackKind = 'box' | 'bag' | 'paper';
export type CardStyle = 'classic' | 'festive' | 'minimal';

/** A rounded box centred on its origin in all three axes. */
function rbox(w: number, h: number, d: number, r: number, m: THREE.Material): THREE.Mesh {
  const g = roundedBox(w, h, d, r, Math.min(r, 0.002)); g.translate(0, 0, -d / 2);
  return new THREE.Mesh(g, m);
}
function sphere(r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); return mesh;
}
function cyl(r: number, h: number, m: THREE.Material, seg = 28): THREE.Mesh { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); }

/** A drawing surface; without a document (a headless test) a stand-in that draws nothing. */
function makeCanvas(): HTMLCanvasElement {
  return globalThis.document?.createElement?.('canvas') ?? ({ width: 1, height: 1, getContext: () => null } as unknown as HTMLCanvasElement);
}

let stripeTexture: THREE.CanvasTexture | null = null;
function stripes(): THREE.CanvasTexture {
  if (stripeTexture) return stripeTexture;
  const c = makeCanvas(); c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#d9443b';
    for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 8, 0); x.lineTo(i + 8 + 64, 64); x.lineTo(i + 64, 64); x.fill(); }
  }
  stripeTexture = new THREE.CanvasTexture(c); stripeTexture.colorSpace = THREE.SRGBColorSpace; stripeTexture.wrapS = stripeTexture.wrapT = THREE.RepeatWrapping; stripeTexture.repeat.set(2, 2);
  return stripeTexture;
}

export function ribbonMaterial(kind: RibbonKind): THREE.MeshStandardMaterial {
  if (kind === 'gold') return material('#e2b33f', { roughness: 0.28, metalness: 0.75 });
  if (kind === 'striped') return material('#ffffff', { roughness: 0.5, map: stripes() });
  return material('#f1dbe4', { roughness: 0.22, metalness: 0.05 });
}

/** A bow: two loops and two tails. */
export function bow(kind: RibbonKind, size = 1): THREE.Group {
  const g = new THREE.Group(); const m = ribbonMaterial(kind);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0028, 10, 24), m);
    loop.scale.set(1, 0.62, 0.5); loop.position.set(s * 0.0085, 0.003, 0); loop.rotation.z = s * 0.35; g.add(loop);
    const tail = rbox(0.0045, 0.014, 0.0012, 0.0008, m); tail.position.set(s * 0.0045, -0.007, 0.001); tail.rotation.z = s * 0.45; g.add(tail);
  }
  g.add(sphere(0.0035, m, 0, 0.003, 0.001));
  g.scale.setScalar(size);
  g.userData.bow = true;
  return g;
}

export interface GiftLook { kind: GiftKind; color: string; size: number; ribbon: RibbonKind; decoration: boolean }

/** A gift as the Customize step shows it: its main colour, its size (1 to 10), its bow and its decoration. */
export class GiftModel extends THREE.Group {
  private look: GiftLook;
  private readonly inner = new THREE.Group();
  private paint: THREE.MeshStandardMaterial;
  private bowAt = new THREE.Vector3();
  private bowObject: THREE.Object3D | null = null;
  private deco: THREE.Group | null = null;
  private strapsAt: THREE.Group | null = null;
  private t = 0;
  /** Height of the gift at size 5, metres, before the size scale. */
  height = 0.06;
  constructor(look: GiftLook) {
    super();
    this.look = { ...look };
    this.paint = material(look.color, { roughness: 0.38, metalness: 0.06 });
    this.add(this.inner);
    this.build();
  }
  get kind() { return this.look.kind; }
  private build() {
    this.inner.clear(); this.bowObject = null; this.deco = null; this.strapsAt = null;
    const k = this.look.kind;
    if (k === 'train') this.buildTrain(); else if (k === 'bear') this.buildBear(); else this.buildBox();
    this.setRibbon(this.look.ribbon); this.setDecoration(this.look.decoration); this.setSize(this.look.size);
  }
  private buildTrain() {
    const wood = material('#c99660', { roughness: 0.72 }), dark = material('#6e4a2c', { roughness: 0.6 });
    const g = this.inner;
    const chassis = rbox(0.08, 0.009, 0.034, 0.003, wood); chassis.position.set(0, -0.012, 0); g.add(chassis);
    const boiler = cyl(0.0125, 0.046, this.paint); boiler.rotation.z = Math.PI / 2; boiler.position.set(-0.012, 0.005, 0); g.add(boiler);
    const front = cyl(0.0128, 0.004, dark); front.rotation.z = Math.PI / 2; front.position.set(-0.036, 0.005, 0); g.add(front);
    const cabin = rbox(0.026, 0.032, 0.032, 0.003, this.paint); cabin.position.set(0.024, 0.009, 0); g.add(cabin);
    const window1 = rbox(0.012, 0.011, 0.0336, 0.002, dark); window1.position.set(0.024, 0.015, 0); g.add(window1);
    const roof = rbox(0.034, 0.005, 0.04, 0.0025, wood); roof.position.set(0.024, 0.027, 0); g.add(roof);
    const chimney = cyl(0.0045, 0.016, wood); chimney.position.set(-0.026, 0.024, 0); g.add(chimney);
    const cap = cyl(0.0065, 0.004, dark); cap.position.set(-0.026, 0.033, 0); g.add(cap);
    for (const x of [-0.026, -0.004, 0.022]) for (const z of [-0.018, 0.018]) {
      const w = cyl(0.0095, 0.005, dark); w.rotation.x = Math.PI / 2; w.position.set(x, -0.016, z); g.add(w);
      const hub = cyl(0.0035, 0.0056, this.paint); hub.rotation.x = Math.PI / 2; hub.position.set(x, -0.016, z); g.add(hub);
    }
    this.bowAt.set(0.024, 0.034, 0.01);
    this.height = 0.06;
  }
  private buildBear() {
    const fur = material('#b07a4a', { roughness: 0.9 }), light = material('#e3c39c', { roughness: 0.9 }), black = material('#1d1a18', { roughness: 0.3 });
    const g = this.inner;
    g.add(sphere(0.02, fur, 0, -0.008, 0, 1, 1.1, 0.9));
    g.add(sphere(0.011, light, 0, -0.01, 0.014, 1, 1.1, 0.5));
    g.add(sphere(0.016, fur, 0, 0.024, 0));
    for (const s of [-1, 1]) {
      g.add(sphere(0.0062, fur, s * 0.012, 0.037, -0.002));
      g.add(sphere(0.0035, light, s * 0.012, 0.037, 0.002, 1, 1, 0.5));
      g.add(sphere(0.0078, fur, s * 0.02, -0.003, 0.004, 0.8, 1.35, 0.8));
      g.add(sphere(0.009, fur, s * 0.011, -0.026, 0.009, 0.9, 0.8, 1.2));
      g.add(sphere(0.0022, black, s * 0.0058, 0.029, 0.0138));
    }
    g.add(sphere(0.0068, light, 0, 0.02, 0.0125, 1, 0.8, 0.8));
    g.add(sphere(0.0026, black, 0, 0.0225, 0.0178));
    // A scarf in the gift's colour.
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0032, 10, 30), this.paint); scarf.rotation.x = Math.PI / 2 - 0.2; scarf.position.set(0, 0.011, 0.001); g.add(scarf);
    const end = rbox(0.006, 0.014, 0.003, 0.0015, this.paint); end.position.set(0.006, 0.002, 0.013); end.rotation.z = 0.2; g.add(end);
    this.bowAt.set(0.011, 0.043, 0.004);
    this.height = 0.07;
  }
  private buildBox() {
    const g = this.inner;
    const box = rbox(0.05, 0.036, 0.05, 0.003, this.paint); box.position.y = -0.008; g.add(box);
    const lid = rbox(0.054, 0.011, 0.054, 0.003, this.paint); lid.position.y = 0.0145; g.add(lid);
    this.bowAt.set(0, 0.025, 0);
    this.height = 0.05;
  }
  setColor(hex: string) { this.look.color = hex; this.paint.color.set(hex); }
  setSize(size: number) { this.look.size = size; this.inner.scale.setScalar(0.72 + 0.056 * size); }
  setRibbon(kind: RibbonKind) {
    this.look.ribbon = kind;
    if (this.bowObject) this.inner.remove(this.bowObject);
    if (this.strapsAt) this.inner.remove(this.strapsAt);
    this.bowObject = null; this.strapsAt = null;
    if (kind === 'none') return;
    const b = bow(kind, this.look.kind === 'bear' ? 0.75 : 1);
    b.position.copy(this.bowAt);
    if (this.look.kind === 'bear') b.rotation.z = -0.5;
    this.bowObject = b; this.inner.add(b);
    if (this.look.kind === 'box') {
      const m = ribbonMaterial(kind); const straps = new THREE.Group();
      const a = rbox(0.0565, 0.0485, 0.009, 0.001, m); a.position.y = 0.0005; straps.add(a);
      const c = rbox(0.009, 0.0485, 0.0565, 0.001, m); c.position.y = 0.0005; straps.add(c);
      this.strapsAt = straps; this.inner.add(straps);
    }
  }
  setDecoration(on: boolean) {
    this.look.decoration = on;
    if (this.deco) this.inner.remove(this.deco);
    this.deco = null;
    if (!on) return;
    const d = new THREE.Group(); const gold = material('#ffd86b', { roughness: 0.25, metalness: 0.6, emissive: '#6b4a00', emissiveIntensity: 0.5 });
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.0028 : 0.0068; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) star.lineTo(x, y); else star.moveTo(x, y); }
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.0018, bevelEnabled: false }); starGeo.translate(0, 0, -0.0009);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(starGeo, gold); const a = (i / 6) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.05, 0.004 + Math.sin(a * 2) * 0.012, Math.sin(a) * 0.05); s.scale.setScalar(i % 2 ? 0.7 : 1);
      d.add(s);
    }
    this.deco = d; this.inner.add(d);
  }
  update(dt: number) {
    this.t += dt;
    if (this.deco) { this.deco.rotation.y = this.t * 0.6; this.deco.children.forEach((c, i) => { c.rotation.y = -this.t * 2 + i; }); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Greeting card and shipping label: canvas faces redrawn when what they show changes.
// ---------------------------------------------------------------------------------------------------------------

function wrapLines(x: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${word}` : word; if (line && x.measureText(next).width > width) { out.push(line); line = word; } else line = next; }
    out.push(line);
  }
  return out;
}

export interface CardText { to: string; from: string; message: string; style: CardStyle }
export class GreetingCard extends THREE.Group {
  private readonly canvas = makeCanvas();
  private readonly texture: THREE.CanvasTexture;
  private readonly face: THREE.Mesh;
  readonly w: number; readonly h: number;
  private last = '';
  constructor(w = 0.15, h = 0.105) {
    super();
    this.w = w; this.h = h;
    this.canvas.width = 768; this.canvas.height = Math.round(768 * h / w);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    const back = rbox(w, h, 0.0016, 0.004, material('#f3efe6', { roughness: 0.85 })); this.add(back);
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.002, h - 0.002), new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.85 }));
    this.face.position.z = 0.00085; this.add(this.face);
  }
  draw(t: CardText) {
    const key = JSON.stringify(t); if (key === this.last) return; this.last = key;
    const c = this.canvas, x = c.getContext('2d'), W = c.width, H = c.height;
    if (!x) return;
    const styles = {
      classic: { bg: '#f6efe0', ink: '#3a2d1f', accent: '#a0783a', font: 'Georgia, serif' },
      festive: { bg: '#b5322c', ink: '#fff6e8', accent: '#f1c75b', font: 'Georgia, serif' },
      minimal: { bg: '#fbfbfa', ink: '#22262d', accent: '#4a7dff', font: 'Segoe UI, sans-serif' },
    }[t.style];
    x.fillStyle = styles.bg; x.fillRect(0, 0, W, H);
    if (t.style === 'classic') { x.strokeStyle = styles.accent; x.lineWidth = 6; x.strokeRect(22, 22, W - 44, H - 44); x.lineWidth = 2; x.strokeRect(34, 34, W - 68, H - 68); }
    if (t.style === 'festive') {
      const rnd = (i: number) => (Math.sin(i * 91.7) * 43758.5453) % 1;
      for (let i = 0; i < 60; i++) { x.fillStyle = i % 3 ? styles.accent : '#ffffff'; x.globalAlpha = 0.55; x.beginPath(); x.arc(Math.abs(rnd(i)) * W, Math.abs(rnd(i + 7)) * H, 3 + Math.abs(rnd(i + 3)) * 6, 0, Math.PI * 2); x.fill(); }
      x.globalAlpha = 1;
    }
    if (t.style === 'minimal') { x.fillStyle = styles.accent; x.fillRect(60, 64, 56, 6); }
    x.fillStyle = styles.ink; x.textBaseline = 'top';
    x.font = `italic 600 40px ${styles.font}`;
    x.fillText(t.to ? `Dear ${t.to},` : 'Dear …,', 64, 90);
    x.font = `400 32px ${styles.font}`;
    const lines = wrapLines(x, t.message || 'Your message appears here as you type or speak it.', W - 128).slice(0, 5);
    x.globalAlpha = t.message ? 1 : 0.45;
    lines.forEach((l, i) => x.fillText(l, 64, 152 + i * 42));
    x.globalAlpha = 1;
    x.font = `italic 600 34px ${styles.font}`; x.textAlign = 'right';
    x.fillText(t.from ? `— ${t.from}` : '— …', W - 64, H - 92); x.textAlign = 'left';
    this.texture.needsUpdate = true;
  }
}

export interface LabelText { name: string; street: string; city: string; postal: string; country: string }
export class ShippingLabel extends THREE.Group {
  private readonly canvas = makeCanvas();
  private readonly texture: THREE.CanvasTexture;
  private last = '';
  constructor(w = 0.13, h = 0.09) {
    super();
    this.canvas.width = 640; this.canvas.height = Math.round(640 * h / w);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    const back = rbox(w, h, 0.0012, 0.003, material('#c89b66', { roughness: 0.95 })); this.add(back);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.002, h - 0.002), new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.9 }));
    face.position.z = 0.0007; this.add(face);
  }
  draw(t: LabelText) {
    const key = JSON.stringify(t); if (key === this.last) return; this.last = key;
    const c = this.canvas, x = c.getContext('2d'), W = c.width, H = c.height;
    if (!x) return;
    x.fillStyle = '#d2a774'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fbf8f1'; x.fillRect(22, 22, W - 44, H - 44);
    x.fillStyle = '#1f2329'; x.textBaseline = 'top';
    x.font = '700 22px Segoe UI, sans-serif'; x.fillText('SHIP TO', 46, 44);
    x.fillStyle = '#1f2329'; x.fillRect(46, 74, W - 92, 3);
    const rows = [t.name || 'Recipient name', t.street || 'Street address', [t.postal, t.city].filter(Boolean).join(' ') || 'Postal code  City', t.country || 'Country'];
    const real = [t.name, t.street, t.postal || t.city, t.country];
    rows.forEach((r, i) => { x.globalAlpha = real[i] ? 1 : 0.35; x.font = `${i === 0 ? 700 : 500} ${i === 0 ? 34 : 28}px Segoe UI, sans-serif`; x.fillText(r, 46, 92 + i * 44); });
    x.globalAlpha = 1;
    for (let i = 0; i < 46; i++) { const bw = (i * 7) % 3 + 1; x.fillRect(W - 250 + i * 4.6, H - 80, bw * 1.6, 44); }
    this.texture.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The parcel and the completion animation
// ---------------------------------------------------------------------------------------------------------------

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const span = (t: number, a: number, b: number) => smooth((t - a) / (b - a));
const backOut = (t: number) => { const c = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - c, 3); };

/**
 * The completion: the gift drops into its packaging, the card slides in beside it, the lid closes, the ribbon wraps and
 * the bow ties, then the parcel hops and flies off leaving a short trail, and a check takes its place. About 3.4 seconds;
 * `t` is seconds since it began.
 */
export class Completion extends THREE.Group {
  readonly duration = 3.6;
  private readonly gift: GiftModel;
  private readonly card: GreetingCard;
  private readonly parcel = new THREE.Group();
  private readonly lid: THREE.Object3D;
  private readonly straps = new THREE.Group();
  private readonly bowObj: THREE.Group;
  private readonly trail: THREE.Points;
  private readonly trailPos: Float32Array;
  private readonly pack: PackKind;
  readonly check = new THREE.Group();
  private readonly H: number;
  t = 0;
  constructor(look: GiftLook, pack: PackKind, cardText: CardText, checkLabel?: THREE.Object3D) {
    super();
    this.pack = pack;
    const kraft = material('#b98b5e', { roughness: 0.9 });
    const paperMat = material(look.color, { roughness: 0.6 });
    const wall = pack === 'paper' ? paperMat : kraft;
    const W = 0.1, H = this.H = pack === 'bag' ? 0.085 : 0.066, D = 0.08;
    // Open container: four walls and a floor, so the gift can be seen going in.
    const floor = rbox(W, 0.004, D, 0.002, wall); floor.position.y = -H / 2; this.parcel.add(floor);
    for (const [x, z, w, d] of [[0, D / 2, W, 0.004], [0, -D / 2, W, 0.004], [W / 2, 0, 0.004, D], [-W / 2, 0, 0.004, D]] as const) {
      const p = rbox(w, H, d, 0.0015, wall); p.position.set(x, 0, z); this.parcel.add(p);
    }
    if (pack === 'bag') {
      for (const s of [-1, 1]) { const handle = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0022, 8, 24, Math.PI), kraft); handle.position.set(0, H / 2, s * (D / 2 - 0.01)); this.parcel.add(handle); }
      const top = rbox(W + 0.002, 0.006, D + 0.002, 0.002, paperMat); top.position.y = H / 2 + 0.003;
      this.lid = top;
    } else {
      const lid = rbox(W + 0.006, 0.014, D + 0.006, 0.003, wall); lid.position.y = H / 2 + 0.007;
      this.lid = lid;
    }
    this.parcel.add(this.lid);
    const ribbon = ribbonMaterial(look.ribbon === 'none' ? 'silk' : look.ribbon);
    const a = rbox(W + 0.009, H + 0.02, 0.012, 0.001, ribbon); a.position.y = 0.007;
    const b = rbox(0.012, H + 0.02, D + 0.009, 0.001, ribbon); b.position.y = 0.007;
    this.straps.add(a, b); this.parcel.add(this.straps);
    this.bowObj = bow(look.ribbon === 'none' ? 'silk' : look.ribbon, 1.9);
    this.bowObj.position.set(0, H / 2 + 0.024, 0);
    this.parcel.add(this.bowObj);
    this.add(this.parcel);
    this.gift = new GiftModel({ ...look, size: Math.min(look.size, 5) });
    this.add(this.gift);
    this.card = new GreetingCard(0.07, 0.049); this.card.draw(cardText);
    this.add(this.card);
    const n = 48; this.trailPos = new Float32Array(n * 3);
    const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ color: '#ffd86b', size: 0.0055, transparent: true, opacity: 0, depthWrite: false }));
    this.add(this.trail);
    // The check that stays once the parcel is gone.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 48), material('#5bd18b', { roughness: 0.35 }));
    disc.rotation.x = Math.PI / 2; this.check.add(disc);
    if (checkLabel) { checkLabel.position.z = 0.0045; this.check.add(checkLabel); }
    this.check.position.set(0, 0.0, 0.01);
    this.add(this.check);
    this.seek(0);
  }
  /** The parcel's tilt toward the viewer, so the inside of the box is seen. */
  static readonly TILT = 0.5;
  seek(t: number) {
    this.t = t;
    const H = this.H, tilt = Completion.TILT;
    this.gift.rotation.x = tilt;
    // 0.0–0.8 s: the gift drops in.
    const drop = span(t, 0.05, 0.8);
    const giftY = THREE.MathUtils.lerp(0.11, -H / 2 + 0.024, drop);
    this.gift.position.set(0, giftY * Math.cos(tilt), giftY * Math.sin(tilt) - 0.004);
    this.gift.rotation.y = (1 - drop) * 1.6 - 0.4;
    this.gift.visible = t < 1.7;
    // 0.55–1.25 s: the card slides in from the right and tips into the parcel behind the gift.
    const slide = span(t, 0.55, 1.25);
    this.card.position.set(THREE.MathUtils.lerp(0.17, 0.0, slide), THREE.MathUtils.lerp(0.06, 0.004, slide), THREE.MathUtils.lerp(0.03, -0.012, slide));
    this.card.rotation.set(THREE.MathUtils.lerp(0.1, tilt, slide), THREE.MathUtils.lerp(-0.6, 0, slide), THREE.MathUtils.lerp(-0.3, 0, slide));
    this.card.scale.setScalar(1 - 0.2 * slide);
    this.card.visible = t < 1.7;
    // 1.25–1.75 s: the lid comes down (or the bag's top folds shut).
    const close = span(t, 1.25, 1.75);
    if (this.pack === 'bag') { this.lid.scale.y = Math.max(0.001, close); this.lid.visible = t > 1.2; }
    else { this.lid.position.y = H / 2 + 0.007 + (1 - close) * 0.05; this.lid.rotation.z = (1 - close) * 0.3; this.lid.visible = t > 1.0; }
    // 1.75–2.2 s: the ribbon wraps and the bow ties with a small overshoot.
    const wrap = span(t, 1.75, 2.0);
    this.straps.visible = wrap > 0.001; this.straps.scale.set(1, Math.max(0.001, wrap), 1);
    const tie = backOut((t - 1.9) / 0.3);
    this.bowObj.visible = t > 1.9; this.bowObj.scale.setScalar(Math.max(0.001, tie * 1.9)); this.bowObj.rotation.z = (1 - tie) * 1.2;
    // 2.25–2.45 s a small crouch, then 2.4–3.2 s it lifts, turns and flies up and away, leaving a trail.
    const crouch = Math.sin(span(t, 2.25, 2.45) * Math.PI) * 0.12;
    const fly = span(t, 2.4, 3.2), lift = fly * fly;
    this.parcel.position.set(lift * 0.34, lift * 0.3, -lift * 0.4);
    this.parcel.rotation.set(tilt - fly * 0.3, -fly * 0.7, -fly * 0.4);
    this.parcel.scale.set(1 + crouch * 0.6, 1 - crouch, 1 + crouch * 0.6);
    this.parcel.scale.multiplyScalar(1 - 0.55 * fly);
    this.parcel.visible = fly < 0.999;
    const m = this.trail.material as THREE.PointsMaterial;
    m.opacity = fly > 0 ? 0.9 * (1 - span(t, 3.0, 3.45)) : 0;
    const count = this.trailPos.length / 3;
    for (let i = 0; i < count; i++) {
      const f = Math.max(0, fly - (i / count) * 0.4), l = f * f;
      this.trailPos[i * 3] = l * 0.34 + Math.sin(i * 12.9) * 0.005 * i / count;
      this.trailPos[i * 3 + 1] = l * 0.3 + Math.cos(i * 7.3) * 0.005 * i / count;
      this.trailPos[i * 3 + 2] = -l * 0.4;
    }
    (this.trail.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    // 3.0–3.35 s: the check pops in where the parcel stood.
    const pop = backOut((t - 3.0) / 0.35);
    this.check.visible = t > 3.0; this.check.scale.setScalar(Math.max(0.001, pop));
  }
  update(dt: number) { this.seek(Math.min(this.duration, this.t + dt)); this.gift.update(dt); }
  get finished() { return this.t >= this.duration; }
}
