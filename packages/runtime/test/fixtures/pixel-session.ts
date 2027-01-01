import * as THREE from 'three';

export const width = 256, height = 128;
export const viewport = (eye: string) => ({ x: eye === 'left' ? 0 : width / 2, y: 0, width: width / 2, height });

// Stand-in WebXR view and layer only; Three draws and clips into a real WebGL2 framebuffer.
export class PixelLayer {
  /** A subclass may draw into a larger layer; both eyes always share it side by side. */
  static size = { width, height };
  framebufferWidth: number;
  framebufferHeight: number;
  ignoreDepthValues = true;
  framebuffer: WebGLFramebuffer;
  constructor(_session: unknown, gl: WebGL2RenderingContext) {
    const { width, height } = (new.target as typeof PixelLayer).size;
    this.framebufferWidth = width;
    this.framebufferHeight = height;
    this.framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    for (const [format, attachment] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('XR test framebuffer incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  getViewport(view: { eye: string }) {
    return { x: view.eye === 'left' ? 0 : this.framebufferWidth / 2, y: 0, width: this.framebufferWidth / 2, height: this.framebufferHeight };
  }
}

type Pose = { transform: { position: { x: number; y: number; z: number }; orientation: { x: number; y: number; z: number; w: number } } };

export class PixelSession extends EventTarget {
  inputSources: object[] = [];
  /** This frame's poses of input sources' spaces and hand joints, in the reference space. */
  poses = new Map<unknown, Pose>();
  visibilityState = 'visible';
  renderState = { depthNear: .1, depthFar: 100, baseLayer: undefined as PixelLayer | undefined };
  space = new EventTarget();
  callbacks = new Map<number, (time: number, frame: unknown) => void>();
  next = 0;
  requestAnimationFrame(fn: (time: number, frame: unknown) => void) { this.callbacks.set(++this.next, fn); return this.next; }
  cancelAnimationFrame(id: number) { this.callbacks.delete(id); }
  requestReferenceSpace() { return Promise.resolve(this.space); }
  updateRenderState(state: object) { Object.assign(this.renderState, state); }
  async end() { this.dispatchEvent(new Event('end')); }
  frame() {
    const projectionMatrix = new THREE.PerspectiveCamera(88, 1, this.renderState.depthNear, this.renderState.depthFar).projectionMatrix.toArray();
    const transform = (x: number) => ({ matrix: new THREE.Matrix4().makeTranslation(x, 1.65, 0).toArray(), position: { x, y:1.65, z:0 }, orientation: { x:0, y:0, z:0, w:1 } });
    const getViewerPose = () => ({ transform: transform(0), views: [
      { eye:'left', transform:transform(-.032), projectionMatrix }, { eye:'right', transform:transform(.032), projectionMatrix },
    ] });
    const callbacks = [...this.callbacks.values()];
    this.callbacks.clear();
    const getPose = (space: unknown) => this.poses.get(space) ?? null;
    for (const draw of callbacks) draw(performance.now(), { session:this, getViewerPose, getPose, getJointPose: getPose });
  }
}
