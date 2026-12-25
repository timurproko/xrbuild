import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HandInput } from '/sdk/hands.js';
import { HandFrameIngress } from '/sdk/hand-source.js';
import { RecordedHandSource } from '/sdk/recorded-hand-source.js';
import { HandCorrectionLoader } from '/sdk/hand-correction-loader.js';
import { HandVisual, compileHandVisuals } from '/sdk/hand-visual.js';
import { HandMeshClient, meshRuntime } from '/sdk/hand-mesh-client.js';
import { PanelFrame } from '/sdk/stereo.js';
import { toSceneHand } from '/sdk/scene-hands.js';
import { Interactor } from '/sdk/interaction/core/interactor.js';
import { createHandStream } from '../../services/hands-stream.js';
import { jointAxisSegments } from './hands-joint-axes.js';
import { createHandTestTargets } from './hands-targets.js';
import { createAxisGizmo } from './hands-axis-gizmo.js';

/** Core-owned scene. No provider, device, app host or optional diagnostic module is started here. */
export function createHandsView({ canvas, viewport, onMetrics = () => {}, onStatus = () => {}, onTestFeedback = () => {} }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .005, 10);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = false; // Orbit and pan follow the mouse directly, like the right-drag zoom. controls.minDistance = .3; controls.maxDistance = 2;
  // Like 3D tools: left drag orbits, middle drag pans, right drag zooms (right/up in, left/down out).
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
  let zoomDrag = null;
  const zoomOffset = new THREE.Vector3();
  canvas.addEventListener('pointerdown', event => { if (event.button !== 2) return; zoomDrag = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); });
  canvas.addEventListener('pointermove', event => {
    if (!zoomDrag) return;
    const delta = (event.clientX - zoomDrag.x) - (event.clientY - zoomDrag.y); zoomDrag = { x: event.clientX, y: event.clientY };
    zoomOffset.copy(camera.position).sub(controls.target);
    zoomOffset.setLength(THREE.MathUtils.clamp(zoomOffset.length() * Math.pow(.995, delta), controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(zoomOffset);
  });
  const endZoom = () => { zoomDrag = null; };
  canvas.addEventListener('pointerup', endZoom); canvas.addEventListener('pointercancel', endZoom);
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  scene.add(new THREE.HemisphereLight('#e8f4ff', '#162338', 2.8));
  const light = new THREE.DirectionalLight('#ffffff', 3); light.position.set(.2, .4, .6); scene.add(light);
  const panelCentre = new THREE.Vector3();
  /** Hands are drawn where they physically are relative to the screen: the Transform offset only changes what apps receive. */
  function placeHands() { const d = profile ? profile.offsetMm : { x: 0, y: 0, z: 0 }; panelCentre.set(-d.x / 1000, -d.y / 1000, -d.z / 1000); }
  // Endless grid in the panel plane (z = 0): 5 cm cells drawn in a shader, fading with distance.
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color('#ffffff') }, opacity: { value: .5 }, cell: { value: .05 }, fade: { value: 2 }, focus: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 vWorld; void main() { vec4 world = modelMatrix * vec4(position, 1.0); vWorld = world.xyz; gl_Position = projectionMatrix * viewMatrix * world; }',
    fragmentShader: `uniform vec3 color; uniform float opacity; uniform float cell; uniform float fade; uniform vec3 focus; varying vec3 vWorld;
      void main() {
        vec2 c = vWorld.xy / cell, w = fwidth(c), g = abs(fract(c - .5) - .5) / w;
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        float a = line * opacity * (1.0 - smoothstep(fade * .35, fade, length(vWorld.xy - focus.xy)));
        if (a < .004) discard;
        gl_FragColor = vec4(color, a);
      }`,
  }));
  grid.frustumCulled = false; grid.renderOrder = -1; scene.add(grid);
  // Axes appear as an orientation widget in the bottom-left corner (View › Axes), not at the origin.
  const axes = createAxisGizmo(); axes.visible = false;
  const panel = new PanelFrame(), input = new HandInput(), ingress = new HandFrameIngress(input, 'native'), visual = new HandVisual(), interaction = new Interactor({ now: () => ingress.inputClock() });
  scene.add(visual);
  // With a corrective layer on, the provider's own skeleton is drawn exactly as the preset styles it (no fading);
  // the corrected skeleton keeps every preset setting too and only takes the corrective colour.
  const rawVisual = new HandVisual({ pinchDiameterM: 0 }); rawVisual.name = 'raw-provider-hands'; rawVisual.visible = false;
  for (const child of rawVisual.children) child.renderOrder = 19;
  scene.add(rawVisual);
  // While two skeleton layers run, the first one's own skeleton, in that layer's colour; apps never receive it.
  const layerVisual = new HandVisual({ pinchDiameterM: 0 }); layerVisual.name = 'first-layer-hands'; layerVisual.visible = false;
  for (const child of layerVisual.children) child.renderOrder = 20;
  scene.add(layerVisual);
  // Joint axes: viewer-only lines, one colour per axis (x red, y green, z blue); apps never receive them.
  const axisLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
  axisLines.name = 'joint-axes'; axisLines.visible = false; axisLines.frustumCulled = false; axisLines.renderOrder = 21;
  scene.add(axisLines);
  const AXIS_COLORS = [[1, .25, .25], [.25, 1, .35], [.3, .5, 1]];
  // Two hands, 21 joints, three axes, two ends: the buffers are made once and refilled, never reallocated per frame.
  const AXIS_VERTICES = 2 * 21 * 3 * 2, axisPoint = new THREE.Vector3();
  const axisPositions = new THREE.BufferAttribute(new Float32Array(AXIS_VERTICES * 3), 3), axisColors = new THREE.BufferAttribute(new Float32Array(AXIS_VERTICES * 3), 3);
  axisPositions.setUsage(THREE.DynamicDrawUsage); axisColors.setUsage(THREE.DynamicDrawUsage);
  axisLines.geometry.setAttribute('position', axisPositions); axisLines.geometry.setAttribute('color', axisColors); axisLines.geometry.setDrawRange(0, 0);
  let showRaw = false, showAxes = false, showLayer = false, rawComparison = null;
  // Each skeleton layer's colour (a viewer preference): the last layer's paints the corrected skeleton, the first one's its own.
  let appearance = null, colors = { last: null, first: null }, tinted = false;
  const correcting = () => correctionLoader.layers.length > 0 && !recordedSession;
  function paintSkeletons() {
    if (!appearance) return;
    tinted = correcting();
    const tint = hex => { const color = new THREE.Color(hex).toArray(); return { ...appearance, jointColorLinear: color, boneColorLinear: color }; };
    visual.applyAppearance(tinted && colors.last ? tint(colors.last) : appearance);
    rawVisual.applyAppearance({ ...appearance, showPinchGrabIndicator: false });
    layerVisual.applyAppearance({ ...(colors.first ? tint(colors.first) : appearance), showPinchGrabIndicator: false });
  }
  const tests = createHandTestTargets(scene, interaction, onTestFeedback);
  let currentHands = [], sceneHands = [], profile = null, profileRequest = 0, recordedSession = false, pendingProfile = null;
  const legacy = new THREE.Group(); scene.add(legacy);
  let meshClient = null, meshDescriptor = null;
  const correctionLoader = new HandCorrectionLoader(location.origin);
  let correctionConfiguration = '', correctionRequest = 0;
  function closeMesh() { meshClient?.close(); meshClient = null; meshDescriptor = null; visual.disposeMeshes(); }
  function drawAxes(comparison) {
    if (!comparison) { axisLines.visible = false; return; }
    let vertices = 0;
    for (const hand of currentHands.filter(h => h.lastSeen === comparison.capturePageMs)) {
      const rotations = comparison.hands.find(p => p.id === hand.id)?.jointRotations;
      if (!rotations) continue;
      for (const { axis, from, to } of jointAxisSegments(hand.keypoints, rotations, .012)) {
        for (const end of [from, to]) {
          if (vertices >= AXIS_VERTICES) break;
          const world = panel.pointToWorld(end, axisPoint);
          axisPositions.setXYZ(vertices, world.x, world.y, world.z); axisColors.setXYZ(vertices, ...AXIS_COLORS[axis]); vertices++;
        }
      }
    }
    axisLines.geometry.setDrawRange(0, vertices);
    axisPositions.needsUpdate = axisColors.needsUpdate = true;
    axisLines.visible = vertices > 0;
  }
  function clearHands() { axisLines.visible = false; rawComparison = null; rawVisual.visible = false; rawVisual.update([], panel); layerVisual.visible = false; layerVisual.update([], panel); currentHands = []; sceneHands = []; interaction.update([], 1); visual.update([], panel); meshClient?.observed([]); meshClient?.invalidate(); visual.updateMeshes([], panel); tests.reset(); }
  ingress.onReset = clearHands;
  const stream = createHandStream({ ingress, clear: clearHands });
  const recordedSource = new RecordedHandSource(ingress, { resetInteraction: () => interaction.resetRecordedInput() });
  let inputReplay = false, reconstructing = false, replayPosition = 0, replayClock = () => replayPosition, liveCapture = null, recordedSample = '';
  function updateRecorded(position) {
    const key = `${position}/${ingress.generation}/${recordedSource.visibleCapture}`;
    if (key === recordedSample) return;
    replayPosition = position; currentHands = recordedSource.sample(position);
    panel.update({ mode: 'world', center: panelCentre, scale: 1 }, camera);
    sceneHands = currentHands.map(hand => toSceneHand(hand, panel)); tests.setActive(true);
    interaction.update(sceneHands, 1, { sequence: recordedSource.visibleCapture, visible: recordedSource.visibleCapture !== null });
    if (meshClient) visual.updateMeshes(meshClient.update(currentHands, recordedSource.inputTime, ingress.generation, visual.parent !== null && visual.visible, ingress.jointFrameSample), panel);
    recordedSample = `${position}/${ingress.generation}/${recordedSource.visibleCapture}`;
  }
  function clearLegacy() { for (const object of [...legacy.children]) { object.geometry.dispose(); object.material.dispose(); legacy.remove(object); } }
  async function setProfile(value, { isCurrent = () => true, mode = 'live', correction } = {}) {
    const allowed = () => mode === 'replay' ? !stream.active || recordedSession : !recordedSession;
    const guard = () => { if (!allowed()) throw new Error('Stop the current hand session before switching live/replay.'); };
    guard();
    const request = ++profileRequest;
    // Reuse the delivered SDK contract; never duplicate an adjustment schema/transform in the panel.
    const api = await import('/sdk/hand-profile.js');
    const next = api.handProfile(value);
    if (mode === 'replay') correction = null;
    if (correction !== undefined) { const token = ++correctionRequest; await correctionLoader.load(correction); if (token !== correctionRequest) return false; }
    if (closed || request !== profileRequest || !isCurrent()) return false;
    guard();
    if (!('profile' in ingress) || typeof visual.applyAppearance !== 'function') throw new Error('Rebuild the SDK to apply hand adjustments.');
    pendingProfile?.resolve(false);
    return new Promise(resolve => { pendingProfile = { resolve, apply() {
      if (closed || request !== profileRequest || !isCurrent() || !allowed()) { resolve(false); return; }
      if (profile && !api.sameHandGeometry(profile, next)) { ingress.reset(ingress.inputClock(), 'geometry'); interaction.resetRecordedInput(); clearHands(); }
      if (correction !== undefined && JSON.stringify(correction) !== correctionConfiguration) {
        ingress.configureCorrectionLayers(correctionLoader.layers);
        ingress.providerIdentity = correction?.provider ?? null; correctionConfiguration = JSON.stringify(correction);
      }
      ingress.profile = next; appearance = next.appearance; paintSkeletons(); profile = next; stream.setReady(true);
      // The grid and object stay centred; the hands are drawn without the Transform offset, i.e. where they
      // physically are relative to the screen (the offset only changes what apps receive).
      placeHands(); resolve(true);
    } }; });
  }
  function theme() {
    const css = getComputedStyle(document.documentElement);
    scene.background = new THREE.Color(css.getPropertyValue('--log-bg').trim());
    tests.theme(css.getPropertyValue('--accent').trim());
  }
  theme(); const observer = new MutationObserver(theme); observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });
  const system = matchMedia('(prefers-color-scheme: dark)'); system.addEventListener('change', theme);
  // Size the canvas to the viewer before the first frame, so a reload never shows the scene at the default
  // 300x150 canvas (a small, zoomed-out flash); frames wait until the viewer has a real size.
  let sized = false;
  // The host is the element the canvas fills: the page's viewer, or a separate view window on another display.
  let host = viewport, hostWindow = window;
  const fit = () => { const { width, height } = host.getBoundingClientRect(); sized = width > 0 && height > 0; if (!sized) return; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); };
  // Resizing clears the canvas; draw again in the same frame so dragging the panel splitter never flashes an empty view.
  const refit = () => { fit(); if (sized && frameId !== undefined && !closed) { renderer.render(scene, camera); axes.render(renderer, camera); } };
  let resize;
  const observe = () => { resize?.disconnect(); resize = new hostWindow.ResizeObserver(refit); resize.observe(host); };
  fit(); observe();
  // Reset restores the default hand workspace, independent of old resolution preferences.
  function resetView() {
    camera.position.set(0, .02, .72); controls.target.set(0, 0, .04); controls.update();
  }
  resetView();
  let frameId, frameWindow = window, closed = false, ticks = 0, start = performance.now(), handsCompiled = null;
  // Frames follow the window that shows the canvas, so a view window keeps drawing while this tab is in the background.
  // Its frame times use another clock origin: every frame time stays on this page's performance clock.
  const schedule = () => { frameWindow = hostWindow; frameId = frameWindow.requestAnimationFrame(time => render(frameWindow === window ? time : performance.now())); };
  // Paused: keep drawing the last hands (appearance changes still apply) instead of letting them age out.
  let frozen = false;
  function render(now) {
    if (closed) return;
    if (pendingProfile) { const pending = pendingProfile; pendingProfile = null; pending.apply(); }
    controls.update();
    grid.material.uniforms.focus.value.copy(controls.target); grid.material.uniforms.fade.value = Math.max(1, camera.position.distanceTo(controls.target) * 2.5);
    if (!frozen && !inputReplay) stream.tick();
    panel.update({ mode: 'world', center: panelCentre, scale: 1 }, camera);
    if (inputReplay && !reconstructing && !frozen) updateRecorded(replayClock());
    else if (!frozen) { currentHands = stream.active ? ingress.sample(now) : []; sceneHands = currentHands.map(hand => toSceneHand(hand, panel)); }
    tests.setActive(stream.active && !recordedSession);
    if (!frozen && !inputReplay) interaction.update(sceneHands, 1, { sequence: liveCapture, visible: liveCapture !== null });
    if (appearance && tinted !== correcting()) paintSkeletons();
    visual.update(currentHands, panel);
    const comparison = (showRaw || showAxes) && !recordedSession ? ingress.comparison(inputReplay ? recordedSource.inputTime : now) : null;
    rawComparison = showRaw ? comparison : null;
    rawVisual.visible = !!rawComparison;
    drawAxes(showAxes ? comparison : null);
    rawVisual.update(rawComparison ? currentHands.filter(h => h.lastSeen === rawComparison.capturePageMs).map(h => {
      const pair = rawComparison.hands.find(p => p.id === h.id);
      return pair ? { ...h, keypoints: pair.offKeypoints ?? pair.rawAdjustedKeypoints, pinching: false, grabbing: false } : h;
    }) : [], panel);
    // The first layer's own skeleton at the same display moment as the corrected one, read after its sample; live hands only.
    if (!showLayer || recordedSession || inputReplay) layerVisual.visible = false;
    else if (!frozen) { const hands = ingress.layerSample(now); layerVisual.visible = hands.length > 0; layerVisual.update(hands, panel); }
    if (meshClient && !frozen && !inputReplay) visual.updateMeshes(meshClient.update(currentHands, now, ingress.generation, visual.parent !== null && visual.visible, ingress.jointFrameSample), panel);
    if (!sized) fit();
    if (sized) { renderer.render(scene, camera); axes.render(renderer, camera); } ticks++;
    // Only a hand session draws hands, so a page that never starts one never pays for their shaders. Started after a
    // drawn frame, so the view's own shaders compile first.
    if (sized && stream.active) handsCompiled ??= compileHandVisuals(renderer, scene, camera);
    if (now - start >= 1000) { onMetrics({ renderFps: ticks * 1000 / (now - start), ...stream.metrics(), ...(recordedSession ? { trackingFps: null } : {}) }); ticks = 0; start = now; }
    schedule();
  }
  schedule();
  return {
    setProfile,
    get recordedSupport() { return !closed && window.top === window && typeof recordedSource.consume === 'function'; },
    setRecordedClock(clock) { replayClock = clock; },
    beginRecorded(position, timeline) { if (!stream.active || recordedSession) throw new Error('Running standalone Hands required'); if (!inputReplay) stream.clearHands(); inputReplay = true; reconstructing = true; recordedSample = ''; replayPosition = position; liveCapture = null; recordedSource.reset(position, timeline); },
    consumeRecorded(event, track, silent) { if (!inputReplay) throw new Error('Hands replay retired'); recordedSource.consume(event, track, silent); if (!silent) { if (event.data.type === 'hands') meshClient?.observed(event.data.frame.hands.map(h => h.id)); updateRecorded(event.offsetMs); } },
    completeRecorded() { recordedSource.reconstructionComplete(); reconstructing = false; updateRecorded(replayPosition); recordedSource.setPaused(frozen); },
    recordedPosition(position) { if (inputReplay) { replayPosition = position; if (!reconstructing) updateRecorded(position); } },
    recordedPause(value) { if (inputReplay && !reconstructing && !frozen) updateRecorded(replayPosition); frozen = !!value; if (!reconstructing) recordedSource.setPaused(frozen); },
    releaseRecorded() { if (!inputReplay) return; inputReplay = false; liveCapture = null; recordedSource.release(); },
    beginSession(options) { if (stream.active && recordedSession !== (options.mode === 'replay')) return false; const accepted = stream.beginSession(options); if (accepted) { clearLegacy(); recordedSession = options.mode === 'replay'; onStatus({ phase: recordedSession ? 'replay' : 'running', hands: 0 }); } return accepted; },
    setMeshRuntime(value) {
      if (closed || !stream.active || recordedSession) return false;
      const descriptor = meshRuntime(JSON.stringify(value));
      if (descriptor?.token === meshDescriptor?.token && descriptor?.url === meshDescriptor?.url) return true;
      closeMesh();
      // Standard app and Hands construction deliberately share the runtime's retention and safety policy.
      if (descriptor) { meshDescriptor = descriptor; meshClient = new HandMeshClient(descriptor); }
      return !!descriptor;
    },
    /** Settles with true once the hand shaders and reflection map are compiled, with false where the renderer is software and nothing is compiled ahead; null until the view has drawn a frame in a hand session. */
    get handsCompiled() { return handsCompiled; },
    get rawComparison() { return rawComparison; },
    get rawComparisonVisible() { return rawVisual.visible; },
    /** The colours of the last and the first skeleton layer (viewer preferences, hex); everything else follows the preset. */
    setLayerColors({ last = null, first = null } = {}) { colors = { last, first }; paintSkeletons(); },
    get correctionState() { const state = ingress.correctionState; return correctionLoader.problem ? { state: 'failed', reason: correctionLoader.problem } : { ...state, state: state.state === 'off' && correctionLoader.layers.length ? 'ready' : state.state }; },
    /** What the Smoothing layer reports about itself while it runs (noise, jitter, lag), or null when it is not running. */
    get correctionReadouts() { return ingress.correctionStage?.readouts?.() ?? null; },
    get meshState() { return meshClient?.state ?? null; },
    get meshStatus() { return meshClient?.status ?? 'None'; },
    get meshConnectError() { return meshClient?.connectError ?? null; },
    pushFrame(value) { if (inputReplay) return false; const accepted = stream.pushFrame(value); if (accepted) liveCapture = value.sequence; if (accepted) meshClient?.observed(value.frame.hands.map(h => h.id)); if (accepted) onStatus({ phase: recordedSession ? 'replay' : 'running', hands: value.frame.hands.length }); return accepted; },
    clearHands() { stream.clearHands(); },
    /** Holds the drawn hands while the session is paused. */
    setFrozen(value) { frozen = !!value && stream.active; },
    clearSession() { if (inputReplay) { inputReplay = false; recordedSource.release(); } liveCapture = null; correctionRequest++; correctionLoader.close(); correctionConfiguration = ''; ingress.configureCorrection(null); frozen = false; pendingProfile?.resolve(false); pendingProfile = null; profileRequest++; closeMesh(); stream.clearSession(); recordedSession = false; onStatus({ phase: 'idle', hands: null }); },
    get replaying() { return recordedSession || inputReplay; },
    get active() { return stream.active; },
    get profile() { return profile ? structuredClone(profile) : null; },
    get currentHands() { return currentHands; },
    get sceneHands() { return sceneHands; },
    get interaction() { return interaction; },
    get testTargets() { return tests.targets; },
    get testState() { return tests.state; },
    showLegacyFrame(frame) {
      if (stream.active) throw new Error('Stop live hands before replay.');
      clearLegacy();
      const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      for (const hand of frame.hands) {
        const points = hand.joints.filter(Boolean).map(p => new THREE.Vector3(p.x, -p.y, -p.z));
        if (points.length) legacy.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), new THREE.PointsMaterial({ color, size: .006 })));
      }
      onStatus({ phase: 'replay', hands: frame.hands.length, space: frame.space });
    },
    clearLegacy() { clearLegacy(); if (!stream.active) onStatus({ phase: 'idle', hands: null }); },
    resetView,
    setViewOptions(options) { grid.visible = options.includes('grid'); axes.visible = options.includes('axes'); tests.setVisible(options.includes('object')); },
    setObject(kind) { return tests.setShape(kind); },
    setObjectPosition(x, y, z) { tests.setPosition(x, y, z); },
    /** Grid line color (hex) and opacity (0-1). */
    setDisplay(options) { visual.setDisplay(options); if (options.raw !== undefined) showRaw = !!options.raw; if (options.axes !== undefined) showAxes = !!options.axes; if (options.layer !== undefined) showLayer = !!options.layer; if (!showAxes) axisLines.visible = false; if (!showRaw) { rawVisual.visible = false; rawComparison = null; } if (!showLayer) layerVisual.visible = false; },
    setMeshStyle(style) { visual.setMeshStyle(style); },
    setGrid({ color, opacity }) { if (color) grid.material.uniforms.color.value.set(color); if (Number.isFinite(opacity)) grid.material.uniforms.opacity.value = opacity; },
    /** Moves the drawing into `element` of `win` (a view window), or back to the page's viewer with no arguments. */
    setHost(element = viewport, win = window) {
      if (closed) return;
      host = element; hostWindow = win; renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, 2)); observe(); fit();
      if (frameWindow !== win) { try { frameWindow.cancelAnimationFrame(frameId); } catch { /* a closed view window has no frames left */ } schedule(); }
    },
    dispose() {
      if (closed) return; closed = true; correctionRequest++; correctionLoader.close(); pendingProfile?.resolve(false); pendingProfile = null; profileRequest++; closeMesh(); stream.dispose(); tests.dispose(); clearLegacy(); try { frameWindow.cancelAnimationFrame(frameId); } catch { /* closed view window */ } resize.disconnect(); observer.disconnect(); system.removeEventListener('change', theme); controls.dispose();
      scene.traverse(object => { object.geometry?.dispose(); for (const material of object.material ? Array.isArray(object.material) ? object.material : [object.material] : []) material.dispose(); });
      axes.dispose(); renderer.renderLists.dispose(); renderer.dispose();
    },
  };
}
