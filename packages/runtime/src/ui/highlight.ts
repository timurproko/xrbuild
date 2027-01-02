import * as THREE from 'three';

/** A flat rounded-rectangle outline, centred in x/y. */
export function ringGeometry(w: number, h: number, r: number, thickness: number): THREE.ShapeGeometry {
  const path = (x: number, y: number, ww: number, hh: number, rad: number, p: THREE.Path) => {
    const k = Math.min(rad, ww / 2, hh / 2);
    p.moveTo(x + k, y); p.lineTo(x + ww - k, y); p.absarc(x + ww - k, y + k, k, -Math.PI / 2, 0, false);
    p.lineTo(x + ww, y + hh - k); p.absarc(x + ww - k, y + hh - k, k, 0, Math.PI / 2, false);
    p.lineTo(x + k, y + hh); p.absarc(x + k, y + hh - k, k, Math.PI / 2, Math.PI, false);
    p.lineTo(x, y + k); p.absarc(x + k, y + k, k, Math.PI, Math.PI * 1.5, false);
  };
  const outer = new THREE.Shape(); path(-w / 2, -h / 2, w, h, r, outer);
  const hole = new THREE.Path(); path(-w / 2 + thickness, -h / 2 + thickness, w - 2 * thickness, h - 2 * thickness, Math.max(0.0005, r - thickness), hole);
  outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 24);
}

/** A control's body in its own frame, in metres. */
export interface BodyBounds { minX: number; maxX: number; minY: number; maxY: number; maxZ: number }

/**
 * The voice highlight: an accent ring with a soft halo around a control's body. It fades in and out by itself as the renderer
 * draws it, so a control needs no per-frame code for it.
 */
export class HighlightRing extends THREE.Group {
  on = false;
  private level = 0;
  private last = 0;
  private readonly line = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  private readonly halo = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));

  constructor() {
    super();
    for (const mesh of [this.halo, this.line]) {
      mesh.renderOrder = 6; mesh.raycast = () => {}; mesh.userData.keepLook = true;
      mesh.onBeforeRender = () => this.advance();
      this.add(mesh);
    }
    this.userData.outsideBody = true;
    this.visible = false;
  }

  /** Draws the ring around `body`: a thin line in the theme's accent and a soft halo in its selected colour. */
  fit(body: BodyBounds, accent: string, halo: string = accent): void {
    const w = body.maxX - body.minX, h = body.maxY - body.minY, r = Math.min(0.014, Math.min(w, h) / 2);
    this.line.geometry.dispose(); this.halo.geometry.dispose();
    this.line.geometry = ringGeometry(w + 0.008, h + 0.008, r + 0.004, 0.0016);
    this.halo.geometry = ringGeometry(w + 0.018, h + 0.018, r + 0.009, 0.0062);
    this.position.set((body.minX + body.maxX) / 2, (body.minY + body.maxY) / 2, body.maxZ + 0.003);
    this.halo.material.color.set(halo);
    this.line.material.color.set(accent);
  }

  show(on: boolean): void {
    this.on = on;
    if (on) { this.visible = true; this.last = 0; }
  }

  private advance(): void {
    const now = typeof performance === 'undefined' ? Date.now() : performance.now();
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const rate = this.on ? 14 : 5;
    this.level += ((this.on ? 1 : 0) - this.level) * (1 - Math.exp(-rate * dt));
    this.line.material.opacity = 0.95 * this.level;
    this.halo.material.opacity = 0.28 * this.level;
    if (!this.on && this.level < 0.01) { this.level = 0; this.visible = false; }
  }

  dispose(): void {
    for (const mesh of [this.halo, this.line]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    this.removeFromParent();
  }
}
