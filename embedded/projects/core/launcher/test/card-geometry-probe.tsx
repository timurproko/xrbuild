import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { LauncherCard } from '../src/index.ts';

declare global {
  interface Window {
    launches: number;
    beforeDraw: boolean;
    result?: { icon: boolean; mesh?: boolean; color?: string; calls: number };
  }
}

window.launches = 0;
const mount = mountApp(document.body, <>
  <hemisphereLight args={[0xffffff, 0x444444, 3]} />
  <LauncherCard
    entry={{ title: 'Sample app', description: '', launchUrl: new URL('/destination/', location.href).href, defaultIcon3d: true, defaultSphere: true, iconColor: 'amber' }}
    index={0} x={0} launching={null} onLaunch={() => window.launches++} />
</>, {
  autoStart: false,
  camera: { position: [0, 0, 0.67] },
  runtime: { pointer: false, mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 } },
});
await mount.ready;
let sphere: (THREE.Object3D & { geometry?: THREE.BufferGeometry; isMesh?: boolean; material?: THREE.MeshStandardMaterial }) | undefined;
mount.app.scene.traverse((object: NonNullable<typeof sphere>) => {
  if (object.geometry?.type === 'SphereGeometry' && object.parent?.name === 'app-icon') sphere = object;
});
window.beforeDraw = !!sphere;
let frames = 0;
const off = mount.app.onComponentFrame(() => {
  if (++frames < 3) return;
  window.result = { icon: !!sphere, mesh: sphere?.isMesh, color: sphere?.material?.color.getHexString(), calls: mount.app.renderer.info.render.calls };
  off();
});
window.addEventListener('pagehide', () => void mount.dispose(), { once: true });
mount.app.start();
