import * as THREE from 'three';
import { createRuntime, type UpscalerType } from '../../src/index.ts';

const width = 192, height = 128;

async function switchType(from: UpscalerType, to: UpscalerType) {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  const gl = renderer.getContext();
  const runtime = createRuntime(renderer, {
    pointer: false,
    rendering: { antialias: 'off', ambientOcclusion: 'off', upscale: '50', upscaler: from },
  });
  runtime.view.setEyeSize(width, height);
  runtime.view.applyCanvasSize();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#202844');
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(3, 4), new THREE.MeshBasicMaterial({ color: '#f4efdc' }));
  plate.position.x = -1.5;
  plate.rotation.z = Math.PI / 7;
  scene.add(plate);
  const camera = new THREE.OrthographicCamera(-1.5, 1.5, 1, -1, 0.1, 10);
  camera.position.z = 2;

  async function frame() {
    const deadline = performance.now() + 3000;
    while (!runtime.view.scenePass && performance.now() < deadline) await new Promise(requestAnimationFrame);
    if (!runtime.view.scenePass) throw new Error('The WebGL scene pass did not become ready');
    runtime.render(scene, camera);
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`WebGL pixel read failed: ${error}`);
    return { pixels, sceneSize: runtime.sceneSize };
  }

  try {
    const initial = await frame();
    runtime.setRendering({ upscaler: to });
    return { initial, switched: await frame() };
  } finally {
    runtime.dispose();
    plate.geometry.dispose();
    plate.material.dispose();
    renderer.dispose();
  }
}

function differentPixels(a: Uint8Array, b: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count++;
  }
  return count;
}

function picture(pixels: Uint8Array): string {
  const frame = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = frame.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const stride = width * 4;
  // WebGL reads the bottom row first; ImageData displays the top row first.
  for (let y = 0; y < height; y++) image.data.set(pixels.subarray(y * stride, (y + 1) * stride), (height - y - 1) * stride);
  ctx.putImageData(image, 0, 0);
  const proof = Object.assign(document.createElement('canvas'), { width: width + height, height });
  const out = proof.getContext('2d')!;
  out.imageSmoothingEnabled = false;
  out.drawImage(frame, 0, 0);
  out.drawImage(frame, 80, 48, 32, 32, width, 0, height, height);
  return proof.toDataURL();
}

export default async function readTypeSwitches(capture: boolean) {
  const toFsr1 = await switchType('linear', 'fsr1');
  const toLinear = await switchType('fsr1', 'linear');
  return {
    referenceDifference: differentPixels(toFsr1.initial.pixels, toLinear.initial.pixels),
    switchDifferences: {
      linearToFsr1: differentPixels(toFsr1.switched.pixels, toLinear.initial.pixels),
      fsr1ToLinear: differentPixels(toLinear.switched.pixels, toFsr1.initial.pixels),
    },
    sceneSizes: {
      linearToFsr1: [toFsr1.initial.sceneSize, toFsr1.switched.sceneSize],
      fsr1ToLinear: [toLinear.initial.sceneSize, toLinear.switched.sceneSize],
    },
    pictures: capture ? [picture(toFsr1.switched.pixels), picture(toLinear.switched.pixels)] : [],
  };
}
