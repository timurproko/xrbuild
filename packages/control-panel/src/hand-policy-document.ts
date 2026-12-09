import { handProfile, type HandProfile } from '../../runtime/src/hand-profile.ts';
export type HandPolicy = 'off' | 'native' | 'webxr';
/** What a headset build declares as input (`__APP_XR_INPUTS__`); only headset pages carry it. */
export type ControllerModelsMode = 'realistic' | 'simple' | 'off';
const CONTROLLER_MODES: readonly ControllerModelsMode[] = ['realistic', 'simple', 'off'];
export interface XrInputs { hands: boolean; controllers: boolean; handRay: boolean; controllerModels: ControllerModelsMode }
/**
 * Bounded deployment metadata, not executable plugin code or an ABI change. Only checked output copies are stamped.
 * `xr`, for a headset build, also declares its hands, controllers and hand ray inputs and how controllers are drawn.
 */
export function handPolicyDocument(html: string, policy: HandPolicy, profile?: HandProfile, frozen = true, neutral = true, xr?: XrInputs): string {
  if (!['off', 'native', 'webxr'].includes(policy)) throw new Error('Invalid hand source policy');
  if (xr && (typeof xr.hands !== 'boolean' || typeof xr.controllers !== 'boolean' || typeof xr.handRay !== 'boolean' || !CONTROLLER_MODES.includes(xr.controllerModels))) throw new Error('Invalid headset inputs');
  const clean = html.replace(/<!--(?:xrb|app)-hand-policy--><script>[\s\S]*?<\/script><!--\/(?:xrb|app)-hand-policy-->/g, '');
  const prefix = neutral ? 'APP' : 'XRB', marker = neutral ? 'app' : 'xrb';
  const metadata = profile ? `globalThis.__${prefix}_HAND_PROFILE__=${JSON.stringify(handProfile(profile))};globalThis.__${prefix}_HAND_PROFILE_FROZEN__=${frozen};` : '';
  const inputs = xr ? `globalThis.__${prefix}_XR_INPUTS__=${JSON.stringify({ hands: xr.hands, controllers: xr.controllers, handRay: xr.handRay, controllerModels: xr.controllerModels })};` : '';
  const bootstrap = `<!--${marker}-hand-policy--><script>globalThis.__${prefix}_HAND_POLICY__=${JSON.stringify(policy)};${metadata}${inputs}</script><!--/${marker}-hand-policy-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + bootstrap) : bootstrap + clean;
}
