import { ENVIRONMENT_PRESETS, handProfile, prependDocumentHead, resolveEnvironment, resolvePointerLook, type EnvironmentChoice, type HandProfile, type PointerLook } from '@app/runtime/core';
export type HandPolicy = 'off' | 'native' | 'webxr';
/** What a headset build declares as input (`__APP_XR_INPUTS__`); only headset pages carry it. */
export type ControllerModelsMode = 'realistic' | 'simple' | 'off';
const CONTROLLER_MODES: readonly ControllerModelsMode[] = ['realistic', 'simple', 'off'];
export interface XrInputs { hands: boolean; controllers: boolean; handRay: boolean; controllerModels: ControllerModelsMode; mode: 'vr' | 'mr'; pointer?: PointerLook;
  /** the Color VR shows behind the app and the look MR puts over the room; each stamped for its own Output and for every live Run (which can switch between them) */
  environment?: EnvironmentChoice;
  testEnvironment?: 'color' | import('@app/runtime/core').EnvironmentPresetId;
  /** a realistic model's ray; stamped only when `false`, as the page reads an absent one as on */
  controllerRay?: boolean;
  /** A Run from the panel: Input changes while it plays, so the page always asks for hand tracking and attaches controllers */
  live?: boolean }
/** The saved Color is stamped for VR and for every live Run, the MR look for MR and for every live Run (either can switch to the other). */
function stampedEnvironment(xr: XrInputs): { environment?: EnvironmentChoice } {
  const saved = resolveEnvironment(xr.environment);
  const color = saved?.color && (xr.mode === 'vr' || xr.live) ? saved.color : undefined, mr = saved?.mr && (xr.mode === 'mr' || xr.live) ? saved.mr : undefined;
  return color || mr ? { environment: { ...(color ? { color } : {}), ...(mr ? { mr } : {}) } } : {};
}
/**
 * Bounded deployment metadata, not executable plugin code or an ABI change. Only checked output copies are stamped.
 * `xr`, for a headset build, also declares its hands, controllers and hand ray inputs and how controllers and their rays are drawn.
 */
export function handPolicyDocument(html: string, policy: HandPolicy, profile?: HandProfile, frozen = true, neutral = true, xr?: XrInputs): string {
  if (!['off', 'native', 'webxr'].includes(policy)) throw new Error('Invalid hand source policy');
  if (xr && (typeof xr.hands !== 'boolean' || typeof xr.controllers !== 'boolean' || typeof xr.handRay !== 'boolean' || !CONTROLLER_MODES.includes(xr.controllerModels) || (xr.mode !== 'vr' && xr.mode !== 'mr') || [xr.live, xr.controllerRay].some(v => v !== undefined && typeof v !== 'boolean'))) throw new Error('Invalid headset inputs');
  const clean = html.replace(/<!--(?:xrb|app)-hand-policy--><script>[\s\S]*?<\/script><!--\/(?:xrb|app)-hand-policy-->/g, '');
  const prefix = neutral ? 'APP' : 'XRB', marker = neutral ? 'app' : 'xrb';
  const metadata = profile ? `globalThis.__${prefix}_HAND_PROFILE__=${JSON.stringify(handProfile(profile))};globalThis.__${prefix}_HAND_PROFILE_FROZEN__=${frozen};` : '';
  const inputs = xr ? `globalThis.__${prefix}_XR_INPUTS__=${JSON.stringify({ hands: xr.hands, controllers: xr.controllers, handRay: xr.handRay, controllerModels: xr.controllerModels, ...(xr.controllerRay === false ? { controllerRay: false } : {}), mode: xr.mode, pointer: resolvePointerLook(xr.pointer), ...stampedEnvironment(xr), ...(xr.testEnvironment && (xr.mode === 'vr' || xr.live) && (xr.testEnvironment === 'color' || ENVIRONMENT_PRESETS.some(preset => preset.id === xr.testEnvironment)) ? { testEnvironment: xr.testEnvironment } : {}), ...(xr.live ? { live: true } : {}) })};` : '';
  const bootstrap = `<!--${marker}-hand-policy--><script>globalThis.__${prefix}_HAND_POLICY__=${JSON.stringify(policy)};${metadata}${inputs}</script><!--/${marker}-hand-policy-->`;
  return prependDocumentHead(clean, bootstrap);
}
