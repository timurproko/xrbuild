import { handProfile, type HandProfile } from '../../runtime/src/hand-profile.ts';
export type HandPolicy = 'off' | 'native' | 'webxr';
/** Bounded deployment metadata, not executable plugin code or an ABI change. Only checked output copies are stamped. */
export function handPolicyDocument(html: string, policy: HandPolicy, profile?: HandProfile, frozen = true, neutral = false): string {
  if (!['off', 'native', 'webxr'].includes(policy)) throw new Error('Invalid hand source policy');
  const clean = html.replace(/<!--(?:xrb|app)-hand-policy--><script>[\s\S]*?<\/script><!--\/(?:xrb|app)-hand-policy-->/g, '');
  const prefix = neutral ? 'APP' : 'XRB', marker = neutral ? 'app' : 'xrb';
  const metadata = profile ? `globalThis.__${prefix}_HAND_PROFILE__=${JSON.stringify(handProfile(profile))};globalThis.__${prefix}_HAND_PROFILE_FROZEN__=${frozen};` : '';
  const bootstrap = `<!--${marker}-hand-policy--><script>globalThis.__${prefix}_HAND_POLICY__=${JSON.stringify(policy)};${metadata}</script><!--/${marker}-hand-policy-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + bootstrap) : bootstrap + clean;
}
