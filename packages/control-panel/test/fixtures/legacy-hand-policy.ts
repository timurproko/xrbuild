// Frozen hand-source policy from e619e29 (before the neutral runtime migration).
// Deliberately independent of the current runtime, modelling a retained built app.
export type HandSourcePolicy = 'off' | 'native' | 'webxr';
export function handSourcePolicy(hosted: boolean, search = '', bundled?: unknown): HandSourcePolicy {
  const query = new URLSearchParams(search).get('xrb-hand');
  const value = bundled ?? query;
  return value === 'off' || value === 'native' || value === 'webxr' ? value : hosted ? 'native' : 'webxr';
}
