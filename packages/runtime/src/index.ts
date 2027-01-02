// @app/runtime: three.js on 3D displays with hand input (App runtime host).
//
//   const runtime = createRuntime(renderer);           // after creating your WebGLRenderer
//   scene.add(runtime.handsObject);                // optional hand skeleton
//   function animate() { runtime.render(scene, camera); requestAnimationFrame(animate); }
//
// Inside app-host the page is shown in 3D and hands arrive from the cameras; in a
// normal browser the same code renders one view from the nominal viewer position. In a
// headset's browser engine with WebXR, Enter (or runtime.enterXR()) starts an immersive session:
// both eyes come from the headset and hands from its hand tracking (drive frames with
// runtime.setAnimationLoop, which works in all three).
import * as THREE from 'three';
export { excludeFromAmbientOcclusion } from './ao-participation.ts';
import { HostChannel } from './channel.ts';
import { eyeWidthShare, resolveRendering, selectRendering, UPSCALE_LABELS, UPSCALER_TYPES, upscaledSceneSize, type XrReadback, type EyeWidthReport, type RenderingChoice, type RenderingSettings, type UpscaleApplied, type UpscaleMode, type UpscaleReport, type UpscalerType } from './rendering-settings.ts';
import { PostProcess } from './post-process.ts';
import { createEyePasses, createEyeScenePass, needsPasses, supportsScenePass } from './render-passes.ts';
import { appRenderingReporter, watchAppRendering } from './app-rendering-client.ts';
import { connectAppSettings, type AppSettings } from './app-settings-client.ts';
export { connectAppSettings, type AppSettings } from './app-settings-client.ts';
export { appSettingDeclarationErrors, appSettingValueErrors, resolveAppSettings, appSettingsDocument, appSettingsLaunchParameters, type AppSetting, type AppSettingValue, type AppSettingValues } from './app-settings.ts';
export { AMBIENT_OCCLUSION_MODES, ANTIALIAS_LABELS, ANTIALIAS_MODES, EYE_WIDTH_DEFAULT, EYE_WIDTH_LABELS, EYE_WIDTH_MODES, eyeWidthShare, FOVEATION, isFoveation, isEyeWidthMode, isEyeWidthReport, QUALITY_PRESETS, RENDER_PROFILES, RENDER_SCALE, UPSCALER_LABELS, UPSCALER_TYPES, UPSCALE_APPLIED, UPSCALE_LABELS, UPSCALE_MODES, isAmbientOcclusionMode, isAntialiasMode, isFoveationReport, isXrReadback, isQualityPreset, isRenderScale, isUpscaleMode, isUpscalerType, upscaledSceneSize, patchRendering, renderingChoiceErrors, renderingDocument, renderingFromLaunch, renderingLaunchParameters, resolveRendering, selectRendering, type AmbientOcclusionMode, type AntialiasMode, type EyeWidthMode, type EyeWidthReport, type FoveationReport, type XrReadback, type QualityPreset, type RenderingChoice, type RenderingPatch, type RenderingProfile, type RenderingSettings, type UpscaleApplied, type UpscaleMode, type UpscaleReport, type UpscalerType } from './rendering-settings.ts';
export { PostProcess, type PostProcessEffect, type PostProcessEye, type PostProcessHandle } from './post-process.ts';
export { CLOSE_BUTTON_PARAMETER, closeButtonAvailable, closeButtonLaunchParameters, closeButtonWanted, shellDocument, type ShellChoice } from './close-button.ts';
export { registerInputCancellation } from './debug-close-button.ts';
import { MouseButtonTracker, suppressContextMenu, type MouseButtonListener, type MouseButtonName } from './mouse-buttons.ts';
export { mouseButtonsOf, type MouseButtonEvent, type MouseButtonListener, type MouseButtonName } from './mouse-buttons.ts';
import { installFramePause } from './frame-pause.ts';
import { relayPreviewNotice } from './preview-notice.ts';
import { FrameTopic } from './debug-frame.ts';
import { AppDebug } from './debug.ts';
export { AppDebug, type AppDebugDeclaration } from './debug.ts';
export { assetUrl, APP_ASSETS_FOLDER } from './assets.ts';
import { RendererTopic } from './debug-renderer.ts';
import { DebugOverlay, type DebugOverlayConfig } from './debug-overlay.ts';
import { watchLiveOverlay, liveOverlayPresets } from './debug-overlay-live.ts';
import { nativeCursorStyle, resolveCursorScale, resolveCursorStyle, resolveEffectiveStyle, type CursorStyle, type EffectiveCursorStyle, type NativeCursorStyle } from './cursor-style.ts';
import { installAppShell } from './app-shell.ts';
export { CURSOR_SCALE, CURSOR_STYLES, DEFAULT_CURSOR_STYLE, isCursorScale, isStoredCursorScale, nativeCursorStyle, resolveCursorScale, resolveCursorStyle, resolveEffectiveStyle, isCursorStyle, type CursorStyle, type EffectiveCursorStyle, type NativeCursorStyle } from './cursor-style.ts';
import { HandVisual, HandVisualPrecompile } from './hand-visual.ts';
import { HandInput, DEFAULT_HAND_INPUT, isValidHand, type Hand, type HandEvent } from './hands.ts';
import { HandMeshClient, meshRuntime, pageMeshRuntime } from './hand-mesh-client.ts';
import { Interactor } from './interaction/core/interactor.ts';
import { MouseCursor } from './interaction/core/cursor.ts';
import { watchAppCursor } from './app-cursor-client.ts';
import { watchHeadsetPointer, type HeadsetPointerChoice } from './headset-pointer-client.ts';
import { DisplayLead, DEFAULT_DISPLAY_LEAD_MS, handSampleTarget } from './display-lead.ts';
import { HandToDisplay, HandDrops } from './hand-display-timing.ts';
import { EyePredictor } from './eye-prediction.ts';
import { DEFAULT_DISPLAY, getHostInfo, type DisplayInfo, type HostInfo } from './host.ts';
import { XrLayerBinding, multisamples } from './xr-layer.ts';
import { connectNativeRecordedInput } from './recorded-input-native.ts';
import { createNativeHandsAdapter } from './recorded-hands-native.ts';
import { createNativeMouseAdapter } from './recorded-mouse-native.ts';
import { iconReady, iconRender, iconServing, serveIconCapture, type IconRequest } from './icon.ts';
import { iconControls, IconStage, type IconFactory } from './icon-object.ts';
import { appResumeProjectionFromLocation, type CameraProjection } from './launch-context.ts';
import { cameraProjectionFromBuild, cameraProjectionFromLaunch, subscribePreviewProjection } from './preview-projection.ts';
import { createManagedCamera, ManagedCamera, type ManagedCameraOptions } from './managed-camera.ts';
export { createManagedCamera, ManagedCamera, type ManagedCameraOptions } from './managed-camera.ts';
import { loadReturnOverlay } from './return-overlay.ts';
import { mountDebugCloseButton } from './debug-close-button.ts';
import { closeCursorOverlay } from './debug-close-cursor.ts';
import { markAppOverlay, suspendAppUi, suspendDomUi, suspendOverlays, type AppUiLayer } from './app-ui-scope.ts';
import type { ReturnControl } from './return-control.ts';
import { PointerEmulation, pointerProvenance } from './pointer.ts';
import { type HandCapabilities, type PagePerformance, type PlatformInfo, type StatusMessage, type Vec3 } from './protocol.ts';
import { toSceneHand, type SceneHand } from './scene-hands.ts';
import { nominalEyes, panelCropPlanes, pointerEyePosition, StereoRenderer, type AppCamera, type EyePair } from './stereo.ts';
import { handProfile, type HandProfile } from './hand-profile.ts';
import { HandProfileReceiver, type HandProfileAck, type HandProfileEnvelope, type HandDrawing } from './hand-profile-control.ts';
import { HandCorrectionLoader } from './hand-correction-loader.ts';
import { previewHandScope, subscribeHandProfile } from './hand-profile-preview.ts';
import { controllerRayOn, HandFrameIngress, handsAim, handSourcePolicy, headsetInputs, type HeadsetInputs } from './hand-source.ts';
import { handDotOn } from './pointer-look.ts';
import { handTimeline } from './hand-timeline.ts';
import { disposeObject } from './dispose-object.ts';
import { ComponentPointer } from './component-pointer.ts';
export type { ComponentPointerEvent, ComponentPointerHandlers, ComponentPointerType, ComponentPointerOptions } from './component-pointer.ts';
import { immersivePreview } from './immersive-preview.ts';
import { XrOpaqueBackground } from './xr-opaque-background.ts';
import { XrEnvironment, mrClear } from './xr-environment.ts';
import { XrLiveOutput } from './xr-live-output.ts';
import { XrFrameTimes } from './xr-frame-times.ts';
import { WebXrHandStream } from './webxr-hand-stream.ts';
import { EyeStill } from './xr-eye-still.ts';
import { classifySource, sessionSources, detectMode, detectXrMode, eyesInPanel, headOf, HeldControllers, rigMatrix, virtualDisplay, VirtualPanel, wantsAutoEnter, xrSessionFeatures, XrControllers, XrHands, type XrControllerState, type XrFrameLike, type XrHandRayState, type XrMode, type XrOptions, type XrSessionLike, type XrSide, type XrSystemLike } from './webxr.ts';
import { ControllerActions, type ControllerActionListener, type ControllerFrame } from './controller-actions.ts';
import type { ControllerMapping } from './controller-mapping.ts';
import { bakedControllerSchema, type BakedControllerSchema } from './controller-schemas.ts';
import { ControllerRays, type ControllerRayInput } from './xr-controller-rays.ts';
import { ControllerModels } from './xr-controller-models.ts';
import { HandRays } from './xr-hand-rays.ts';

export * from './protocol.ts';
export { HostChannel } from './channel.ts';
export { HandInput, KP, isValidHand, fingerCurl, DEFAULT_HAND_INPUT, type Hand, type HandObservations, type HandEvent, type HandInputOptions } from './hands.ts';
export type { MeshState, MeshCapability } from './hand-mesh-protocol.ts';
export { MESH_RETENTION_POLICY } from './hand-mesh-retention.ts';
export { meshDiagnostics, type MeshDiagnosticRow } from './hand-mesh-diagnostics.ts';
export { toSceneHand, type SceneHand } from './scene-hands.ts';
export { HandVisual, DEFAULT_HAND_STYLE, type HandVisualStyle } from './hand-visual.ts';
export { play as playUiSound, setMuted as setUiSoundMuted, setVolume as setUiSoundVolume, Glide as UiSoundGlide, pitchOf as uiSoundPitch } from './ui-sound.ts';
export { Trackball, type TrackballAxis, type TrackballOptions } from './interaction/trackball.ts';
export { DotShell, icosphereVertices } from './interaction/dot-shell.ts';
export { GrabRotate, palmQuaternion, pinchCentre, nearestTarget, type SelectTarget } from './interaction/grab.ts';
export { smoothDamp } from './interaction/smooth-damp.ts';
export * from './interaction/core/index.ts';
export { DEFAULT_DISPLAY, getAppVersion, getHostInfo, type DisplayInfo, type HostInfo } from './host.ts';
export { iconRender, iconReady, iconServing, serveIconCapture, type IconRequest, type IconStudioMessage } from './icon.ts';
export { fitIcon, iconControls, IconStage, loadAppIcon, updateIcon, type IconFactory } from './icon-object.ts';
export { connectComponentSettings, managedSettingsEndpoint } from './component-settings-client.ts';
export { appCursorEndpoint, watchAppCursor, type AppCursorChoice } from './app-cursor-client.ts';
export { headsetPointerEndpoint, watchHeadsetPointer, type HeadsetPointerChoice } from './headset-pointer-client.ts';
export { isEnvironmentColor, resolveEnvironment, type EnvironmentChoice } from './xr-environment.ts';
export { DEFAULT_POINTER_LOOK, POINTER_DOT_STYLES, isPointerColor, isPointerDotStyle, resolvePointerLook, type PointerDotStyle, type PointerLook } from './pointer-look.ts';
export { appRenderingEndpoint, watchAppRendering, type AppRenderingChoice } from './app-rendering-client.ts';
export { ai, createAi, AiError, AI_UNAVAILABLE_OUTSIDE_RUN, type AiAvailability, type AiChatOptions, type AiChatResult, type AiContentPart, type AiImageOptions, type AiImageResult, type AiMessage, type AiUsage } from './ai-client.ts';
export { aiDocument, appAiConfig, createRelayChannel, webCryptoPass, deviceIdOf, signingString, toBase64Url, type AppAiConfig, type PassStore, type PublicPassKey, type RelayPlatform, type RelayRegistration } from './relay-client.ts';
export { componentSceneProps, componentSeveralValues, componentToggleOn, type ComponentChoice, type ComponentColor, type ComponentToggle, type ComponentSeveral, type ComponentDevice, type ComponentHeading, type ComponentLock, type ComponentParameter, type ComponentWhen, type ComponentLibrary, type ComponentConsumer, type ComponentMetadata, type ComponentValues } from './component-settings.ts';
export { appLaunchContext, appLaunchContextFromLocation, appLaunchUrl, appResumeProjectionFromLocation, appResumeUrl, type AppLaunchContext, type CameraProjection, type LaunchLocationLike } from './launch-context.ts';
export { cameraProjectionFromBuild, cameraProjectionFromLaunch, panelPreviewRoute, PREVIEW_PROJECTION_CHANNEL } from './preview-projection.ts';
export { loadReturnOverlay, returnTargetFromLaunch } from './return-overlay.ts';
export { OneEuro, DEFAULT_ONE_EURO } from './one-euro.ts';
export { PointerEmulation, projectToPanel, choosePointerHand } from './pointer.ts';
export { offAxisProjection, panelCropPlanes, PanelFrame, StereoRenderer, NOMINAL_EYE, type AppCamera, type PanelMapping } from './stereo.ts';
export { detectXrMode, VirtualPanel, wantsAutoEnter, XrControllers, XrHands, XR_JOINTS, XR_PANEL_DEFAULTS, XR_PANEL_DISTANCE_LIMITS, type XrControllerState, type XrHandRayState, type XrMode, type XrOptions, type XrPanelOptions } from './webxr.ts';
export { APP_ACTION_ID, boundAction, CONTROLLER_INPUTS, controllerInputInfo, controllerInputsFor, CORE_CONTROLLER_ACTIONS, DEFAULT_CONTROLLER_MAPPING, isCoreControllerAction, parseControllerMapping, type ControllerActionId, type ControllerAxisInput, type ControllerBindings, type ControllerButtonInput, type ControllerHand, type ControllerInput, type ControllerInputInfo, type ControllerInputKind, type ControllerMapping, type CoreControllerAction, type CoreControllerActionInfo } from './controller-mapping.ts';
export { APP_ACTIONS_MAX, appActionsErrors, BUILT_IN_SCHEMAS, bakedControllerSchema, builtInSchema, CONTROLLER_LABEL_MAX, CONTROLLER_SLOTS, controllerLabelError, controllerSlot, DEFAULT_SCHEMA_ID, isBuiltInSchemaId, isControllerSchemaId, mirrorBindings, schemaBindingsErrors, setSlotValue, slotAppActions, slotValue, STEP_CHOICE, toControllerMapping, USER_SCHEMA_ID, type AppControllerAction, type BakedControllerSchema, type ControllerSchema, type ControllerSlot, type SchemaBindings, type SlotChoice } from './controller-schemas.ts';
export { ControllerRays, CONTROLLER_RAY_LOOK, type ControllerRayInput } from './xr-controller-rays.ts';
export { ControllerModels, CONTROLLER_MODELS_FOLDER, resolveControllerProfile, type ControllerModelInput, type ControllerModelsManifest } from './xr-controller-models.ts';
export { HandRays, HAND_RAY, HAND_RAY_KINDS, type HandRayInput } from './xr-hand-rays.ts';
export { ControllerActions, MOVE_PANEL_SPEED, STEP_REPEAT, THUMBSTICK, type ControllerActionEvent, type ControllerActionListener, type ControllerFrame, type ControllerPanelControl } from './controller-actions.ts';
import { pageRenderingChoice, type RuntimeOptions } from './runtime-options.ts';
export { pageRendering, rendererOptions, type RenderingOption, type RuntimeOptions } from './runtime-options.ts';

/** The page's view: 3D (two eyes side by side, woven by the display) or 2D (one view, a plain picture). */
export interface RuntimeView {
  stereo: boolean;
  /** the host can switch at run time (its display has a switchable session); false in a browser, on a mono display and in a headset */
  switchable: boolean;
}

const navigatorXr = (): XrSystemLike | null => (globalThis as { navigator?: { xr?: XrSystemLike } }).navigator?.xr ?? null;

function resumedPageCover(): HTMLElement | null {
  const page = (globalThis as { location?: Location }).location;
  if (typeof document === 'undefined' || !page || !appResumeProjectionFromLocation(page.search, page)) return null;
  const cover = document.createElement('div');
  Object.assign(cover.style, {
    position: 'fixed', inset: '0', zIndex: '2147483647', pointerEvents: 'none',
    background: '#11161d', opacity: '1', transition: 'opacity 180ms ease-in',
  });
  document.documentElement.append(cover);
  return cover;
}

export class Runtime {
  readonly host: HostInfo | null;
  readonly display: DisplayInfo;
  readonly channel: HostChannel | null;
  /** Declare/publish data-only topics in app.* for the Debug module. Invalid input throws TypeError. */
  readonly debug: AppDebug;
  readonly hands: HandInput;
  readonly view: StereoRenderer;
  readonly pointer: PointerEmulation | null;
  /** New: optional SDK-picked mesh handlers. Physical interaction targets take precedence. */
  readonly componentPointer = new ComponentPointer();
  /** shared interaction core: register poke / pinch / grab / volume targets, updated before each render */
  readonly interaction: Interactor;
  /** add to your scene to see tracked hands */
  readonly handsObject = new HandVisual();
  private readonly handShaders: HandVisualPrecompile;
  /** Managed apps mount this automatically. Legacy createRuntime apps can add it to their scene. */
  readonly cursorObject: MouseCursor;
  private _cursorStyle: CursorStyle;
  private stopLiveCursor: (() => void) | null = null;
  private stopLivePointer: (() => void) | null = null;
  readonly mouseEnabled: boolean;
  private readonly restoreCursor: () => void;
  private readonly applyCursorStyle: () => void;
  private readonly disposeShell: () => void;
  /** hands of the current frame (panel frame, metres) */
  currentHands: Hand[] = [];
  /** the same hands in scene space: keypoints, fingertip, pinch point and palm frame (same order) */
  sceneHands: SceneHand[] = [];
  /** eyes of the current frame (panel frame, metres) */
  currentEyes: EyePair = nominalEyes();
  /** frames per second measured by the page */
  fps = 0;
  private _stereo: boolean;
  private _projection: CameraProjection = 'perspective';
  private projectionReceived = false;
  private readonly viewListeners = new Set<(view: RuntimeView) => void>();
  private readonly projectionListeners = new Set<(projection: CameraProjection) => void>();
  /** CPU time of the last runtime.render call (both eyes), ms */
  renderMs = 0;
  /** a 3D display's eye poses, filtered and predicted to the time the frame lights the panel */
  private readonly eyePrediction = new EyePredictor();
  // Performance goes to the host (and from there to the control panel); the app draws none.
  private readonly deliveryMs: number[] = [];
  private readonly handToDisplay = new HandToDisplay();
  private readonly handDrops = new HandDrops(DEFAULT_HAND_INPUT.graceMs);
  private readonly frameIntervals: number[] = [];
  /** Per-frame XR frame times for the headset VR and MR test; null in every other page. */
  private xrFrameTimes: XrFrameTimes | null = null;
  /** the `core.frame` debug topic; samples only while some client watches it (null without a host) */
  private readonly frameTopic: FrameTopic | null;
  private rendererTopic: RendererTopic | null = null;
  private lastFrameAt = 0;
  private returnControl: ReturnControl | null = null;
  private debugCloseButton: ReturnType<typeof mountDebugCloseButton> = null;
  private closeModalOpen = false;
  private closeInputBlocked = false;
  private closeModalHandRearm = false;
  private readonly appUiLayers = new Set<THREE.Object3D>();
  private readonly domUiLayers = new Map<HTMLElement, (() => void) | null>();
  private debugOverlay: DebugOverlay | null = null;
  /** The cursor drawn over the debug overlay, which is DOM above the canvas and its scene cursor. */
  private debugOverlayCursor: ReturnType<typeof closeCursorOverlay> | null = null;
  /** The real mouse is over the overlay's working toolbar, whose pointer events place debugOverlayCursor. */
  private debugOverlayToolbarMouse = false;
  /** The real mouse's last window position over the canvas; null once it leaves or a hand-derived pointer takes over. */
  private canvasMouse: { x: number; y: number } | null = null;
  private stopLiveDebugOverlay: (() => void) | null = null;
  private stopDebugShortcut: (() => void) | null = null;
  private unbindMouse: (() => void) | null = null;
  /**
   * The app's rendering settings for this run (Runtime > Rendering): anti-aliasing, the samples and filter it means,
   * and the render scale. Apps with their own post-processing follow these (create their targets with `samples`,
   * apply `filter`) and pass `rendering: { passes: false }`. A run from the panel follows Render changes live: listen
   * with `onRenderingChange`.
   */
  get rendering(): RenderingSettings { return this._rendering; }
  /**
   * Post-processing (grade, film grain, vignette, flares) the runtime runs after Upscale, at full output size, in its
   * last draw into each eye. A direct draw, with no passes, runs none: check `postProcess.appliedIn(eye)` and keep the
   * app's own for the eyes it is false for.
   */
  readonly postProcess = new PostProcess();
  private _rendering: RenderingSettings;
  private renderingChoice: RenderingChoice;
  private authoredRendering: RenderingChoice;
  private managedRendering: { overrides: RenderingChoice; reporter: ReturnType<typeof appRenderingReporter> } | null = null;
  private xrReadbackPending = false;
  private readonly eyeStill = new EyeStill(() => ({ renderer: this.renderer, mixed: this.xrMode === 'immersive-ar', opaque: this.xrOutput.switchable && this.xrOutput.appearance === 'vr', passthroughBackground: this.xrOptions.passthroughBackground !== false, clipping: panelCropPlanes(this.view.panel, this.display), renderScale: this._rendering.renderScale, backdrop: this.environmentBackdrop() }));
  private drawnXrRendering: XrReadback | null = null;
  private readonly xrLayer: XrLayerBinding;
  private readonly legacyResolutionScale: number | undefined;
  private upscaleState: UpscaleReport = { applied: 'unused', types: [] };
  private loggedScene: string | null = null;
  private loggedUpscaled = false;
  private loggedEyeWidth = 'full';
  /** One eye's width on the page and the width the window shows, as the host last said; null where the host does not say (a browser, an older host). */
  private shownEye: EyeWidthReport | null = null;
  private readonly renderingListeners = new Set<(settings: RenderingSettings) => void>();
  private drawPasses = false;
  private passesGeneration = 0;
  private scenePassGeneration = 0;
  /** The runtime draws the scene at the Upscale size: not an icon, not an app with its own post-processing or its own Upscale. */
  private upscaleHere = false;
  private stopLiveRendering: (() => void) | null = null;
  /** Effective app-owned parameters, with per-setting live change subscriptions. */
  get appSettings(): AppSettings { return this.settings; }
  private readonly settings: ReturnType<typeof connectAppSettings>;
  private readonly mouseButtonListeners = new Set<MouseButtonListener>();
  private readonly mouseButtons = new MouseButtonTracker();
  private lastMouseRay: THREE.Ray | null = null;
  private readonly restoreContextMenu: () => void;
  private resumeCover: HTMLElement | null;
  private disposed = false;
  private offIconControls: (() => void) | undefined;
  private offIconServing: (() => void) | undefined;

  private readonly renderer: THREE.WebGLRenderer;
  /** from a frame's hand sample to the panel lighting up: measured with a host that reports its display timing */
  private readonly displayLead: DisplayLead;
  private appCamera: AppCamera | null = null;
  private frames = 0;
  private fpsSince = 0;
  private lastHeartbeat = 0;
  /** the page renders its icon (`?app-icon`), else null */
  readonly icon: IconRequest | null = iconRender();
  private readonly iconOptions: { autoReady: boolean; readyMs: number };
  private iconStartedAt = 0;
  private iconSignalled = false;
  /** the 3D icon's stage (icon view with `icon.create`); null until created */
  private iconStage: IconStage | null = null;
  private iconStagePending = false;
  /** the immersive session this browser offers (known shortly after start), null without one or under a host */
  xrMode: XrMode | null = null;
  private readonly xrOptions: XrOptions;
  private readonly xrPanel: VirtualPanel;
  private readonly xrHands = new XrHands();
  private readonly xrHandStream = new WebXrHandStream(globalThis.location?.href ?? ''); // reports hand joints to the panel for a Recorder take; inert without a managed panel
  private readonly xrControllers = new XrControllers();
  private xrControllerStates: XrControllerState[] = [];
  private readonly heldControllers = new HeldControllers();
  /** Sides whose controller is held this frame (Hands and Controllers both on): their hand is neither read nor drawn. */
  private heldSides: ReadonlySet<XrSide> = new Set();
  /** the input summary last sent to the panel's run report, so only a change is sent */
  private reportedInputs = '';
  private readonly diagnosticInputs = typeof document !== 'undefined' && !!document.querySelector?.('meta[name=app-input-diagnostics]');
  private readonly diagnosticLivePointer = typeof document !== 'undefined' && !!document.querySelector?.('meta[name=app-input-diagnostics][content=live]');
  private diagnosticAt = -Infinity;
  /** Tracked controllers' inputs -> actions through the controller mapping (headset sessions). */
  private readonly controllerActions: ControllerActions;
  private controllerFrameList: ControllerFrame[] = [];
  /** Tracked hands' target rays (only with the headset's hand ray on). */
  private xrHandRayStates: XrHandRayState[] = [];
  /** Far pointing with tracked hands: their target rays as ray pointers, giving way to touch. */
  readonly handRays: HandRays;
  /**
   * Each tracked controller's beam and hit cursor in a headset session. Drawn in its own pass after the scene, without
   * the panel's crop (a ray starts at the hand, outside the panel); hide it with isible = false.
   */
  readonly controllersObject = new ControllerRays();
  /** realistic controller models; only in a headset build that asks for them (`controllerModels: 'realistic'`) */
  readonly controllerModelsObject: ControllerModels | null;
  private readonly controllerOverlay = new THREE.Scene();
  private readonly xrInputOverlay = new THREE.Scene();
  private readonly handIngress: HandFrameIngress;
  private timeline: ReturnType<typeof handTimeline> = null;
  /**
   * What the headset session takes as input: WebXR hands (asked for as the optional `hand-tracking` feature) and
   * controllers. A headset build declares both, on unless the app turned one off; other pages follow the hand policy.
   */
  xrInputs: HeadsetInputs;
  private correctionLoader: HandCorrectionLoader | null = null;
  private correctionConfiguration = '';
  private correctionReported = '';
  private handProfileReceiver: HandProfileReceiver | null = null;
  private meshClient: HandMeshClient | null = null;
  get handCorrectionState() { return this.handIngress.correctionState; }
  get handMeshStatus(): string { return this.meshClient?.status ?? 'None'; }
  get handMeshState() { return this.meshClient?.state ?? null; }
  private handProfileTransport: ReturnType<typeof subscribeHandProfile> | null = null;
  private nativeRecordedInput: ReturnType<typeof connectNativeRecordedInput> = null;
  private nativeMouse: ReturnType<typeof createNativeMouseAdapter> | null = null;
  private nativeHands: ReturnType<typeof createNativeHandsAdapter> | null = null;
  private handCaptureFloor: number | null = null;
  private handPaused = false;
  private liveHandCapture: number | null = null;
  private readonly managedHandPolicy: boolean;
  private handProblemNotice: { remove(): void } | null = null;
  /** parent of the XR camera: reference space -> scene, so the virtual panel lands where the mapping puts the panel */
  private readonly xrRig = new THREE.Object3D();
  private readonly xrCamera = new THREE.PerspectiveCamera();
  private xrButton: HTMLButtonElement | null = null;
  private xrEntering = false;
  private xrPendingSession: XrSessionLike | null = null;
  private lastTrackedXrFrame: number | null = null;
  private xrBinding: Promise<void> | null = null;
  private xrEndRequests = new WeakMap<XrSessionLike, Promise<void>>();
  private xrFrames = 0;
  private immersiveRun: ReturnType<typeof immersivePreview> = null;
  private readonly xrOpaqueBackground = new XrOpaqueBackground();
  private readonly xrOutput = new XrLiveOutput();
  private readonly xrEnvironment = new XrEnvironment();
  /** the last XR frame could show the Environment: VR output, no app background of its own, no opt-out */
  private environmentOwned = false;
  /** the Color the last XR frame drew for the Environment, for the headset photo */
  private drawnEnvironment: string | undefined;
  /** the last XR frame was MR over the room, where the MR look is drawn */
  private mrOwned = false;
  private drawnPanorama: THREE.Texture | undefined;
  private _controllerSchema: BakedControllerSchema | null = null;

  constructor(renderer: THREE.WebGLRenderer, options: RuntimeOptions = {}) {
    this.renderer = renderer;
    this.xrLayer = new XrLayerBinding(renderer, () => this._rendering, () => typeof document !== 'undefined' && !!document.querySelector?.('meta[name=app-xr-no-depth]'));
    this.handShaders = new HandVisualPrecompile(renderer, this.handsObject);
    // A right click is app input: the browser's context menu never opens over the app (browser, desktop and 3D display).
    this.restoreContextMenu = suppressContextMenu(renderer.domElement.ownerDocument);
    this.host = getHostInfo();
    const launch = new URLSearchParams(globalThis.location?.search ?? '');
    this.managedHandPolicy = launch.has('app-hand') || (globalThis as { __APP_HAND_POLICY__?: unknown }).__APP_HAND_POLICY__ !== undefined;
    this.mouseEnabled = options.mouse !== false && this.host?.mouseEnabled !== false && launch.get('app-mouse') !== '0';
    // A run from the panel passes the app's style as `app-cursor`; a package records it in its host configuration.
    this._cursorStyle = resolveCursorStyle(launch.get('app-cursor') ?? this.host?.cursorStyle ?? options.cursor);
    this.cursorObject = new MouseCursor({ style: this._cursorStyle, scale: resolveCursorScale(launch.get('app-cursor-scale') ?? this.host?.cursorScale ?? options.cursorScale) });
    const canvasStyle = renderer.domElement.style, previousCursor = canvasStyle?.cursor ?? '';
    // `auto` is resolved now and after every view change; the host only ever hears the resolved style.
    let sent: NativeCursorStyle | null = null, applied: EffectiveCursorStyle | null = null, restored = false;
    this.applyCursorStyle = () => {
      if (restored) return;  // after disposal the element and the host keep the restored cursor
      const style = this.effectiveCursorStyle;
      if (style === applied) return;
      applied = style;
      this.cursorObject.setStyle(style);
      if (canvasStyle) canvasStyle.cursor = this.mouseEnabled && style === 'system' ? 'auto' : 'none';
      // The host hears whether to show the operating system's pointer; disabled Mouse: no system pointer either.
      const native: NativeCursorStyle = this.mouseEnabled ? nativeCursorStyle(style) : 'ring-dot';
      if (native !== sent) { sent = native; this.host?.setCursorStyle?.(native); }
    };
    this.restoreCursor = () => {
      restored = true;
      if (canvasStyle) canvasStyle.cursor = previousCursor;
      this.host?.setCursorStyle?.('system'); // Native Mouse selection still gates visibility.
    };
    // Mounting or unmounting the scene cursor changes what `auto` may show.
    this.cursorObject.addEventListener('added', () => this.applyCursorStyle());
    this.cursorObject.addEventListener('removed', () => this.applyCursorStyle());
    this.disposeShell = this.icon ? () => {} : installAppShell({ host: this.host,
      projection: () => this.projection,
      returnToLauncher: () => { if (!this.returnControl) return false; this.returnControl.leave(); return true; },
    });
    this.resumeCover = resumedPageCover();
    this._stereo = !!this.host?.stereo;
    this.applyCursorStyle();
    // A run from the panel follows the app's cursor choices while it runs; a package keeps the ones it started with.
    if (!this.icon) this.stopLiveCursor = watchAppCursor({ href: typeof location === 'undefined' ? '' : location.href,
      apply: ({ cursor, cursorScale }) => { if (!this.disposed) { this.setCursorStyle(cursor); this.setCursorScale(cursorScale); } } });
    // Controller models, Hand ray and the pointer's look follow the panel's Pointer settings while the app runs from it.
    if (!this.icon) this.stopLivePointer = watchHeadsetPointer({ href: typeof location === 'undefined' ? '' : location.href, page: () => this.immersiveRun?.pageId || undefined, apply: choice => this.applyHeadsetPointer(choice), environment: reply => this.xrEnvironment.reply(reply),
      status: () => ({ frameAgeMs: this.lastTrackedXrFrame === null ? null : performance.now() - this.lastTrackedXrFrame, hidden: ((this.renderer?.xr?.getSession?.() as unknown as XrSessionLike | null) ?? this.xrPendingSession)?.visibilityState === 'hidden' }) });
    // The Headset VR and MR test adds this marker to its disposable copy to measure a native VR session beside the switchable one.
    this.xrOptions = typeof document !== 'undefined' && document.querySelector?.('meta[name=app-xr-native-vr]') ? { ...options.xr, passthroughBackground: false } : options.xr ?? {};
    this.xrPanel = new VirtualPanel(this.xrOptions.panel);
    this.xrRig.matrixAutoUpdate = false;
    this.xrRig.add(this.xrCamera);
    this.controllerOverlay.add(this.controllersObject);
    this.display = this.host?.display ?? (this.xrOptions.panel ? virtualDisplay(DEFAULT_DISPLAY, this.xrOptions.panel) : DEFAULT_DISPLAY);
    this.displayLead = new DisplayLead(options.displayLatencyMs ?? DEFAULT_DISPLAY_LEAD_MS);
    this.channel = this.host ? new HostChannel(this.host) : null;
    this.channel?.onDisplay((m) => {
      const channel = this.channel!;
      this.displayLead.display({ copyToVblankMs: m.copyToVblankMs, samples: m.samples, hostFrames: m.hostFrames, copiesPageMs: m.copyTimesMs.map(t => channel.hostToPage(t)) });
    });
    // The control panel's Pause holds this page's frame loop until it resumes.
    if (this.channel && typeof globalThis.requestAnimationFrame === 'function') {
      const pause = installFramePause();
      this.channel.onPause(paused => { this.handPaused = paused; this.nativeHands?.setPaused(paused); pause.setPaused(paused); });
    }
    this.debug = new AppDebug(this.channel, () => this.host?.hostNow() ?? performance.now());
    const host = this.host;
    if (!this.icon) this.timeline = handTimeline(host);
    this.frameTopic = this.channel && host ? new FrameTopic(this.channel, { hostNow: () => host.hostNow(), latencyMs: () => this.handLatencyMs(), displayMs: () => this.handToDisplay.medianMs(performance.now(), this.displayLead.pageShareMs, this.displayLead.copyToVblankMs), handDrops: () => this.liveHandCapture === null ? null : this.handDrops.count(performance.now()) }) : null;
    this.hands = new HandInput(options.hands);
    this.handIngress = new HandFrameIngress(this.hands, handSourcePolicy(!!this.host, globalThis.location?.search ?? '', (globalThis as { __APP_HAND_POLICY__?: unknown }).__APP_HAND_POLICY__));
    const xrStamp = (globalThis as { __APP_XR_INPUTS__?: { testEnvironment?: string } }).__APP_XR_INPUTS__;
    this.xrInputs = headsetInputs(this.handIngress.policy, xrStamp);
    this.xrFrameTimes = xrStamp?.testEnvironment || typeof document !== 'undefined' && document.querySelector?.('meta[name=app-xr-frame-times]') ? new XrFrameTimes() : null;
    this.xrOutput.appearance = this.xrInputs.mode ?? 'mr';
    this.xrEnvironment.enter(this.xrInputs.environment);
    // Present whenever controllers are on, so Realistic can be chosen while the app runs; it asks for no file until then.
    this.controllerModelsObject = this.xrInputs.controllers || this.xrInputs.live ? new ControllerModels() : null;
    this.controllerModelsObject?.setEnabled(this.xrInputs.controllers && this.xrInputs.controllerModels === 'realistic');
    this.controllersObject.setLook(this.xrInputs.pointer);
    if (this.controllerModelsObject) this.controllerOverlay.add(this.controllerModelsObject);
    this.interaction = new Interactor({ ...options.interaction, now: () => this.nativeHands?.active ? this.handIngress.inputClock() : options.interaction?.now?.() ?? performance.now() });
    this.handRays = new HandRays(this.interaction, () => this.xrControllers.allocateId());
    this.controllerActions = new ControllerActions(this.interaction, { recenterPanel: () => this.recenter(), movePanel: (deltaM) => { this.xrPanel.moveBy(deltaM); } });
    this.applyBakedControllerMapping();
    this.handIngress.onReset = () => {
      this.pointer?.reset(); this.currentHands = []; this.sceneHands = []; this.liveHandCapture = null;
      this.interaction.update([], this.metre); this.meshClient?.invalidate();
      if (this.view) { this.handsObject.update([], this.view.panel); this.handsObject.updateMeshes([], this.view.panel); }
    };
    const mesh = !this.icon && this.handIngress.policy === 'native' ? pageMeshRuntime(this.host) ?? meshRuntime(this.host?.handMeshRuntimeJson) : null;
    if (mesh) this.meshClient = new HandMeshClient(mesh);
    this.channel?.onHands((m) => {
      if (this.disposed) return;
      const capture = this.channel!.hostToPage(m.captureTimeMs);
      if (this.nativeHands && !this.nativeHands.live(m.seq, capture, 0)) return;
      if (this.timeline && !this.timeline.active()) this.timeline = null;
      const trace = this.timeline;
      if (!this.handIngress.push('native', m, capture, this.handIngress.generation, { provider: 'native', epoch: this.host?.handProfileRunId ?? this.host?.channel.url ?? 'native', sequence: m.seq }, trace ? m.seq : undefined)) return;
      trace?.admit(m.seq, { captureTimeMs: m.captureTimeMs, hands: m.hands.filter(h => h.id >= 0 && isValidHand(h)) });
      this.liveHandCapture = m.seq;
      if (this.meshClient) {
        const ids = m.hands.filter(isValidHand).map(h => h.id);
        this.meshClient.observed(ids);
      }
      const deliveryMs = this.host!.hostNow() - m.captureTimeMs;
      this.handToDisplay.posed(deliveryMs, performance.now());
      this.handDrops.result(m.hands.filter(isValidHand).length, capture);
      this.deliveryMs.push(deliveryMs);
      if (this.deliveryMs.length > 60) this.deliveryMs.shift();
    });
    const eye = this.host?.eye ?? { width: innerWidth, height: innerHeight };
    this.legacyResolutionScale = options.resolutionScale;
    this.authoredRendering = selectRendering(options.rendering);
    if (options.rendering?.upscale === 'app') this.upscaleState = { applied: 'app', types: ['linear'] };
    const launchRendering = pageRenderingChoice();
    this.renderingChoice = selectRendering(launchRendering, this.authoredRendering);
    this._rendering = Object.freeze(this.resolveRenderingChoice(this.renderingChoice));
    this.view = new StereoRenderer(renderer, this.display, this._stereo, eye, { mapping: options.mapping, resolutionScale: this._rendering.renderScale });
    this.shownEye = this.host?.eye.shownWidth ? { page: this.host.eye.width, shown: this.host.eye.shownWidth } : null;
    this.view.setWidthShare(eyeWidthShare(this._rendering.eyeWidth, this.shownEye));
    this.drawPasses = options.rendering?.passes !== false && !this.icon;
    this.upscaleHere = this.drawPasses && options.rendering?.upscale !== 'app' && supportsScenePass(renderer);
    if (this.upscaleHere) this.upscaleState = { applied: 'runtime', types: [...UPSCALER_TYPES] };
    this.view.upscaledSize = this.upscaledSizeFor(this._rendering.upscale);
    markAppOverlay(this.handsObject); markAppOverlay(this.cursorObject); markAppOverlay(this.controllersObject);
    this.handsObject.overScene = options.handsOverScene !== false;
    this.postProcess.covers = () => !this.presenting && !!(this.view.scenePass && this.view.upscaledSize || this.view.passes);
    this.rebuildPasses();
    this.rebuildScenePass();
    // A run from the panel follows the app's Render settings while it runs; a package keeps the ones it started with.
    this.settings = connectAppSettings(options.appSettings, { live: !this.icon });
    if (!this.icon) {
      const href = typeof location === 'undefined' ? '' : location.href;
      this.stopLiveRendering = watchAppRendering({ href, initial: launchRendering, defaults: {}, apply: (overrides) => {
        if (this.disposed || !this.managedRendering) return;
        this.managedRendering.overrides = overrides;
        this.applyRenderingChoice(selectRendering(overrides, this.authoredRendering));
      } });
      if (this.stopLiveRendering) {
        const reporter = appRenderingReporter(href, this.legacyResolutionScale);
        this.managedRendering = { overrides: launchRendering, reporter };
        reporter.reportUpscale(this.upscaleState, this.authoredRendering);
        reporter.reportEyeWidth(this.shownEye, this.authoredRendering);
      }
    }
    this.noteSceneSize();
    if (this.channel && host) {
      const size = new THREE.Vector2();
      const topic = new RendererTopic(this.channel, {
        hostNow: () => host.hostNow(),
        info: () => renderer.info,
        // One eye of the drawing buffer: half of it side by side.
        eyeSize: () => { renderer.getDrawingBufferSize(size); return { width: this.view.stereo ? size.x / 2 : size.x, height: size.y }; },
        sceneSize: () => this.sceneSize,
      });
      this.rendererTopic = topic;
      this.view.onBeforePass = () => topic.beforePass();
      this.view.onPass = () => topic.pass();
    }
    // The host's view can change while the app runs (control panel "2D mode", or setStereo below):
    // the page is resized to match and the canvas follows here, so apps need no code for it.
    this.channel?.onView((v) => {
      this.view.setEyeSize(v.width, v.height);
      this.noteShownEye(v.shownWidth ? { page: v.width, shown: v.shownWidth } : null);
      this.applyView(v.stereo);
      this.noteSceneSize();
    });
    this.channel?.onProjection((value) => {
      const projection: CameraProjection = value.orthographic ? 'orthographic' : 'perspective';
      const changed = projection !== this._projection;
      this._projection = projection;
      if (!changed && this.projectionReceived) return;
      this.projectionReceived = true;
      for (const fn of this.projectionListeners) fn(projection);
    });
    if (!this.icon && this.host && this.channel) {
      let config: DebugOverlayConfig | null = null;
      try { config = this.host.debugJson ? JSON.parse(this.host.debugJson) as DebugOverlayConfig : null; }
      catch (error) { console.warn('[debug] Invalid launch configuration', error); }
      this.debugOverlay = new DebugOverlay(config, this.host.channel.url, this._stereo, undefined,
        { spansPanel: this.pointerSpansPanel, onPointer: event => this.debugOverlayPointer(event) });
      this.channel.onDebugOverlay(message => { void this.debugOverlay?.hostVisible(message.visible).catch(error => console.warn('[debug] Overlay unavailable', error)); });
      this.channel.onView(view => this.debugOverlay?.setStereo(view.stereo));
      if (typeof document !== 'undefined') {
        const shortcut=(event:KeyboardEvent)=>{void this.debugOverlay?.handleShortcut(event)?.catch(error=>console.warn('[debug] Overlay unavailable',error));};
        document.addEventListener('keydown',shortcut,true);this.stopDebugShortcut=()=>document.removeEventListener('keydown',shortcut,true);
      }
      this.debugOverlay.setLiveControls(liveOverlayPresets({ href: typeof location === 'undefined' ? '' : location.href, channelUrl: this.host.channel.url,
        apply: next => this.debugOverlay?.setConfig(next) }));
      this.stopLiveDebugOverlay = watchLiveOverlay({ href: typeof location === 'undefined' ? '' : location.href, channelUrl: this.host.channel.url,
        apply: next => this.debugOverlay?.setConfig(next), options: shared => this.debugOverlay?.setOptions(shared) });
    }
    this.iconOptions = { autoReady: options.icon?.autoReady ?? true, readyMs: options.icon?.readyMs ?? 1000 };
    this.pointer = options.pointer === false || this.icon ? null : new PointerEmulation({ element: renderer.domElement, captured: (handId) => !!this.interaction.captured(handId) });
    // Register only after the actual sinks and discontinuity hooks exist. Native modes remain authoritative.
    this.nativeRecordedInput = connectNativeRecordedInput(this.host, (mouse, hands) => [
      this.nativeMouse = createNativeMouseAdapter(mouse, {
        available: () => !this.mouseEnabled ? { available: false, reason: 'mouse-disabled' }
          : !this.unbindMouse ? { available: false, reason: 'mouse-unbound' } : { available: true, reason: '' },
      }),
      this.nativeHands = createNativeHandsAdapter(hands, this.handIngress, {
        paused: () => this.handPaused, resetInteraction: () => {
          this.handCaptureFloor = this.nativeHands?.source.visibleCapture ?? this.liveHandCapture;
          this.interaction.resetRecordedInput(hand => this.hands.activationNeutral(hand));
          this.pointer?.resetRecordedInput(hand => this.hands.activationNeutral(hand).pinch);
        },
        observed: ids => this.meshClient?.observed(ids),
      }),
    ]);
    this.configureHandProfile();
    if (this.icon) this.startIcon(this.icon.size);
    if (this.icon && options.icon?.create) this.createIconStage(options.icon.create);
    this.setSize();
    if (!this.host && !this.icon) void this.detectXr();
    // Opened from a launcher: add one bundled close control to this runtime rather than creating another host connection.
    const returnControl = this.icon ? null : loadReturnOverlay(this.interaction);
    if (returnControl) void returnControl.then((control) => {
      if (this.disposed) control?.dispose();
      else this.returnControl = control;
    });
    this.debugCloseButton = mountDebugCloseButton(this.host, {
      option: options.closeButton, icon: !!this.icon, appName: options.appName,
      cursor: () => ({ style: this.effectiveCursorStyle, scale: this.cursorScale }),
      onModalChange: open => {
        this.closeModalOpen = open;
        for (const [layer, restore] of this.domUiLayers) {
          if (open && !restore) this.domUiLayers.set(layer, suspendDomUi(layer));
          else if (!open && restore) { restore(); this.domUiLayers.set(layer, null); }
        }
      },
      onInputLock: (locked, event) => {
        this.closeInputBlocked = locked;
        this.interaction.setInputBlocked(locked);
        if (locked) {
          this.pointer?.reset();
          this.closeModalHandRearm = true;
          if (event && this.lastMouseRay) this.mouseButtonChanges(0, this.lastMouseRay, event, renderer.domElement.getBoundingClientRect());
          else this.mouseButtons.update(0);
        }
      },
      stereo: { canvas: renderer.domElement, eyeSize: () => this.view.stereo ? this.view.viewSize() : null, spansPanel: this.pointerSpansPanel,
        ray: event => {
          const rect = renderer.domElement.getBoundingClientRect();
          if (!rect.width || !rect.height) return null;
          return this.mouseRay((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, event);
        },
      },
    });
    this.publishVideoLayout();
  }

  private configureHandProfile(): void {
    const g = globalThis as { __APP_HAND_PROFILE__?: unknown; __APP_HAND_PROFILE_FROZEN__?: boolean };
    const scope = !this.host && !g.__APP_HAND_PROFILE_FROZEN__ ? previewHandScope(globalThis.location?.search ?? '') : null;
    const expectedNative = this.host && new URLSearchParams(globalThis.location?.search ?? '').has('app-hand-profile-run');
    if (expectedNative && !this.host?.handProfileRunId) {
      this.handIngress.ready = false; this.showHandProblem('Rebuild the host and relaunch to use Hands adjustments.', true); return;
    }
    const runId = this.host?.handProfileRunId ?? scope?.runId;
    const panel = new URLSearchParams(globalThis.location?.search ?? '').get('app-panel');
    let correctionOrigin = globalThis.location?.origin ?? '';
    try { if (panel) correctionOrigin = new URL(panel).origin; } catch { /* Invalid metadata cannot supply a loader origin. */ }
    this.correctionLoader = new HandCorrectionLoader(correctionOrigin);
    const apply = (p: HandProfile, geometryChanged: boolean, drawing?: HandDrawing, envelope?: HandProfileEnvelope) => {
      if (envelope?.correction !== undefined) {
        const signature = JSON.stringify(envelope.correction);
        if (signature !== this.correctionConfiguration) {
          this.handIngress.configureCorrectionLayers(this.correctionLoader?.layers ?? []);
          this.handIngress.providerIdentity = envelope.correction?.provider ?? null;
          this.correctionConfiguration = signature;
        }
      }
      // Ingress owns the single shared pointer/interaction/filter/mesh cleanup boundary.
      if (geometryChanged) this.handIngress.reset(performance.now(), 'geometry');
      this.handIngress.profile = p; this.handIngress.ready = true;
      this.handsObject.applyAppearance(p.appearance);
      this.handsObject.applyDrawing(drawing);
    };
    if (runId) {
      this.handIngress.ready = false;
      this.handProfileReceiver = new HandProfileReceiver(runId, apply, e => {
        const ack = this.correctionAck(e);
        this.channel?.ackHandProfile(ack); this.handProfileTransport?.ack(ack);
      }, e => {
        // Initial profile is safe to use while optional module preparation is pending.
        if (!this.handProfileReceiver?.applied) apply(e.profile, false);
        return this.correctionLoader!.load(e.correction ?? null);
      });
      this.channel?.onHandProfile(value => this.handProfileReceiver?.receive(value));
      if (scope) this.handProfileTransport = subscribeHandProfile(scope.endpoint, value => this.handProfileReceiver?.receive(value));
    } else {
      try { apply(handProfile(this.host?.handProfileJson ? JSON.parse(this.host.handProfileJson) : g.__APP_HAND_PROFILE__), false); }
      catch (error) { this.handIngress.ready = false; this.showHandProblem(`Hands profile: ${(error as Error).message}`, true); }
    }
  }

  private correctionAck(ack: HandProfileAck): HandProfileAck {
    const envelope = this.handProfileReceiver?.applied;
    if (!envelope?.correction) return ack;
    const state = this.handIngress.correctionState, problem = this.correctionLoader?.problem;
    return { ...ack, correction: { version: 1, key: envelope.correction.key, generation: envelope.sequence,
      state: problem ? 'failed' : state.state === 'off' ? 'ready' : state.state, reason: problem || state.reason, ...(state.status ? { status: state.status } : {}) } };
  }
  private reportCorrection(): void {
    const e = this.handProfileReceiver?.applied;
    if (!e?.correction) return;
    const ack = this.correctionAck({ runId: e.runId, sequence: e.sequence, revision: e.revision }), signature = JSON.stringify(ack);
    if (signature === this.correctionReported) return;
    this.correctionReported = signature; this.channel?.ackHandProfile(ack); this.handProfileTransport?.ack(ack);
  }

  /** true: the page shows two eyes side by side in 3D (or a headset session runs); false: one view in 2D. Can change at run time (onView). */
  get stereo(): boolean {
    return this._stereo || this.presenting;
  }

  /** true while a WebXR headset session runs. */
  get presenting(): boolean {
    return !!this.renderer.xr?.isPresenting;
  }

  /**
   * Drives the app's frames: the browser's animation frames, or the headset's while a session runs
   * (a page's own requestAnimationFrame stops in a session). Pass null to stop.
   */
  setAnimationLoop(fn: ((timeMs: number) => void) | null): void {
    this.renderer.setAnimationLoop(fn);
  }

  /** Starts the headset session; call it from a user gesture (the Enter button does). */
  async enterXR(): Promise<void> { await this.enter(false); }

  /** `reentry`: the page is going back into immersive mode by itself after its lease lapsed, with no person having asked. */
  private async enter(reentry: boolean): Promise<void> {
    const xr = navigatorXr();
    const preview = this.immersiveRun;
    if (!xr || !this.xrMode || this.presenting || this.xrEntering || (preview && !preview.usable())) return;
    this.xrEntering = true;
    this.updateXrButton();
    try { await this.startXrSession(xr, this.xrMode, () => !this.disposed && (!preview || preview.usable()), reentry); }
    finally { this.xrPendingSession = null; this.xrEntering = false; this.publishVideoLayout(); this.updateXrButton(); }
  }

  private async startXrSession(xr: XrSystemLike, mode: XrMode, current: () => boolean, reentry = false): Promise<void> {
    if (this.immersiveRun?.automatic) this.immersiveRun.report('xr-requested');
    let session: XrSessionLike;
    // A Run can turn either input on while it plays, so it asks for both inputs' features whatever Input it started with.
    try { session = await xr.requestSession(mode, { optionalFeatures: xrSessionFeatures(this.xrInputs.live ? { hands: true, controllers: true } : this.xrInputs) }); }
    catch (error) {
      if (reentry) {
        // The browser may refuse a session no person asked for. That is not a refused run: keep the Output and let the person press Enter.
        this.immersiveRun?.report('reenter-blocked');
        if (!this.xrButton) this.addXrButton();
        this.updateXrButton();
        throw error;
      }
      const recovered = !!this.immersiveRun && this.xrInputs.live && mode === 'immersive-ar' && await this.offerNativeVr(xr);
      if (!recovered) {
        this.immersiveRun?.report('rejected');
        this.showHandProblem(`Hand provider failed: ${(error as Error).message}`);
      }
      throw error;
    }
    if (!current()) { await this.endXrSession(session); return; }
    if ((this.xrRequiresMr || (this.immersiveRun && this.xrInputs.live)) && mode === 'immersive-ar' && session.environmentBlendMode !== 'alpha-blend') {
      await this.endXrSession(session);
      if (!await this.offerNativeVr(xr)) this.immersiveRun?.report('rejected');
      return;
    }
    this.xrPendingSession = session;
    this.publishVideoLayout();
    this.handProblemNotice?.remove(); this.handProblemNotice = null;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local');
    this.xrPanel.reset();
    try {
      this.xrBinding = this.xrLayer.start(session as unknown as XRSession);
      await this.xrBinding;
    }
    catch (error) {
      this.immersiveRun?.report('renderer');
      this.renderer.xr.enabled = false;
      try { await this.endXrSession(session); } finally { throw error; }
    } finally { this.xrBinding = null; }
    if (!current() || this.xrEndRequests.has(session)) { await this.endXrSession(session).catch(() => {}); this.renderer.xr.enabled = false; return; }
    this.immersiveRun?.report('session');
    this.xrEnvironment.sessionStarted();
    if (this.xrOutput.switchable) this.immersiveRun?.report('mode-available');
    this.applyFoveation();
    // After the renderer's own end handler, so the page is no longer presenting when the view is reported.
    session.addEventListener('end', () => this.xrEnded());
    this.xrControllers.enabled = this.xrInputs.controllers;
    if (this.xrInputs.controllers || this.xrInputs.live) this.xrControllers.attach(session);
    // The headset moved its origin (the user recentred the headset): place the panel in front of them again.
    this.renderer.xr.getReferenceSpace()?.addEventListener('reset', () => this.recenter());
    if (this.xrButton) this.xrButton.style.display = 'none';
    this.xrFrames = 0;
    setTimeout(() => {
      if (this.presenting && this.xrFrames === 0) console.warn('[runtime] the headset session shows nothing: drive frames with runtime.setAnimationLoop(fn), requestAnimationFrame stops in a session');
    }, 3000);
    this.emitView();
  }

  private endXrSession(session: XrSessionLike): Promise<void> {
    let pending = this.xrEndRequests.get(session);
    if (!pending) {
      // Let the renderer finish attaching its end listener before retiring a session that was still binding.
      pending = Promise.resolve(this.xrBinding).catch(() => {}).then(() => this.xrLayer.idle()).then(() => session.end());
      this.xrEndRequests.set(session, pending);
    }
    return pending;
  }

  /** Ends the headset session. */
  async exitXR(): Promise<void> {
    const session = (this.renderer.xr.getSession() as unknown as XrSessionLike | null) ?? this.xrPendingSession;
    if (session) await this.endXrSession(session);
  }

  /** Places the virtual panel in front of the user again (next frame). */
  recenter(): void {
    this.xrPanel.reset();
  }

  /** What each input of a tracked controller does in a headset session (see CONTROLLER_INPUTS, CORE_CONTROLLER_ACTIONS). */
  get controllerMapping(): ControllerMapping {
    return this.controllerActions.mapping;
  }

  /**
   * Replaces the controller mapping from the next frame. Throws, keeping the current one, when it is not valid. A hold
   * whose binding the new mapping changes ends.
   */
  setControllerMapping(mapping: ControllerMapping | string): void {
    this.controllerActions.setMapping(mapping);
  }

  /** The controller mapping schema a build baked into this page (id, name, content revision), or null. */
  get controllerSchema(): BakedControllerSchema | null {
    return this._controllerSchema;
  }

  /** A build stamps the app's resolved mapping (`__APP_CONTROLLER_MAPPING__`); it applies before the first frame. */
  private applyBakedControllerMapping(): void {
    const page = globalThis as { __APP_CONTROLLER_MAPPING__?: unknown; __APP_CONTROLLER_SCHEMA__?: unknown };
    if (page.__APP_CONTROLLER_MAPPING__ === undefined) return;
    try {
      this.controllerActions.setMapping(page.__APP_CONTROLLER_MAPPING__ as ControllerMapping);
      this._controllerSchema = bakedControllerSchema(page.__APP_CONTROLLER_SCHEMA__);
    } catch (e) {
      console.warn(`[runtime] baked controller mapping ignored: ${(e as Error).message}`);
    }
  }

  /** App actions: controller inputs the mapping binds to an action id that is not a core action. Returns an unsubscribe. */
  onControllerAction(listener: ControllerActionListener): () => void {
    return this.controllerActions.onAction(listener);
  }

  /** The tracked controllers of the current headset frame, in the virtual panel's frame (empty outside a session). */
  get controllers(): readonly XrControllerState[] {
    return this.xrControllerStates;
  }

  private get xrRequiresMr(): boolean {
    return this.xrInputs.mode === 'mr' && typeof document !== 'undefined' && !!document.querySelector?.('meta[name=app-xr-test-mr]');
  }

  private async offerNativeVr(xr: XrSystemLike): Promise<boolean> {
    if (this.xrRequiresMr || !await detectXrMode(xr, 'immersive-vr') || this.disposed || !this.immersiveRun?.usable()) return false;
    this.xrMode = 'immersive-vr';
    this.xrOutput.switchable = false;
    this.xrOutput.appearance = 'vr';
    this.immersiveRun.report('vr-recovery');
    if (!this.xrButton) this.addXrButton();
    if (this.xrButton) this.xrButton.textContent = 'Enter VR';
    return true;
  }

  private async detectXr(): Promise<void> {
    const preview = this.immersiveRun = immersivePreview();
    if (preview) preview.outcome = (stage, accepted) => { const id = /^environment:(.+):ok$/.exec(stage)?.[1]; if (id) this.xrEnvironment.settle(id, accepted); };
    let entered = false, lapsed = false;
    const enterAutomatic = () => {
      if (preview?.automatic && !entered && this.xrMode && preview.usable() && !this.disposed) {
        entered = true;
        const reentry = lapsed;
        lapsed = false;
        void this.enter(reentry).catch(() => {}); // rejection is reported over the existing lease; the panel chooses the fallback
      }
    };
    // A lapsed lease retires the session so a page whose run ended stops drawing; when the panel answers again the run is still this one, so enter again.
    preview?.start(() => { this.updateXrButton(); enterAutomatic(); }, () => this.exitXR(), () => this.setAnimationLoop(null), () => { entered = false; lapsed = true; });
    const xr = navigatorXr();
    // A page the panel stamped with a Mode takes it over the app's own `xr.mode`; any other page keeps `xr.mode`.
    const managed = this.xrInputs.mode;
    let fellBack = false;
    this.xrOutput.switchable = !!preview && this.xrInputs.live && this.xrOptions.passthroughBackground !== false;
    if (this.xrRequiresMr) this.xrMode = await detectXrMode(xr, 'immersive-ar');
    else if (managed) ({ mode: this.xrMode, fellBack } = await detectMode(xr, this.xrOutput.switchable ? 'mr' : managed));
    else this.xrMode = await detectXrMode(xr, this.xrOptions.mode);
    if (this.disposed) return;
    if (preview) {
      if (this.xrMode && managed === 'mr') preview.report(fellBack ? 'mr-fallback' : 'mr-active');
      if (this.xrOutput.switchable && this.xrMode !== 'immersive-ar') { this.xrOutput.switchable = false; this.xrOutput.appearance = 'vr'; }
      if (this.xrInputs.live && !this.xrOutput.switchable) preview.report(this.xrOptions.passthroughBackground === false ? 'mode-opt-out' : 'mode-no-ar');
      if (this.xrMode) {
        if (preview.automatic) enterAutomatic();
        else this.addXrButton();
      } else preview.report('unsupported');
      return;
    }
    if (!this.xrMode) { this.showHandProblem('Hand unavailable: WebXR is not supported in this browser.'); return; }
    const enter = () => void this.enterXR().catch((e) => console.warn('[runtime] could not start the headset session:', e));
    if (this.xrOptions.button !== false && typeof document !== 'undefined') this.addXrButton();
    // An installed immersive app starts without a page to tap: its launch is the gesture. A browser that
    // navigated here from a session grants the next one too ('sessiongranted').
    xr?.addEventListener?.('sessiongranted', enter);
    const search = (globalThis as { location?: { search?: string } }).location?.search ?? '';
    if (this.xrOptions.autoEnter ?? wantsAutoEnter(search)) enter();
  }

  private showHandProblem(message: string, profileError = false): void {
    if ((!profileError && (!this.managedHandPolicy || this.handIngress.policy !== 'webxr')) || this.disposed || typeof document === 'undefined') return;
    this.handProblemNotice?.remove();
    // A preview host can supply its shared notification UI without coupling standalone apps to the panel.
    const detail = { message, notice: null as { remove(): void } | null };
    document.dispatchEvent(new CustomEvent('app-runtime-notice', { detail }));
    if (detail.notice) { this.handProblemNotice = detail.notice; return; }
    const relayed = relayPreviewNotice(message);
    if (relayed) { this.handProblemNotice = relayed; return; }
    const notice = document.createElement('p');
    notice.setAttribute('role', 'status');
    Object.assign(notice.style, { position: 'fixed', bottom: '64px', left: '16px', right: '16px', zIndex: '2147483647', padding: '12px', color: '#fff', background: '#20242bee', font: '14px system-ui' });
    notice.textContent = message;
    document.body.append(notice);
    this.handProblemNotice = notice;
  }

  private addXrButton(): void {
    const b = document.createElement('button');
    b.textContent = 'Enter';
    b.title = 'Show the app in the headset';
    Object.assign(b.style, {
      position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', zIndex: '2147483647',
      padding: '12px 28px', border: '1px solid #ffffff55', borderRadius: '24px', background: '#000000aa',
      color: '#fff', font: '600 16px system-ui, sans-serif', cursor: 'pointer',
    });
    b.addEventListener('click', () => void this.enterXR().catch((e) => console.warn('[runtime] could not start the headset session:', e)));
    this.xrButton = b;
    this.updateXrButton();
    document.body.appendChild(b);
  }

  private updateXrButton(): void {
    if (this.xrButton) this.xrButton.style.display = this.presenting || this.xrEntering || (this.immersiveRun && !this.immersiveRun.usable()) ? 'none' : '';
  }

  private xrEnded(): void {
    this.xrEnvironment.endSession();
    this.xrOutput.resetReport();
    this.xrReadbackPending = false;
    this.drawnXrRendering = null;
    this.handIngress.reset();
    this.xrControllers.detach();
    this.xrControllerStates = [];
    this.heldControllers.reset(); this.heldSides = new Set();
    this.xrHandStream.end();
    this.reportedInputs = '';
    this.controllerFrameList = [];
    this.controllerActions.reset();
    this.xrHandRayStates = [];
    this.handRays.reset();
    this.controllersObject.clearRays();
    this.controllerModelsObject?.clearModels();
    this.renderer.xr.enabled = false;
    this.immersiveRun?.exited();
    this.updateXrButton();
    this.setSize();
    this.emitView();
  }

  /** The requested cursor style, possibly `auto`; effectiveCursorStyle is the one shown now. */
  get cursorStyle(): CursorStyle { return this._cursorStyle; }

  /**
   * Changes the requested cursor style at run time: resolved again for this display and view, the scene cursor and the
   * page's pointer follow, and the host hears whether to show or hide the operating system's pointer.
   */
  setCursorStyle(style: CursorStyle): void {
    const next = resolveCursorStyle(style);
    if (next === this._cursorStyle) return;
    this._cursorStyle = next;
    this.cursorObject.requestedStyle = next;
    this.applyCursorStyle();
  }

  /** The size factor on every cursor drawn in the scene. */
  get cursorScale(): number { return this.cursorObject.cursorScale; }

  /** Changes the cursor scale at run time; an invalid value means the default, 1. */
  setCursorScale(scale: number): void { this.cursorObject.setScale(scale); }

  /**
   * Takes the panel's Controller models, controller ray, Hand ray and pointer look at run time. Hands point at a distance
   * only while they are on, which a session asks for when it starts, so neither a hand ray nor a hand dot turns on without them.
   */
  applyHeadsetPointer(choice: HeadsetPointerChoice): void {
    if (this.disposed) return;
    this.xrOutput.apply(choice);
    this.eyeStill.ask(choice.capture);
    const hands = this.xrInputs.live && choice.hands !== undefined ? choice.hands : this.xrInputs.hands;
    const controllers = this.xrInputs.live && choice.controllers !== undefined ? choice.controllers : this.xrInputs.controllers;
    // A deliberate switch off is not tracking loss: it releases touch holds and hand pointers now, not after the dropout grace.
    if (this.xrInputs.hands && !hands) this.handIngress.reset();
    this.xrControllers.enabled = controllers;
    this.xrInputs = { ...this.xrInputs, hands, controllers, controllerModels: choice.controllerModels, controllerRay: controllerRayOn(choice.controllerModels, choice.controllerRay),
      handRay: hands && choice.handRay, pointer: choice.pointer };
    this.controllersObject.setLook(choice.pointer);
    this.controllerModelsObject?.setEnabled(controllers && choice.controllerModels === 'realistic');
    if (!handsAim(this.xrInputs)) { this.xrHandRayStates = []; this.handRays.reset(); }
  }

  /** The cursor style shown now: `auto` resolved for this display and the current view. */
  get effectiveCursorStyle(): EffectiveCursorStyle {
    const style = resolveEffectiveStyle(this.cursorStyle, { stereo: this.stereo, pointerSpansPanel: this.pointerSpansPanel });
    // A legacy app that never mounts cursorObject keeps the system pointer instead of showing none at all.
    return (this.cursorStyle === 'auto' || this.cursorStyle === 'system') && style !== 'system' && !inScene(this.cursorObject) ? 'system' : style;
  }

  /** The display's window shows the whole panel (host capability); false in a browser and on ordinary displays. */
  get pointerSpansPanel(): boolean {
    return this.host?.display?.pointerSpansPanel === true;
  }

  /** The mouse over the debug overlay's toolbar leaves the canvas, whose scene cursor then hides: draw it above the toolbar. */
  private debugOverlayPointer(event: PointerEvent | null): void {
    const display = this.host?.display;
    this.debugOverlayToolbarMouse = !!event && !!display && this.realMouse(event) && typeof document !== 'undefined';
    if (!event || !display || !this.debugOverlayToolbarMouse) { this.debugOverlayCursor?.hide(); return; }
    const { point, eyes, view } = this.debugOverlayCursorPlace({ x: event.clientX, y: event.clientY });
    (this.debugOverlayCursor ??= closeCursorOverlay(document, display)).sync(point, { style: this.effectiveCursorStyle, scale: this.cursorScale }, eyes, view);
  }

  /**
   * The overlay's widgets pass the mouse through to the canvas, so the scene cursor draws behind them. In a frame whose
   * scene cursor the overlay covers, hide it and draw the same cursor above the overlay, at the mouse's place in each eye
   * and at screen depth like the overlay. Deciding after the scene cursor's update makes this cursor hide whenever that
   * one does (idle, system style, mouse gone). Not while the close confirmation is open, which draws its own cursor.
   */
  private drawCursorOverDebugOverlay(closeConfirmation: boolean): void {
    if (this.debugOverlayToolbarMouse) return;
    const display = this.host?.display, mouse = this.canvasMouse;
    if (!display || !mouse || !this.debugOverlay?.shown || !this.cursorObject.parent || !this.cursorObject.visible || closeConfirmation || this.closeModalOpen || typeof document === 'undefined') {
      this.debugOverlayCursor?.hide(); return;
    }
    const cursor = this.debugOverlayCursor ??= closeCursorOverlay(document, display);
    const { point, eyes, view } = this.debugOverlayCursorPlace(mouse), appearance = { style: this.effectiveCursorStyle, scale: this.cursorScale };
    if (!this.debugOverlay.covers(cursor.boxes(point, appearance, eyes, view))) { cursor.hide(); return; }
    this.cursorObject.visible = false;
    cursor.sync(point, appearance, eyes, view);
  }

  /**
   * Where the overlay cursor goes for the mouse at a window position: the panel point in window coordinates as if the
   * window spanned the panel, the eyes to draw it in, and one eye's view of the panel (the canvas, which covers the window
   * in 2D). Raw side-by-side mouse input stays in one eye half, which shows the whole panel.
   */
  private debugOverlayCursorPlace(mouse: { x: number; y: number }): { point: { x: number; y: number }; eyes: 1 | 2; view: { width: number; height: number } } {
    const rect = this.renderer.domElement.getBoundingClientRect(), eyes = this.stereo ? 2 : 1, view = { width: rect.width / eyes, height: rect.height };
    if (!this.stereo || this.pointerSpansPanel || !rect.width) return { point: mouse, eyes, view };
    return { point: { x: rect.left + pointerEyePosition((mouse.x - rect.left) / rect.width, true, false).u * rect.width, y: mouse.y }, eyes, view };
  }

  private publishVideoLayout(): void {
    const data = this.renderer.domElement?.dataset;
    if (!this.disposed && !this.host && !this.icon && data) data.previewVideoLayout = this.presenting || this.xrPendingSession ? 'unavailable' : this._stereo ? 'stereo' : 'mono';
  }

  private emitView(): void {
    this.publishVideoLayout();
    this.applyCursorStyle();
    const view: RuntimeView = { stereo: this.stereo, switchable: this.switchable };
    for (const fn of this.viewListeners) fn(view);
  }

  /** true when the host can switch between 2D and 3D while the app runs (its display has a switchable session). */
  get switchable(): boolean {
    return !!this.host?.switchable;
  }

  /**
   * Shows the app in 3D (side by side) or in 2D (one view). On a switchable display the host switches it
   * and resizes the page, then confirms with a view message; in a browser the canvas changes at once.
   */
  setStereo(stereo: boolean): void {
    if (this.presenting) return;  // a headset always shows both eyes
    if (this.channel && this.switchable) {
      this.channel.sendSetView(stereo);
      return;
    }
    this.applyView(stereo);
  }

  /** Called after every view change (2D <-> 3D) with the new view; returns an unsubscribe function. */
  onView(fn: (view: RuntimeView) => void): () => void {
    this.viewListeners.add(fn);
    return () => this.viewListeners.delete(fn);
  }

  /** The managed mono camera projection requested by the host. */
  get projection(): CameraProjection { return this._projection; }

  /** Called when the host changes managed mono camera projection. */
  onProjection(fn: (projection: CameraProjection) => void): () => void {
    this.projectionListeners.add(fn);
    if (this.channel?.projection) {
      this._projection = this.channel.projection.orthographic ? 'orthographic' : 'perspective';
      this.projectionReceived = true;
      fn(this._projection);
    }
    return () => this.projectionListeners.delete(fn);
  }

  private applyView(stereo: boolean): void {
    const changed = stereo !== this._stereo;
    this._stereo = stereo;
    this.view.setStereo(stereo);
    this.setSize();
    if (changed) this.emitView();
  }

  /** Size of one eye's view in CSS pixels: use it for your camera aspect and UI layout. */
  viewSize(): { width: number; height: number } {
    if (this.icon) return { width: this.icon.size, height: this.icon.size };
    return this.view.viewSize();
  }

  /** Sizes stereo output to provider eyes; mono output covers its viewport without stretching. Call on resize. */
  setSize(): void {
    if (this.icon) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(this.icon.size, this.icon.size);
      return;
    }
    if (this.presenting) return;  // the headset sizes its own views
    if (this.host && this.stereo) {
      this.view.setEyeSize(this.host.eye.width, this.host.eye.height);
    } else {
      const viewportWidth = globalThis.innerWidth ?? this.host?.eye.width ?? this.display.pixelsW;
      const viewportHeight = globalThis.innerHeight ?? this.host?.eye.height ?? this.display.pixelsH;
      const size = coverViewSize(viewportWidth, viewportHeight, this.display.widthM / this.display.heightM);
      this.view.setEyeSize(size.width, size.height);
      const style = this.renderer.domElement?.style;
      if (style) {
        style.position = 'fixed';
        style.left = '50%';
        style.top = '50%';
        style.transform = 'translate(-50%, -50%)';
        style.maxWidth = 'none';
        style.maxHeight = 'none';
      }
    }
    this.view.applyCanvasSize();
  }

  /**
   * Settles once `handsObject`'s shaders and reflection map are compiled, ahead of the first frame that draws a hand.
   * null until hand frames from the host or a recorded-hands replay arrive while `handsObject` is in a scene.
   */
  get handsCompiled(): Promise<void> | null {
    return this.handShaders.compiled;
  }

  /** Input provider status from the host: `starting`, `running`, `needs-setup`, `device-missing`, `failed` (null in a browser). */
  get handStatus(): StatusMessage | null {
    return this.channel?.status ?? null;
  }

  /**
   * What the input provider tracks natively (from its newest hand frame). Gestures work either way: without
   * pinch or grab the SDK computes them from the keypoints. All true until the first frame.
   */
  get handCapabilities(): HandCapabilities {
    return this.handIngress.capabilities;
  }

  /**
   * The station runtime the app runs under and its configure parameters (e.g. per-installation
   * settings). `name` is "" standalone and in a browser; `params` updates when the station configures
   * the app (onPlatform).
   */
  get platform(): PlatformInfo {
    const p = this.channel?.platform;
    if (p) return { name: p.name, params: p.params };
    return { name: this.host?.platform?.name ?? '', params: this.host?.platform?.params ?? {} };
  }

  /** Called when the station sends (new) parameters; returns an unsubscribe function. */
  onPlatform(fn: (platform: PlatformInfo) => void): () => void {
    return this.channel?.onPlatform((p) => fn({ name: p.name, params: p.params })) ?? (() => {});
  }

  on(fn: (e: HandEvent) => void): () => void {
    return this.hands.on(fn);
  }

  /** Keypoints of every current hand in world coordinates (same order as `currentHands`). */
  handsInScene(): THREE.Vector3[][] {
    return this.currentHands.map((h) => h.keypoints.map((p) => this.view.panel.pointToWorld(p, new THREE.Vector3())));
  }

  /** Scene units per physical metre on the panel, for sizing interaction radii. */
  get metre(): number {
    return this.view.panel.scale;
  }

  /**
   * Drives the interaction targets with the mouse too (plain browser or a 3D display): hover on
   * mouse-over, press / take on button down, drag while held, release on button up. Returns an unbind function.
   */
  /**
   * Mouse buttons as app input: each press and release of a real mouse's left, middle or right (and back/forward)
   * button over the app, with where it happened. Interaction targets answer the left button only, so a right or middle
   * click reaches the app without pressing UI. Needs Mouse input enabled and the mouse bound (App binds it). Returns an
   * unsubscribe function.
   */
  onMouseButton(listener: MouseButtonListener): () => void {
    this.mouseButtonListeners.add(listener);
    return () => { this.mouseButtonListeners.delete(listener); };
  }

  /** Mouse buttons held now, by name. */
  get mouseButtonsHeld(): MouseButtonName[] { return this.mouseButtons.held; }

  /** A real mouse's pointer event while Mouse input is on: not a hand-derived pointer, touch or pen. */
  private realMouse(event: PointerEvent): boolean {
    return this.mouseEnabled && !pointerProvenance(event) && (!event.pointerType || event.pointerType === 'mouse');
  }

  private mouseButtonChanges(buttons: number, ray: THREE.Ray, event: PointerEvent, rect: DOMRect): void {
    const changes = this.mouseButtons.update(buttons);
    if (!changes.length) return;
    const u = rect.width ? (event.clientX - rect.left) / rect.width : 0, v = rect.height ? (event.clientY - rect.top) / rect.height : 0;
    const held = this.mouseButtons.held;
    for (const change of changes) for (const listener of [...this.mouseButtonListeners]) {
      try { listener({ ...change, buttons: held, u, v, ray: ray.clone(), event }); } catch (error) { console.error(error); }
    }
  }

  private mouseRay(u: number, v: number, event?: PointerEvent): THREE.Ray {
    // Orthographic mono draws directly through the app camera. Perspective and stereo map through the physical glass.
    if (!this.stereo && isOrthographicCamera(this.appCamera)) return pointerRayFromCamera(this.appCamera, u, v);
    // Hand pointers and a mouse on a woven display span the whole panel; raw SBS mouse input is eye-local instead.
    const position = pointerEyePosition(u, this.stereo, (!!event && !!pointerProvenance(event)) || this.pointerSpansPanel);
    const d = this.display;
    const glass = this.view.panel.pointToWorld([(position.u - 0.5) * d.widthM, (0.5 - v) * d.heightM, 0], new THREE.Vector3());
    const l = this.currentEyes.left, r = this.currentEyes.right;
    const e: Vec3 = position.eye ? this.currentEyes[position.eye] : [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
    const eye = this.view.panel.pointToWorld(e, new THREE.Vector3());
    return new THREE.Ray(eye, glass.sub(eye).normalize());
  }

  bindMouse(): () => void {
    if (!this.mouseEnabled && !this.pointer) return () => {};
    if (this.unbindMouse) return this.unbindMouse;
    const unbind = this.interaction.bindMouse(this.renderer.domElement, (u, v, event) => this.mouseRay(u, v, event), {
      systemCursor: () => this.effectiveCursorStyle === 'system',
      accept: (event) => this.mouseEnabled || !!pointerProvenance(event),
      interact: this.mouseEnabled,
      observe: (type, ray, event, blocked) => {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.componentPointer.dispatch(type, ray, event, blocked, rect);
        if (type !== 'click' && type !== 'pointerleave' && this.realMouse(event)) { this.lastMouseRay = ray; this.mouseButtonChanges(type === 'pointercancel' ? 0 : event.buttons, ray, event, rect); }
        if (type === 'pointerleave' || !this.realMouse(event)) this.canvasMouse = null;
        else if (type !== 'click') this.canvasMouse = { x: event.clientX, y: event.clientY };
      },
    });
    // A button released (or the pointer cancelled) off the canvas never reaches it: hear that on the document while an
    // app button is held, so onMouseButton reports the release and mouseButtonsHeld never stays stuck.
    const canvas = this.renderer.domElement, doc = canvas.ownerDocument as EventTarget | null | undefined;
    const outside = (event: Event) => {
      const e = event as PointerEvent, target = e.target as Node | null;
      if (!this.mouseButtons.held.length || !this.realMouse(e) || target === canvas || (target && canvas.contains?.(target))) return;
      this.mouseButtonChanges(e.type === 'pointercancel' ? 0 : e.buttons ?? 0, this.lastMouseRay ?? new THREE.Ray(), e, canvas.getBoundingClientRect());
    };
    doc?.addEventListener?.('pointerup', outside, true);
    doc?.addEventListener?.('pointercancel', outside, true);
    const release = () => {
      if (this.unbindMouse !== release) return;
      unbind();
      doc?.removeEventListener?.('pointerup', outside, true);
      doc?.removeEventListener?.('pointercancel', outside, true);
      this.mouseButtons.update(0);
      this.unbindMouse = null;
      this.nativeRecordedInput?.refreshSupport(); // the replay surface is gone: refuse rather than deliver nowhere
    };
    this.unbindMouse = release;
    this.nativeRecordedInput?.refreshSupport();
    return release;
  }

  /** Register a custom scene/portal UI group or a DOM overlay. Kit UI roots are registered automatically. */
  registerUiLayer(root: AppUiLayer): () => void {
    if ('isObject3D' in root) {
      this.appUiLayers.add(root);
      return () => { this.appUiLayers.delete(root); };
    }
    if (!this.domUiLayers.has(root)) this.domUiLayers.set(root, this.closeModalOpen ? suspendDomUi(root) : null);
    return () => { this.domUiLayers.get(root)?.(); this.domUiLayers.delete(root); };
  }

  /** Converts a panel-frame point (metres) to world coordinates for the current frame. */
  toScene(p: Vec3, out = new THREE.Vector3()): THREE.Vector3 {
    return this.view.panel.pointToWorld(p, out);
  }

  /** Renders one frame: updates eyes, hands and pointer, then draws both eyes. */
  render(scene: THREE.Scene, camera: AppCamera, componentFrame?: () => void): void {
    this.appCamera = camera;
    if (this.icon) {
      componentFrame?.();
      this.renderIcon(scene, camera);
      return;
    }
    this.handProfileReceiver?.flush();
    const now = performance.now();
    const xr = this.presenting;
    if (xr && this.immersiveRun && !this.immersiveRun.usable()) return;
    const e = this.channel?.eyes;
    const trackedXrFrame = xr && this.readXr(now);
    if (trackedXrFrame) this.lastTrackedXrFrame = now;
    // Headset joints and eyes are already predicted to the frame's display time by the headset.
    const leadMs = xr ? 0 : this.displayLead.ms;
    if (!xr && e) {
      this.eyePrediction.push(e, this.channel!.hostToPage(e.hostTimeMs));
      this.currentEyes = this.eyePrediction.at(now + leadMs) ?? this.currentEyes;
    }
    const replayHands = this.nativeHands?.active ? this.nativeHands : null;
    const corrected = !!this.handIngress.correctionStage;
    const handTarget = handSampleTarget(now, leadMs, corrected), handTargetMs = handTarget.targetMs;
    this.handIngress.displayLeadMs = handTarget.leadMs;
    if (this.timeline && !this.timeline.active()) this.timeline = null;
    const trace = this.timeline?.sample(replayHands || xr ? null : handTargetMs, !replayHands && !xr && !corrected && this.handIngress.policy === 'native');
    const sampled = replayHands ? replayHands.sample() : this.handIngress.sample(handTargetMs, trace?.observe);
    // The headset hand holding a controller is no longer read; this also drops its copy coasting through the hand
    // input's dropout grace, so it stops drawing, touching and pointing on the frame the controller is picked up.
    const hands = !replayHands && this.heldSides.size ? sampled.filter(h => !this.heldSides.has(h.handedness as XrSide)) : sampled;
    const debugInputBlocked = this.closeInputBlocked;
    this.currentHands = debugInputBlocked ? [] : hands;
    const handSampleMs = replayHands ? replayHands.source.inputTime : handTargetMs;
    this.reportCorrection();
    // The panel frame follows the camera, so update it before using it for hands.
    this.view.panel.update(this.view.mapping, camera);
    this.returnControl?.attach(scene, this.view.panel, this.visibleDisplay(), isOrthographicCamera(camera) ? 'orthographic' : 'perspective');
    this.sceneHands = this.currentHands.map((h) => toSceneHand(h, this.view.panel));
    if (componentFrame) {
      this.view.syncHeadCamera(camera);
      componentFrame();
      // Component controls may move the managed camera or scene objects. Resynchronize
      // mapping before picking, without sampling input or advancing components twice.
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      this.view.panel.update(this.view.mapping, camera);
      this.sceneHands = this.currentHands.map((h) => toSceneHand(h, this.view.panel));
    }
    this.controllerFrameList = xr ? this.controllerFrames() : [];
    if (trackedXrFrame) this.reportInputs();
    if (xr) this.controllerActions.update(this.controllerFrameList, this.lastFrameAt > 0 ? (now - this.lastFrameAt) / 1000 : 1 / 60);
    // Hands' rays after the controllers and before the touch update, which then skips a hand whose ray holds a target.
    const xrRays = xr ? this.xrHandRayStates.map(h => ({ handId: h.handId, ray: h.ray && this.worldRay(h.ray) })) : undefined;
    const handDot = handDotOn(this.xrInputs.pointer, this.xrInputs.handRay);
    const handRayList = xrRays ? this.handRays.update(xrRays, this.sceneHands).map(r => ({ ...r, beam: this.xrInputs.handRay, dot: handDot })) : [];
    // A tap counts once, even when the next frame has no new controller read.
    for (const c of this.xrControllerStates) { c.taps = {}; c.repressed = {}; }
    const capture = replayHands ? replayHands.source.visibleCapture : this.liveHandCapture;
    const handEvidence = { sequence: capture ?? 0, visible: capture !== null && (this.handCaptureFloor === null || capture > this.handCaptureFloor) };
    this.interaction.update(this.sceneHands, this.metre, handEvidence);
    // A controller without its ray still points and presses; only the dot where it meets a control may show.
    const controllerRays = this.xrInputs.controllerRay ? this.controllerFrameList : this.controllerFrameList.map((c) => ({ id: c.id, ray: c.ray, beam: false }));
    this.controllersObject.update(handRayList.length ? [...controllerRays, ...handRayList] : controllerRays, this.interaction, this.metre);
    // Models follow the grip. One hides only where a hand of its own side is drawn: that controller is put down and the
    // hand is the side's input. A held controller's hand is not drawn, so its model shows, and the other side keeps its own.
    const handSides = new Set(this.currentHands.map(h => h.handedness));
    this.controllerModelsObject?.update(xr ? this.xrControllerStates.map(c => ({ ...c, hidden: handSides.has(c.handedness as 'left' | 'right') })) : [], this.view.panel.toWorld, this.diagnosticLivePointer);
    if (trackedXrFrame && this.diagnosticInputs && this.immersiveRun && now - this.diagnosticAt >= (this.diagnosticLivePointer ? 250 : 1000)) {
      this.diagnosticAt = now;
      const frame = this.renderer.xr.getFrame() as unknown as XrFrameLike;
      const sources = sessionSources(frame.session);
      const sides = ['hand','controller'].flatMap(kind => ['left','right'].map(side => {
        const source = sources.find(entry => classifySource(entry.source) === kind && entry.source.handedness === side);
        return source ? source.active ? 'a' : 't' : 'x';
      })).join('');
      const controller = this.controllersObject.pointing(this.controllerFrameList);
      // With the controllers put down, the dot of a hand's ray: the live test asks about each.
      const observed = controller ?? this.controllersObject.pointing(handRayList);
      const dot = observed && this.controllersObject.diagnostic(observed, this.metre);
      const model = controller ? this.controllerModelsObject?.loadState(controller.id) : null;
      const pointer = this.diagnosticLivePointer ? `:p${this.livePointerReading(handRayList, controllerRays)}` : '';
      this.immersiveRun.report(`diagnostic:${this.xrFrames}:${sides}:${this.xrInputs.controllerModels}:${model ?? 'none'}:${dot?.hit ? 1 : 0}:${dot?.offsetMm ?? -1}:${dot?.tipGapMm ?? -1}${pointer}`);
    }
    this.returnControl?.update(now);
    this.applyCursorStyle();  // follows mounting of cursorObject (idempotent)
    const viewSize = this.view.viewSize();
    const visiblePanel = { x: this.stereo ? 1 : Math.min(1, (globalThis.innerWidth ?? viewSize.width) / viewSize.width),
      y: this.stereo ? 1 : Math.min(1, (globalThis.innerHeight ?? viewSize.height) / viewSize.height) };
    this.debugCloseButton?.update(scene, this.view.panel, now, camera, this.currentEyes,
      debugInputBlocked ? hands.map(h => toSceneHand(h, this.view.panel)) : [], visiblePanel, xrRays);
    const foreground = this.debugCloseButton?.foreground;
    if (!this.mouseEnabled) this.cursorObject.visible = false;
    else if (this.cursorObject.parent) {
      const l = this.currentEyes.left, r = this.currentEyes.right;
      const eye = !this.stereo && isOrthographicCamera(camera)
        ? camera.getWorldPosition(new THREE.Vector3())
        : this.view.panel.pointToWorld([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], new THREE.Vector3());
      // Over a React component's meshes (not an interaction target) the cursor takes their surface's depth too.
      this.cursorObject.update(foreground?.interaction ?? this.interaction, this.view.panel, eye, now,
        this.lastFrameAt > 0 ? (now - this.lastFrameAt) / 1000 : 1 / 60, foreground ? undefined : ray => this.componentPointer.surfaceUnder(ray), !foreground);
    }
    this.drawCursorOverDebugOverlay(!!foreground);
    this.handsObject.update(hands, this.view.panel);
    const l = this.currentEyes.left, r = this.currentEyes.right;
    if (!debugInputBlocked) {
      // A pinch held through dismissal is not a new app click. Resume hand emulation after it is released.
      if (this.closeModalHandRearm && this.currentHands.every(hand => !hand.pinching)) this.closeModalHandRearm = false;
      if (!this.closeModalHandRearm) this.pointer?.update(this.currentHands, [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], this.display, handEvidence);
    }
    // Optional mesh dispatch/upload is after every interaction and pointer update, never an input gate.
    if (this.meshClient) this.handsObject.updateMeshes(this.meshClient.update(this.currentHands, handSampleMs, this.handIngress.generation, this.handsObject.parent !== null && this.handsObject.visible, this.handIngress.jointFrameSample), this.view.panel);
    // Hand frames reach the page before a hand does, so their start leaves time to compile the hand visual. A page
    // without hand input compiles nothing extra.
    if (this.lastFrameAt > 0 && this.handsObject.parent && (this.liveHandCapture !== null || replayHands)) this.handShaders.start();
    if (trackedXrFrame) this.xrOutput.beforeFrame();
    const drawQpc = trace?.drawBegin();
    const t0 = performance.now();
    // Before the draw's visibility choices below, so the visual takes the path a hand would take.
    const endHandCompile = this.handShaders.beginFrame();
    const inputs = foreground ? [this.handsObject, this.cursorObject].filter(o => o.visible && o.parent) : [];
    const restoreUi = this.closeModalOpen ? suspendAppUi([...this.appUiLayers, ...inputs], this.interaction.modalRoot, foreground?.scene) : null;
    const drawForeground = foreground ? (eye: THREE.Camera) => {
      for (const o of inputs) o.visible = true;
      try { foreground.render(this.renderer, eye, scene, inputs); }
      finally { for (const o of inputs) o.visible = false; }
    } : undefined;
    this.view.hideOverlays = this.view.scenePass ? () => suspendOverlays(this.appUiLayers, this.interaction.modalRoot, foreground?.scene) : null;
    try {
      if (xr) { this.drawXr(scene, camera); this.eyeStill.answer(scene); }
      else this.view.render(scene, camera, this.currentEyes, drawForeground);
    } catch (error) {
      this.immersiveRun?.report('renderer');
      throw error;
    } finally { restoreUi?.(); endHandCompile?.(); }
    if (trackedXrFrame) {
      this.reportDrawnXrRendering();
      this.immersiveRun?.frame();
      const environmentLoad = this.xrEnvironment.takeLoadDuration();
      if (environmentLoad !== undefined) this.immersiveRun?.report(`environment-load:${environmentLoad}`);
      this.xrOutput.afterFrame(stage => this.immersiveRun?.report(stage));
      this.xrEnvironment.afterFrame(stage => this.immersiveRun?.report(stage as `environment:${string}`), this.environmentOwned, this.mrOwned);
    }
    const drawEnd = performance.now();
    this.renderMs = drawEnd - t0;
    if (!xr && this.channel) this.displayLead.drawn(now, drawEnd);
    if (drawQpc !== undefined) trace?.drawn(drawQpc, hands);
    if (!xr && !replayHands) this.handToDisplay.sampled(now);
    this.frameTopic?.frame(now, this.renderMs);
    this.rendererTopic?.frame(now);
    this.revealResumeCover();

    if (xr && trackedXrFrame && this.xrFrameTimes) {
      const report = this.xrFrameTimes.frame(now, this.renderer.xr.getSession()?.frameRate);
      if (report) this.immersiveRun?.report(report as `frames:${string}`);
    } else if (!xr) this.xrFrameTimes?.gap();
    if (this.lastFrameAt > 0) {
      this.frameIntervals.push(now - this.lastFrameAt);
      if (this.frameIntervals.length > 120) this.frameIntervals.shift();
    }
    this.lastFrameAt = now;
    this.frames++;
    if (now - this.fpsSince >= 1000) {
      this.fps = (this.frames * 1000) / (now - this.fpsSince);
      this.frames = 0;
      this.fpsSince = now;
    }
    if (now - this.lastHeartbeat >= 500) {
      if (this.channel) this.channel.sendHeartbeat(this.performance());
      this.lastHeartbeat = now;
    }
  }

  private revealResumeCover(): void {
    const cover = this.resumeCover;
    if (!cover) return;
    this.resumeCover = null;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      cover.style.opacity = '0';
      setTimeout(() => cover.remove(), 200);
    }));
  }

  /**
   * Changes the anti-aliasing and render scale while the app runs (the panel's Render settings during a run): the
   * canvas is resized and each eye's passes rebuilt; an open headset session gets a new layer with both (xr-layer.ts).
   * The context's own multisampling is fixed when it is created, so Auto chosen during a run on a context made without
   * it multisamples each eye (4x) instead, and Off on a context made with it draws each eye unsampled (render-passes.ts).
   */
  setRendering(choice: RenderingChoice): void {
    const managed = this.managedRendering;
    if (!managed) {
      this.applyRenderingChoice(selectRendering({ ...this.renderingChoice, ...choice }));
      return;
    }
    this.authoredRendering = selectRendering({ ...this.authoredRendering, ...choice });
    managed.reporter.report(this.authoredRendering);
    this.applyRenderingChoice(selectRendering(managed.overrides, this.authoredRendering));
  }

  private resolveRenderingChoice(choice: RenderingChoice): RenderingSettings {
    const resolved = resolveRendering(choice);
    if (choice.renderScale === undefined && !resolved.qualityProfile && this.legacyResolutionScale !== undefined) resolved.renderScale = this.legacyResolutionScale;
    return resolved;
  }

  private applyRenderingChoice(choice: RenderingChoice): void {
    this.renderingChoice = choice;
    const resolved = this.resolveRenderingChoice(choice);
    const builtIn = this.renderer.getContextAttributes?.()?.antialias ?? false;
    const next: RenderingSettings = Object.freeze(resolved.antialias === 'auto' && !this._stereo && !builtIn ? { ...resolved, samples: 4 } : resolved);
    const previous = this._rendering;
    if (next.antialias === previous.antialias && next.samples === previous.samples && next.filter === previous.filter && next.renderScale === previous.renderScale && next.foveation === previous.foveation
      && next.quality === previous.quality && next.ambientOcclusion === previous.ambientOcclusion
      && next.upscale === previous.upscale && next.upscaler === previous.upscaler && next.eyeWidth === previous.eyeWidth) return;
    this._rendering = next;
    if (next.foveation !== previous.foveation) this.applyFoveation();
    const share = eyeWidthShare(next.eyeWidth, this.shownEye);
    if (next.renderScale !== this.view.resolutionScale || share !== eyeWidthShare(previous.eyeWidth, this.shownEye)) {
      this.view.resolutionScale = next.renderScale; this.view.setWidthShare(share);
      // A headset session draws at its layer's size; the canvas takes this one when the session ends.
      if (!this.presenting) this.view.applyCanvasSize();
    }
    if (this.presenting && (next.renderScale !== previous.renderScale || next.antialias !== previous.antialias)) void this.xrLayer.refresh().then(() => this.applyFoveation());
    if (previous.ambientOcclusion !== 'off' && previous.ambientOcclusion !== next.ambientOcclusion) {
      this.view.passes?.dispose(); this.view.passes = null;
    }
    if (next.antialias !== previous.antialias || next.samples !== previous.samples || next.filter !== previous.filter || next.ambientOcclusion !== previous.ambientOcclusion) this.rebuildPasses();
    this.view.upscaledSize = this.upscaledSizeFor(next.upscale);
    if (next.upscale !== previous.upscale || next.upscaler !== previous.upscaler || next.antialias !== previous.antialias
      || next.samples !== previous.samples || next.filter !== previous.filter || next.ambientOcclusion !== previous.ambientOcclusion) this.rebuildScenePass();
    this.noteSceneSize();
    for (const listener of this.renderingListeners) listener(next);
  }

  private applyFoveation(): void {
    if (!this.presenting) return;
    // Three.js creates the layer before WebXR publishes it in renderState at a frame boundary.
    const layer = this.renderer.xr.getBaseLayer();
    if (typeof layer?.fixedFoveation === 'number') layer.fixedFoveation = this._rendering.foveation;
    this.xrReadbackPending = true;
  }

  private reportDrawnXrRendering(): void {
    if (!this.xrReadbackPending || this.xrLayer.busy) return;
    const layer = this.renderer.xr.getBaseLayer();
    const state = this.renderer.xr.getSession()?.renderState;
    if (!layer || !state) return;
    const projection = 'textureWidth' in layer;
    if (projection ? !state.layers?.includes(layer) : state.baseLayer !== layer) return;
    const foveation = typeof layer.fixedFoveation === 'number' ? layer.fixedFoveation : null;
    const readback: XrReadback = {
      contextAntialias: this.renderer.getContextAttributes?.()?.antialias ?? false, layer: projection ? 'projection' : 'base',
      width: projection ? layer.textureWidth : layer.framebufferWidth, height: projection ? layer.textureHeight : layer.framebufferHeight,
      foveation, foveationSupported: foveation !== null, framebufferScale: this._rendering.renderScale, ...this.xrLayer.reading(layer),
      chosen: { antialias: this._rendering.antialias, renderScale: this._rendering.renderScale, foveation: this._rendering.foveation },
    };
    this.xrReadbackPending = false;
    this.drawnXrRendering = readback;
    this.managedRendering?.reporter.reportFoveation({ supported: readback.foveationSupported, readback }, this.authoredRendering);
  }

  /** The context and active headset layer read after drawing. Null until the first active-layer draw and after exit. */
  xrReadback(): XrReadback | null {
    return this.presenting ? this.drawnXrRendering : null;
  }

  /** Who applies Upscale in this run and which Upscaler types that route can run. */
  get upscaleReport(): UpscaleReport { return this.upscaleState; }

  /**
   * Declares who applies `runtime.rendering.upscale`: the runtime's own scene pass or the app (`'app'`, with the Upscaler
   * types it implements). The panel disables types an app cannot run.
   */
  reportUpscale(applied: UpscaleApplied, types: readonly UpscalerType[] = applied === 'unused' ? [] : ['linear']): void {
    const next: UpscaleReport = { applied, types: applied === 'unused' ? [] : [...types] };
    if (JSON.stringify(next) === JSON.stringify(this.upscaleState)) return;
    this.upscaleState = Object.freeze(next);
    this.managedRendering?.reporter.reportUpscale(next, this.authoredRendering);
    this.noteSceneSize();
  }

  /**
   * One eye's 3D scene size in pixels: the eye's drawing size (output times Render scale) times Upscale. Equal to the
   * drawing size while Upscale is Off or nothing applies it, so apps can size their scene targets from it unconditionally.
   */
  get sceneSize(): { width: number; height: number } {
    const eye = this.eyeDrawingSize();
    return this.upscaleState.applied === 'unused' ? eye : upscaledSceneSize(eye, this._rendering.upscale);
  }

  private eyeDrawingSize(): { width: number; height: number } {
    return this.view.drawingSize();
  }

  /** The host's word on the width its window shows: reported to the panel, and it decides how wide Panel draws. */
  private noteShownEye(next: EyeWidthReport | null): void {
    if (JSON.stringify(next) === JSON.stringify(this.shownEye)) return;
    this.shownEye = next;
    this.view.setWidthShare(eyeWidthShare(this._rendering.eyeWidth, next));
    this.managedRendering?.reporter.reportEyeWidth(next, this.authoredRendering);
  }

  /** One console line per change of effective scene size, which the host copies into host.log. */
  private noteSceneSize(): void {
    this.noteEyeWidth();
    const { upscale, upscaler } = this._rendering;
    const scene = this.sceneSize, eye = this.eyeDrawingSize();
    const key = `${scene.width}x${scene.height} of ${eye.width}x${eye.height}`;
    // A run that never upscales stays silent; the first upscaled size and the return to full size are logged.
    const wasUpscaled = this.loggedUpscaled;
    this.loggedUpscaled = upscale !== 'off';
    if (key === this.loggedScene) return;
    this.loggedScene = key;
    if (!this.loggedUpscaled && !wasUpscaled) return;
    const label = upscale === 'off' ? 'off' : `${UPSCALE_LABELS[upscale]} ${upscaler}`;
    console.log(`[render] upscale ${label}: scene ${scene.width}x${scene.height} of ${eye.width}x${eye.height} per eye (${this.upscaleState.applied})`);
  }

  /** One console line when Panel starts or stops narrowing the drawing, which the host copies into host.log. */
  private noteEyeWidth(): void {
    const { eyeWidth } = this._rendering, drawn = this.eyeDrawingSize();
    const key = eyeWidthShare(eyeWidth, this.shownEye) === null ? 'full' : `${drawn.width}x${drawn.height}`;
    if (key === this.loggedEyeWidth) return;
    this.loggedEyeWidth = key;
    console.log(key === 'full' ? '[render] eye width full' : `[render] eye width panel: drawn ${drawn.width}x${drawn.height} per eye (window shows ${this.shownEye!.shown} of ${this.shownEye!.page})`);
  }

  /** Calls `listener` with the new settings whenever they change during the run; returns the unsubscribe function. */
  onRenderingChange(listener: (settings: RenderingSettings) => void): () => void {
    this.renderingListeners.add(listener);
    return () => { this.renderingListeners.delete(listener); };
  }

  private upscaledSizeFor(upscale: UpscaleMode): StereoRenderer['upscaledSize'] {
    return upscale === 'off' ? null : (eye) => upscaledSceneSize(eye, upscale);
  }

  /**
   * The reduced scene pass captures its upscaler, anti-aliasing and ambient occlusion when built. While it loads or
   * Upscale is Off, eyes draw directly.
   */
  private rebuildScenePass(): void {
    const generation = ++this.scenePassGeneration;
    this.view.scenePass?.dispose(); this.view.scenePass = null;
    if (!this.upscaleHere || this._rendering.upscale === 'off') return;
    createEyeScenePass(this.renderer, this._rendering, this.postProcess).then((pass) => {
      if (this.disposed || generation !== this.scenePassGeneration) { pass?.dispose(); return; }
      if (pass) this.view.scenePass = pass; else this.reportUpscale('unused');
    }, (error) => { console.warn('Upscale unavailable; drawing at full size.', error); if (!this.disposed) this.reportUpscale('unused'); });
  }

  /** Replaces each eye's passes for the current settings; a slower earlier build never wins over a later one. */
  private rebuildPasses(): void {
    const generation = ++this.passesGeneration;
    const contextMultisamples = this.renderer.getContextAttributes?.()?.antialias ?? false;
    if (!this.drawPasses || !needsPasses(this._rendering, contextMultisamples)) { this.view.passes?.dispose(); this.view.passes = null; return; }
    createEyePasses(this.renderer, this._rendering, this.postProcess, contextMultisamples).then((passes) => {
      if (this.disposed || generation !== this.passesGeneration) { passes?.dispose(); return; }
      this.view.passes?.dispose(); this.view.passes = passes;
    }, (error) => console.warn('Anti-aliasing passes unavailable; drawing directly.', error));
  }

  /** The page's current performance, as reported to the host. */
  performance(): PagePerformance {
    const eye = this.view.drawingSize();
    // Only samples from about the last second (latency arrives at the tracking rate).
    const frames = this.frameIntervals.slice(-Math.max(1, Math.round(this.fps) || 60));
    return {
      fps: this.fps,
      frameMs: median(frames) ?? 0,
      latencyMs: this.handLatencyMs(),
      eyeWidth: eye.width,
      eyeHeight: eye.height,
    };
  }

  /** Median camera-to-page hand delivery over about the last second (it arrives at the tracking rate), ms. */
  private handLatencyMs(): number | null {
    return median(this.deliveryMs.slice(-Math.max(1, Math.round(this.channel?.hands?.trackingHz ?? 60))));
  }

  /**
   * The part of the panel the window shows now, in metres. A mono view covers its window without stretching, so a window
   * wider or narrower than the display crops the panel's top and bottom or its sides; 3D and headset views show all of it.
   * A screen-sized layout that fits inside this is never cut off by the window's shape.
   */
  visibleDisplay(): DisplayInfo {
    if (this.stereo || this.presenting) return this.display;
    const size = this.view.viewSize();
    const viewportWidth = globalThis.innerWidth ?? this.host?.eye.width ?? size.width;
    const viewportHeight = globalThis.innerHeight ?? this.host?.eye.height ?? size.height;
    return {
      ...this.display,
      widthM: this.display.widthM * Math.min(1, viewportWidth / size.width),
      heightM: this.display.heightM * Math.min(1, viewportHeight / size.height),
    };
  }

  /** Headset frame: anchors the virtual panel, then reads the eyes and hands in its frame. */
  private readXr(now: number): boolean {
    this.xrFrames++;
    const frame = this.renderer.xr.getFrame() as unknown as XrFrameLike | null;
    const space = this.renderer.xr.getReferenceSpace();
    if (!frame || !space) return false;
    const pose = frame.getViewerPose(space);
    if (pose && !this.xrPanel.anchored) {
      const head = headOf(pose);
      this.xrPanel.anchor(head.position, head.quaternion);
    }
    if (!this.xrPanel.anchored) return false;
    if (pose) this.currentEyes = eyesInPanel(pose, this.xrPanel);
    const held = this.heldSides = this.heldControllers.update(frame.session, now, !this.disposed && this.xrInputs.hands && this.xrInputs.controllers);
    if (!this.disposed) { this.handIngress.push('webxr', this.xrHands.read(frame, space, this.xrPanel, now, this.xrInputs.hands, held), now); this.xrHandStream.sample(frame, space, this.xrPanel, now, this.xrInputs.hands, held); }
    this.xrControllerStates = this.disposed || !this.xrInputs.controllers ? [] : this.xrControllers.read(frame, space, this.xrPanel);
    this.xrHandRayStates = this.disposed || !handsAim(this.xrInputs) ? [] : this.xrHands.readRays(frame, space, this.xrPanel, held);
    return !!pose?.views.length;
  }

  /** A frame of the live test's visible pointer state and counters for changes too brief to poll. */
  private livePointerReading(hands: readonly ControllerRayInput[], controllers: readonly ControllerRayInput[]): string {
    const rays = this.controllersObject;
    const view = (inputs: readonly ControllerRayInput[]) => {
      const pointed = rays.pointing(inputs), look = pointed && rays.appearance(pointed);
      return { look, tip: pointed ? rays.diagnostic(pointed, this.metre).tipGapMm ?? -1 : -1,
        beams: inputs.filter(i => rays.appearance(i)?.beam).length };
    };
    const hand = view(hands), controller = view(controllers);
    const beam = [...controllers, ...hands].map(input => rays.appearance(input)).find(look => look?.beam);
    const dot = [controller.look, hand.look].find(look => look?.dot);
    const { touch, ray } = this.interaction.handPresses;
    return [this.currentHands.length, controllers.length, this.controllerModelsObject?.visibleCount ?? 0, hand.beams, controller.beams,
      Number(!!hand.look?.hit), Number(!!controller.look?.hit), Number(!!hand.look?.dot), Number(!!controller.look?.dot), hand.tip, controller.tip,
      beam?.rayColor ?? '-', dot?.dotColor ?? '-', dot?.dotStyle ?? '-', dot?.dotScale ?? 0, this.controllerModelsObject?.buttonMotion ?? 0, touch, ray].join(',');
  }

  /** Tells the panel's run how many hands, active controllers and only-tracked controllers the session has, when that changes. */
  private reportInputs(): void {
    if (!this.immersiveRun) return;
    const tracked = this.xrControllerStates.filter(c => !c.active).length;
    const summary = `inputs:${this.currentHands.length}:${this.xrControllerStates.length - tracked}:${tracked}` as const;
    if (summary === this.reportedInputs) return;
    this.reportedInputs = summary;
    this.immersiveRun.report(summary);
  }

  /** A panel-frame ray in world coordinates. */
  private worldRay(ray: { origin: Vec3; direction: Vec3 }): THREE.Ray {
    const panel = this.view.panel;
    const origin = panel.pointToWorld(ray.origin, new THREE.Vector3());
    const [ox, oy, oz] = ray.origin, [dx, dy, dz] = ray.direction;
    const ahead = panel.pointToWorld([ox + dx, oy + dy, oz + dz], new THREE.Vector3());
    return new THREE.Ray(origin, ahead.sub(origin).normalize());
  }

  /** The tracked controllers as frames for the controller actions: their rays in world coordinates. */
  private controllerFrames(): ControllerFrame[] {
    return this.xrControllerStates.filter((c) => c.active).map((c) => ({ id: c.id, hand: c.handedness, ray: c.ray && this.worldRay(c.ray), pressed: c.pressed, taps: c.taps, repressed: c.repressed, axes: c.axes }));
  }

  /** The drawn Environment for the headset photo's offscreen eyes, or nothing when the frame drew none. */
  private environmentBackdrop(): ((renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void) | undefined {
    const color = this.drawnEnvironment, panorama = this.drawnPanorama;
    if (panorama && this.environmentOwned) return (renderer, camera) => this.xrOpaqueBackground.drawPanorama(renderer, camera, panorama);
    return color && this.environmentOwned ? (renderer, camera) => this.xrOpaqueBackground.draw(renderer, camera, new THREE.Color(color)) : undefined;
  }

  /** VR is the Output intent: the switch shows VR inside AR, or a native VR session whose saved Output is VR (never the MR fallback). */
  private environmentOutputIsVr(opaqueRun: boolean): boolean {
    return this.xrOptions.passthroughBackground !== false && (opaqueRun || this.xrMode === 'immersive-vr' && this.xrInputs.mode !== 'mr');
  }

  /** Both eyes through the headset; the XR camera's parent puts the virtual panel where the mapping puts the panel. */
  private drawXr(scene: THREE.Scene, camera: AppCamera): void {
    if (camera instanceof THREE.PerspectiveCamera) this.view.syncHeadCamera(camera);
    const panel = this.view.panel;
    rigMatrix(panel.toWorld, this.xrPanel, this.xrRig.matrix);
    this.xrRig.updateMatrixWorld(true);
    // The headset's projections are in metres; the rig scales metres to scene units.
    this.xrCamera.near = camera.near / panel.scale;
    this.xrCamera.far = camera.far / panel.scale;
    const opaqueRun = this.xrOutput.switchable && this.xrMode === 'immersive-ar' && this.xrOutput.appearance === 'vr';
    const passthrough = this.xrMode === 'immersive-ar' && this.xrOptions.passthroughBackground !== false && !opaqueRun;
    const background = scene.background, clearAlpha = this.renderer.getClearAlpha();
    // MR over the room: the one colour the look clears to (coverage from Brightness and Strength), or transparent while the look is neutral.
    this.mrOwned = passthrough;
    this.xrEnvironment.beforeFrame(this.environmentOwned = !background && this.environmentOutputIsVr(opaqueRun), passthrough);
    const look = passthrough ? this.xrEnvironment.shownMr : undefined, clear = look && mrClear(look);
    if (passthrough) {
      scene.background = null;
      this.renderer.setClearAlpha(0);
    }
    const previousClipping = this.renderer.clippingPlanes, autoClear = this.renderer.autoClear;
    const crop = panelCropPlanes(panel, this.display);
    const rays = this.controllersObject.visible && this.controllersObject.showing && this.controllersObject.parent === this.controllerOverlay;
    const controllers = rays || this.controllerModelsObject?.showing;
    // A separate controller pass would cover even the last transparent group.
    const deferred: THREE.Object3D[] = [];
    if (controllers) {
      const hands = this.handsObject, cursor = this.cursorObject;
      if (hands.overScene && hands.visible && hands.parent) deferred.push(hands);
      if (cursor.visible && cursor.parent) deferred.push(cursor);
    }
    try {
      // The Environment is drawn only where VR is chosen and the app has set no background of its own; a color-less choice is the app's own clear color.
      const environment = this.environmentOwned ? this.xrEnvironment.shown : undefined;
      this.drawnEnvironment = environment;
      const panorama = this.environmentOwned ? this.xrEnvironment.shownPanorama : undefined;
      this.drawnPanorama = panorama;
      if (opaqueRun || environment || panorama) {
        this.renderer.clippingPlanes = [];
        const color = environment ? new THREE.Color(environment) : background instanceof THREE.Color ? background : this.renderer.getClearColor(new THREE.Color());
        if (panorama) this.xrOpaqueBackground.drawPanorama(this.renderer, this.xrCamera, panorama);
        else this.xrOpaqueBackground.draw(this.renderer, this.xrCamera, color);
        this.renderer.autoClear = false;
        if (background instanceof THREE.Color) scene.background = null;
      }
      // Three clears an alpha-blend session to transparent whatever the clear colour is, so the MR look clears its one colour itself, ahead of the app's pass.
      if (clear && !opaqueRun) {
        this.renderer.state.buffers.color.setClear(clear.color[0], clear.color[1], clear.color[2], clear.alpha, true);
        this.renderer.clear(true, true, true);
        this.renderer.autoClear = false;
      }
      this.renderer.clippingPlanes = crop;
      for (const object of deferred) object.visible = false;
      this.rendererTopic?.beforePass();
      this.renderer.render(scene, this.xrCamera);
      if (opaqueRun) {
        this.renderer.clippingPlanes = [];
        this.xrOpaqueBackground.seal(this.renderer, this.xrCamera);
      }
      this.rendererTopic?.pass();
      if (controllers) {
        this.renderer.autoClear = false;
        this.renderer.clippingPlanes = previousClipping;
        this.renderer.render(this.controllerOverlay, this.xrCamera);
        if (deferred.length) {
          for (const object of deferred) object.visible = true;
          this.renderer.clippingPlanes = crop;
          this.drawXrInputOverlay(scene, deferred);
        }
      }
    } finally {
      for (const object of deferred) object.visible = true;
      this.renderer.autoClear = autoClear;
      this.renderer.clippingPlanes = previousClipping;
      if (passthrough || opaqueRun) scene.background = background;
      if (passthrough) this.renderer.setClearAlpha(clearAlpha);
    }
  }

  /** Reuse the app's lighting and world matrices without reparenting hands, cursor or lights. */
  private drawXrInputOverlay(scene: THREE.Scene, deferred: THREE.Object3D[]): void {
    const layer = this.xrInputOverlay;
    layer.matrixWorldAutoUpdate = false;
    layer.fog = scene.fog;
    layer.environment = scene.environment;
    layer.environmentIntensity = scene.environmentIntensity;
    layer.environmentRotation.copy(scene.environmentRotation);
    try {
      scene.traverseVisible(object => {
        if (deferred.includes(object) || (object as THREE.Light).isLight) layer.children.push(object);
      });
      // A detached object or one under a hidden ancestor must stay hidden.
      if (deferred.some(object => layer.children.includes(object))) this.renderer.render(layer, this.xrCamera);
    } finally {
      layer.children.length = 0;
      layer.environment = layer.fog = null;
    }
  }

  /** Icon view: the canvas alone at the top left, transparent page. */
  private startIcon(size: number): void {
    const canvas = this.renderer.domElement;
    for (const el of [document.documentElement, document.body]) {
      el.style.background = 'transparent';
      el.style.margin = '0';
      el.style.overflow = 'hidden';
    }
    canvas.style.position = 'fixed';
    canvas.style.left = canvas.style.top = '0';
    canvas.style.zIndex = '2147483647';
    canvas.style.width = canvas.style.height = `${size}px`;
    this.renderer.setClearColor(0x000000, 0);
  }

  /** Builds the 3D icon's stage; in the icon studio, drag turns the object and right-drag or scroll zooms. */
  private createIconStage(create: IconFactory): void {
    this.iconStagePending = true;
    void Promise.resolve().then(create).then((object) => {
      if (this.disposed) { disposeObject(object); return; }
      const stage = new IconStage(object);
      // Own the stage while its assets load, so disposal can release it immediately.
      this.iconStage = stage;
      return stage.ready.then(() => {
        if (this.disposed) return;
        // Shown at once: the icon studio may already hold the app's frames (paused preview).
        stage.draw(this.renderer);
        if (this.icon?.interactive) this.offIconControls = iconControls(this.renderer.domElement, stage, this.icon.size, () => stage.draw(this.renderer));
      });
    }, (error: unknown) => console.error('[app-icon] createIcon failed', error)).finally(() => { this.iconStagePending = false; });
  }

  /** One square frame of the scene without its background, fog and hands, or of the 3D icon when the app has one. */
  private renderIcon(scene: THREE.Scene, camera: AppCamera): void {
    if (this.iconStagePending) {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
      return;
    }
    const stage = this.iconStage;
    const draw = stage ? () => stage.draw(this.renderer) : () => {
      const { background, fog } = scene;
      const hands = this.handsObject.visible;
      scene.background = null;
      scene.fog = null;
      this.handsObject.visible = false;
      if (camera instanceof THREE.PerspectiveCamera && camera.aspect !== 1) {
        camera.aspect = 1;
        camera.updateProjectionMatrix();
      }
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.render(scene, camera);
      scene.background = background;
      scene.fog = fog;
      this.handsObject.visible = hands;
    };
    draw();
    const icon = this.icon!;
    if (icon.interactive) {
      // The app's own serveIconCapture (custom framing) takes precedence.
      // A 3D icon holds still (no Pause) and offers Reset; the developer turns and zooms it.
      if (!iconServing()) {
        this.offIconServing = serveIconCapture(this.renderer.domElement, draw, icon.size, undefined,
          stage ? { reset: () => { stage.reset(); draw(); }, pausable: false } : {});
      }
    } else if (this.iconOptions.autoReady && !this.iconSignalled) {
      const now = performance.now();
      if (!this.iconStartedAt) this.iconStartedAt = now;
      if (now - this.iconStartedAt >= this.iconOptions.readyMs) {
        this.iconSignalled = true;
        iconReady();
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (!this.host && this.renderer.domElement?.dataset) delete this.renderer.domElement.dataset.previewVideoLayout;
    this.immersiveRun?.dispose(); this.immersiveRun = null;
    this.xrHandStream.dispose();
    this.xrEnvironment.dispose();
    this.xrOpaqueBackground.dispose();
    this.nativeRecordedInput?.dispose(); this.nativeMouse?.dispose(); this.nativeHands?.dispose();
    this.offIconControls?.(); this.offIconServing?.();
    if (this.iconStage) disposeObject(this.iconStage.scene);
    this.iconStage = null;
    this.handProfileReceiver?.close(); this.handProfileTransport?.close();
    this.meshClient?.close(); this.handsObject.disposeMeshes(); this.handShaders.dispose();
    this.correctionLoader?.close();
    this.handIngress.close();
    this.pointer?.reset();
    this.currentHands = []; this.sceneHands = [];
    this.xrControllers.detach(); this.xrControllerStates = []; this.controllerActions.reset();
    this.xrHandRayStates = []; this.handRays.reset();
    this.interaction.update([], this.metre);
    this.unbindMouse?.();
    this.view.passes?.dispose(); this.view.passes = null;
    this.scenePassGeneration++; this.view.scenePass?.dispose(); this.view.scenePass = null;
    this.mouseButtonListeners.clear();
    this.restoreContextMenu();
    this.componentPointer.clear();
    this.stopLiveCursor?.(); this.stopLiveCursor = null;
    this.stopLivePointer?.(); this.stopLivePointer = null;
    this.stopLiveRendering?.(); this.stopLiveRendering = null;
    this.managedRendering?.reporter.dispose(); this.managedRendering = null; this.renderingListeners.clear();
    this.settings.dispose();
    this.restoreCursor();
    this.disposeShell();
    disposeObject(this.cursorObject);
    disposeObject(this.handsObject);
    this.controllersObject.dispose();
    this.controllerModelsObject?.dispose();
    this.returnControl?.dispose();
    this.debugCloseButton?.dispose(); this.debugCloseButton = null;
    this.appUiLayers.clear();
    for (const restore of this.domUiLayers.values()) restore?.();
    this.domUiLayers.clear();
    this.stopLiveDebugOverlay?.(); this.stopLiveDebugOverlay = null;
    this.stopDebugShortcut?.(); this.stopDebugShortcut = null;
    this.debugOverlay?.dispose();
    this.debugOverlayCursor?.dispose(); this.debugOverlayCursor = null;
    this.resumeCover?.remove();
    this.resumeCover = null;
    this.frameTopic?.dispose();
    this.rendererTopic?.dispose();
    this.channel?.close();
    this.xrButton?.remove();
    this.handProblemNotice?.remove();
    // Final disposal is best-effort even when a retiring browser session rejects end().
    void this.exitXR().catch(() => {});
  }
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function createRuntime(renderer: THREE.WebGLRenderer, options: RuntimeOptions = {}): Runtime {
  return new Runtime(renderer, options);
}

/** Fixed-aspect view that covers a container; excess width or height is cropped, never stretched. */
export function coverViewSize(width: number, height: number, aspect: number): { width: number; height: number } {
  const w = Math.max(1, width), h = Math.max(1, height), a = Number.isFinite(aspect) && aspect > 0 ? aspect : w / h;
  return w / h > a
    ? { width: Math.ceil(w), height: Math.ceil(w / a) }
    : { width: Math.ceil(h * a), height: Math.ceil(h) };
}

/** The object is attached under a THREE.Scene (so a render can draw it). */
function inScene(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object.parent; o; o = o.parent) if ((o as THREE.Scene).isScene) return true;
  return false;
}

function isOrthographicCamera(camera: AppCamera | null): camera is THREE.OrthographicCamera {
  return !!camera && (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
}

export function pointerRayFromCamera(camera: AppCamera, u: number, v: number): THREE.Ray {
  camera.updateMatrixWorld();
  const x = u * 2 - 1, y = 1 - v * 2;
  const origin = new THREE.Vector3(x, y, -1).unproject(camera);
  const target = new THREE.Vector3(x, y, 1).unproject(camera);
  return new THREE.Ray(origin, target.sub(origin).normalize());
}

export function resizeManagedCamera(camera: AppCamera, width: number, height: number, orthographicHeight = 6): void {
  const aspect = width / Math.max(height, 1);
  if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) (camera as THREE.PerspectiveCamera).aspect = aspect;
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
    const orthographic = camera as THREE.OrthographicCamera;
    const halfHeight = orthographicHeight / 2, halfWidth = halfHeight * aspect;
    orthographic.left = -halfWidth;
    orthographic.right = halfWidth;
    orthographic.top = halfHeight;
    orthographic.bottom = -halfHeight;
  }
  camera.updateProjectionMatrix();
}

export interface AppFrame {
  timeMs: number;
  deltaSeconds: number;
  scene: THREE.Scene;
  camera: AppCamera;
  renderer: THREE.WebGLRenderer;
  runtime: Runtime;
  /** Current headset frame, or null outside an immersive SDK frame. */
  xrFrame?: XRFrame | null;
}

export interface AppOptions {
  scene?: THREE.Scene;
  /** Attach the provider-independent SDK skeleton automatically (default true). Does not gate input/interaction. */
  handVisual?: boolean;
  projection?: CameraProjection;
  camera?: ManagedCameraOptions;
  runtime?: RuntimeOptions;
  setup?: (app: AppRuntime) => void;
  frame?: (frame: AppFrame) => void;
  autoStart?: boolean;
}

/** Shared app shell: apps inject scene/UI content while the runtime owns projection, resize and frame rendering. */
export class AppRuntime {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: ManagedCamera;
  readonly runtime: Runtime;
  private readonly orthographicHeight: number | undefined;
  private frame: ((frame: AppFrame) => void) | undefined;
  private lastTimeMs: number | null = null;
  private running = false;
  private disposed = false;
  private readonly componentFrames = new Set<(frame: AppFrame) => void>();
  private readonly offView: () => void;
  private readonly offProjection: () => void;
  private readonly offPreviewProjection: () => void;
  private readonly onResize = () => this.resize();

  constructor(renderer: THREE.WebGLRenderer, options: AppOptions = {}) {
    this.renderer = renderer;
    this.scene = options.scene ?? new THREE.Scene();
    this.orthographicHeight = options.camera?.orthographicHeight;
    this.camera = createManagedCamera(options.projection ?? cameraProjectionFromBuild(), options.camera);
    this.runtime = createRuntime(renderer, options.runtime);
    this.runtime.bindMouse();
    this.scene.add(this.runtime.cursorObject);
    if (options.handVisual !== false) this.scene.add(this.runtime.handsObject);
    this.offView = this.runtime.onView(this.onResize);
    this.offProjection = this.runtime.onProjection((projection) => this.setProjection(projection));
    this.offPreviewProjection = subscribePreviewProjection((projection) => this.setProjection(projection));
    this.frame = options.frame;
    this.resize();
    options.setup?.(this);
    globalThis.addEventListener?.('resize', this.onResize);
    if (options.autoStart !== false) this.start();
  }

  get projection(): CameraProjection { return this.camera.projectionMode; }

  setProjection(projection: CameraProjection): void {
    if (projection === this.camera.projectionMode) return;
    this.camera.setProjection(projection);
    this.resize();
  }

  resize(): void {
    this.runtime.setSize();
    const { width, height } = this.runtime.viewSize();
    // Perspective rendering uses the physical panel frustum, not perspectiveFov. Match its
    // glass plane in orthographic mode rather than guessing a scene-sized zoom constant.
    this.runtime.view.panel.update(this.runtime.view.mapping, this.camera);
    const heightInScene = this.orthographicHeight ?? this.runtime.display.heightM * this.runtime.metre;
    resizeManagedCamera(this.camera, width, height, heightInScene);
  }

  setFrame(frame: ((frame: AppFrame) => void) | undefined): void {
    this.frame = frame;
  }

  /** New: optional component phase, after sampled hands and before interaction/drawing. */
  onComponentFrame(callback: (frame: AppFrame) => void): () => void {
    if (this.disposed) throw new Error('The SDK runtime is disposed');
    this.componentFrames.add(callback);
    return () => { this.componentFrames.delete(callback); };
  }

  get isRunning(): boolean { return this.running; }
  get isDisposed(): boolean { return this.disposed; }

  start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastTimeMs = null;
    this.runtime.setAnimationLoop((timeMs) => {
      if (!this.running || this.disposed) return;
      const deltaSeconds = this.lastTimeMs === null ? 0 : Math.max(0, timeMs - this.lastTimeMs) / 1000;
      this.lastTimeMs = timeMs;
      const frame: AppFrame = { timeMs, deltaSeconds, scene: this.scene, camera: this.camera, renderer: this.renderer, runtime: this.runtime,
        xrFrame: this.runtime.presenting ? this.renderer.xr.getFrame() : null };
      this.frame?.(frame);
      this.runtime.render(this.scene, this.camera, this.componentFrames.size ? () => {
        for (const callback of this.componentFrames) callback(frame);
      } : undefined);
    });
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.runtime.setAnimationLoop(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.componentFrames.clear();
    globalThis.removeEventListener?.('resize', this.onResize);
    this.offView();
    this.offProjection();
    this.offPreviewProjection();
    this.runtime.dispose();
  }
}

export function createApp(renderer: THREE.WebGLRenderer, options: AppOptions = {}): AppRuntime {
  return new AppRuntime(renderer, options);
}

