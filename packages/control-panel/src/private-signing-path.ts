// Machine signing identity is not app content, even if a temporary generation has a neutral filename.
// Match the private plugin storage subtree, not ordinary authored folders called "signing".
export function privateSigningPath(file: string): boolean {
  return /(?:^|\/)config\/plugins\/[^/]+\/signing(?:\/|$)/i.test(file.replaceAll('\\', '/'));
}
