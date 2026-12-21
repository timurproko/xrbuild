import type { Mesh, MeshBasicMaterial, Object3D } from 'three';

export type AppUiLayer = Object3D | HTMLElement;

// One registry for Kit UI roots, including controls that an app draws in a separate portal scene.
const roots = new Set<WeakRef<Object3D>>();
const entries = new WeakMap<Object3D, WeakRef<Object3D>>();
const panelSurfaces = new WeakSet<Object3D>(), textSurfaces = new WeakSet<Object3D>();

export function markKitUi(root: Object3D, role?: 'panel' | 'text'): void {
  if (role === 'panel') panelSurfaces.add(root);
  if (role === 'text') textSurfaces.add(root);
  if (entries.has(root)) return;
  const entry = new WeakRef(root);
  entries.set(root, entry); roots.add(entry);
}

function canvasInk(object: Object3D): boolean {
  const mesh = object as Mesh<import('three').BufferGeometry, MeshBasicMaterial>;
  return mesh.isMesh && mesh.geometry.type === 'PlaneGeometry' && !!(mesh.material.map as { isCanvasTexture?: boolean } | null)?.isCanvasTexture;
}

function labelPlate(object: Object3D): boolean {
  const mesh = object as Mesh<import('three').BufferGeometry, MeshBasicMaterial>;
  if (!mesh.isMesh || !mesh.material.isMeshBasicMaterial || !mesh.material.transparent || mesh.material.depthWrite) return false;
  if (!['PlaneGeometry', 'ExtrudeGeometry', 'BoxGeometry'].includes(mesh.geometry.type)) return false;
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const bounds = mesh.geometry.boundingBox;
  return !!bounds && bounds.max.z - bounds.min.z <= .005 && bounds.max.y - bounds.min.y <= .05;
}

/** Find application-composed sheets from their registered Kit branches and authored overlay ordering. */
function kitUiRoots(): Set<Object3D> {
  const marked = new Set<Object3D>();
  const groups = new Map<Object3D, Map<Object3D, { panel: boolean; text: boolean; order: number }>>();
  for (const entry of roots) {
    const root = entry.deref();
    if (!root) { roots.delete(entry); continue; }
    marked.add(root);
    const isPanel = panelSurfaces.has(root), isText = textSurfaces.has(root);
    let order = root.renderOrder;
    for (let child = root, group = root.parent; group && group.type !== 'Scene'; child = group, group = group.parent) {
      if (group.type !== 'Group') continue;
      let branches = groups.get(group);
      if (!branches) groups.set(group, branches = new Map());
      const previous = branches.get(child);
      branches.set(child, { panel: isPanel || !!previous?.panel, text: isText || !!previous?.text, order: Math.max(order, previous?.order ?? 0) });
      order = Math.max(order, group.renderOrder);
    }
  }
  for (const [group, branches] of groups) {
    const parts = [...branches.values()];
    const hasPanel = parts.some(branch => branch.panel);
    // Kit text on a thin unlit backplate (subtitles/captions), and a Kit board with a canvas plot or legend.
    if ((!hasPanel && branches.size === 1 && parts[0].text && group.children.some(labelPlate)
        && group.children.every(child => branches.has(child) || labelPlate(child)))
      || (hasPanel && group.children.some(canvasInk) && group.children.every(child => branches.has(child) || canvasInk(child)))) {
      marked.add(group);
      continue;
    }
    if (branches.size < 2 || !hasPanel) continue;
    const orders = parts.map(branch => branch.order).filter(order => order > 0);
    if (!orders.length) continue;
    const min = Math.min(...orders), max = Math.max(...orders);
    // One authored draw layer (or its adjacent pane/ink slots) can contain raw dots or custom text/models.
    // An ordinary world group with an unrelated mesh has no such relationship and must not be hidden.
    const localLayer = group.renderOrder > 0 && Math.abs(group.renderOrder - max) <= 2;
    if (max - min <= 2 && group.children.every(child => branches.has(child)
      || (child.renderOrder > 0 && child.renderOrder >= min - 2 && child.renderOrder <= max + 2)
      || (localLayer && (child as { isMesh?: boolean }).isMesh))) marked.add(group);
  }
  return marked;
}

export function suspendDomUi(root: HTMLElement): () => void {
  const value = root.style.getPropertyValue('display'), priority = root.style.getPropertyPriority('display');
  root.style.setProperty('display', 'none', 'important');
  return () => { if (value) root.style.setProperty('display', value, priority); else root.style.removeProperty('display'); };
}

// Roots drawn at full output over the scene: hands, the scene cursor, controller rays, the return control and the debug close glyph.
const overlays = new Set<WeakRef<Object3D>>();
const overlayEntries = new WeakMap<Object3D, WeakRef<Object3D>>();

export function markAppOverlay(root: Object3D): void {
  if (overlayEntries.has(root)) return;
  const entry = new WeakRef(root);
  overlayEntries.set(root, entry); overlays.add(entry);
}

export interface SuspendedOverlays {
  /** The roots this call hid, which are exactly the ones `restore` shows again. */
  roots: ReadonlySet<Object3D>;
  restore: () => void;
  /** Hides every drawn object of `scene` outside the hidden roots (see `showOnly`); returns the undo. */
  showOnly: (scene: Object3D) => () => void;
}

function suspend(appLayers: Iterable<Object3D>, appModal: Object3D | null, foreground: Object3D | undefined, withOverlays: boolean): SuspendedOverlays {
  const changed: Object3D[] = [];
  const hide = (root: Object3D) => {
    for (let at: Object3D | null = root; at; at = at.parent) if (at === foreground) return;
    if (root.visible) { root.visible = false; changed.push(root); }
  };
  for (const root of appLayers) hide(root);
  const kit = kitUiRoots();
  if (appModal && appModal.type !== 'Scene') {
    hide(appModal);
    // A composite app modal may register just its controls, with the pane as a sibling (or vice versa).
    const parent = appModal.parent;
    if (parent?.type === 'Group' && !entries.has(appModal)) for (const sibling of parent.children) {
      if (sibling === appModal || sibling.type !== 'Group') continue;
      let containsKit = false;
      sibling.traverse(node => { containsKit ||= kit.has(node); });
      if (containsKit) hide(sibling);
    }
  }
  for (const root of kit) hide(root);
  if (withOverlays) for (const entry of overlays) {
    const root = entry.deref();
    if (!root) { overlays.delete(entry); continue; }
    hide(root);
  }
  // Scoped to the draws. Never overwrite an app's visibility, animation or modal state across frames.
  const roots = new Set(changed);
  return { roots, restore: () => { for (const root of changed) root.visible = true; }, showOnly: (scene) => showOnly(scene, roots) };
}

export function suspendAppUi(appLayers: Iterable<Object3D>, appModal: Object3D | null, foreground?: Object3D): () => void {
  return suspend(appLayers, appModal, foreground, false).restore;
}

/** `suspendAppUi` plus the marked overlays: everything the upscaled scene draw must leave out of the reduced target. */
export function suspendOverlays(appLayers: Iterable<Object3D>, appModal: Object3D | null, foreground?: Object3D): SuspendedOverlays {
  return suspend(appLayers, appModal, foreground, true);
}

const drawn = (object: Object3D): boolean => {
  const o = object as { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  return !!(o.isMesh || o.isLine || o.isPoints || o.isSprite);
};

/**
 * Hides every drawn object outside `roots`, so a draw of `scene` shows only those subtrees. Lights stay: they are
 * not drawn objects, and the overlays are lit by the scene's own lights and environment.
 */
export function showOnly(scene: Object3D, roots: ReadonlySet<Object3D>): () => void {
  const hidden: Object3D[] = [];
  const visit = (object: Object3D, inside: boolean) => {
    if (!object.visible) return;
    inside ||= roots.has(object);
    if (!inside && drawn(object)) { object.visible = false; hidden.push(object); return; }
    for (const child of object.children) visit(child, inside);
  };
  visit(scene, false);
  return () => { for (const object of hidden) object.visible = true; };
}
