import path from 'node:path';

export function surfacePackageFixturePaths(root: string) {
  // These names become protected byte fingerprints when a real supplier DLL is staged.
  const userRoot = path.join(root, 'user'), generationId = 'surface-fixture-generation';
  return { app: path.join(root, 'dist'), sourceRoot: path.join(root, 'surface-fixture-source'), userRoot, generationId,
    generation: path.join(userRoot, 'plugins', 'surface', generationId) };
}
