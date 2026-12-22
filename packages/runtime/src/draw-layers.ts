// Draw layers: objects drawn over the app's scene, each layer after the one below it with the depth buffer cleared
// between them, so a hand or a dialog is never cut by scenery. A layer is a root object that stays in the app's scene
// (it still gets matrices, lights and the environment); the runtime hides it from the scene draw and draws it afterwards.
//
// A WebGLRenderer draws the runtime's own overlays (hands, cursor) as before: each clears depth inside its own draw
// (stereo.ts `clearOverlayDepth`). WebGPURenderer cannot clear in the middle of a render pass, so there those overlays use
// this path too. Roots an app registers with `addDrawLayer` use it on both renderers.
import type * as THREE from 'three';
import { showOnly } from './app-ui-scope.ts';
import { isWebGPURenderer, type AppRenderer } from './renderer-choice.ts';

const registry = new Map<THREE.Object3D, number>();

/**
 * Draws `root` (and its descendants) as a layer over the scene. Higher `order` draws later; layers of equal order share one
 * depth buffer. Works on both renderers. Returns the function that removes the layer.
 */
export function addDrawLayer(root: THREE.Object3D, order = 0): () => void {
  registry.set(root, order);
  return () => { if (registry.get(root) === order) registry.delete(root); };
}

export interface ActiveLayer { order: number; roots: THREE.Object3D[] }

/**
 * The layers drawn this frame: registered roots plus `extra` (the runtime's own hands and cursor, which a WebGPURenderer always,
 * and a WebGLRenderer while an app layer is active, draws this way), those visible and in a scene, lowest order first.
 */
export function activeLayers(extra: readonly { root: THREE.Object3D; order: number }[] = []): ActiveLayer[] {
  const byOrder = new Map<number, THREE.Object3D[]>();
  const take = (root: THREE.Object3D, order: number) => {
    if (!root.visible || !root.parent) return;
    const roots = byOrder.get(order);
    if (roots) roots.push(root); else byOrder.set(order, [root]);
  };
  for (const [root, order] of registry) take(root, order);
  for (const { root, order } of extra) take(root, order);
  return [...byOrder].sort(([a], [b]) => a - b).map(([order, roots]) => ({ order, roots }));
}

/** Clears depth for the current eye only; the colour already drawn stays. */
export function clearLayerDepth(renderer: AppRenderer): void {
  if (isWebGPURenderer(renderer)) { renderer.clearDepth(); return; }
  const state = (renderer as THREE.WebGLRenderer).state;
  // WebGL masks even clears after a depthWrite: false draw.
  state.buffers.depth.setMask(true);
  renderer.clearDepth();
}

/**
 * Draws the scene without the layer roots, then each layer over it. `drawScene` is the eye's normal draw (its passes
 * included); the layers follow it at the same viewport. Scene background and the renderer's auto clear stay off for layers.
 */
export function drawWithLayers(renderer: AppRenderer, scene: THREE.Scene, camera: THREE.Camera, layers: readonly ActiveLayer[], drawScene: () => void): void {
  if (!layers.length) { drawScene(); return; }
  const hidden: THREE.Object3D[] = [];
  for (const { roots } of layers) for (const root of roots) { root.visible = false; hidden.push(root); }
  try { drawScene(); } finally { for (const root of hidden) root.visible = true; }
  const background = scene.background, autoClear = renderer.autoClear;
  scene.background = null;
  renderer.autoClear = false;
  try {
    for (const { roots } of layers) {
      const restore = showOnly(scene, new Set(roots));
      try {
        clearLayerDepth(renderer);
        renderer.render(scene, camera);
      } finally { restore(); }
    }
  } finally {
    renderer.autoClear = autoClear;
    scene.background = background;
  }
}
