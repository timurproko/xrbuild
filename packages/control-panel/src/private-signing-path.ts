// Machine signing identity is not app content, even if a temporary generation has a neutral filename.
// Also skip legacy/tool-created identity filenames (for example a development keystore outside that subtree).
// Ordinary authored folders called "signing" are not excluded.
// The development identity store reserves exactly `keys/dev` (any version, index, control or entry below it); other
// `keys/` siblings keep their ordinary classification.
export function privateSigningPath(file: string): boolean {
  const normalized = file.replaceAll('\\', '/');
  return /(?:^|\/)config\/plugins\/[^/]+\/signing(?:\/|$)/i.test(normalized)
    || /(?:^|\/)keys\/dev(?:\/|$)/i.test(normalized)
    || /(?:^|\/)(?:secret\.json|[^/]*\.(?:keystore|jks))$/i.test(normalized);
}
