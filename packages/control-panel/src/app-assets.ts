// The app's own files live in its root `assets/` folder and ship as `<output>/assets/`, beside index.html. Apps built
// with `appAssets()` from `@app/runtime/vite` emit them themselves; for an app whose Vite config predates it, the panel
// copies what the build left out, so the browser build and the desktop and headset packages still hold every file.
// Dotfiles and Markdown notes stay in the source, as in the plugin.
import fs from 'node:fs/promises';
import path from 'node:path';

export const APP_ASSETS_FOLDER = 'assets';
const ships = (name: string) => !name.startsWith('.') && !/\.md$/i.test(name);

async function list(dir: string, relative = ''): Promise<string[]> {
  let entries;
  try { entries = await fs.readdir(path.join(dir, relative), { withFileTypes: true }); } catch { return []; }
  const out: string[] = [];
  for (const entry of entries) {
    if (!ships(entry.name) || entry.isSymbolicLink()) continue;
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await list(dir, next)); else if (entry.isFile()) out.push(next);
  }
  return out.sort();
}

/** The shipped files of the app's `assets/` folder, forward-slash paths relative to it. */
export const appAssetFiles = (appDir: string) => list(path.join(appDir, APP_ASSETS_FOLDER));

/**
 * Copies each shipped file of `<appDir>/assets/` that the build at `outputDir` does not hold into `<outputDir>/assets/`.
 * `allow(file)` must accept every destination (the caller's writable-path check). Returns the copied paths.
 */
export async function copyMissingAppAssets(appDir: string, outputDir: string, allow: (file: string) => void = () => {}): Promise<string[]> {
  const copied: string[] = [];
  for (const relative of await appAssetFiles(appDir)) {
    const target = path.join(outputDir, APP_ASSETS_FOLDER, ...relative.split('/'));
    try { await fs.access(target); continue; } catch { /* missing: copy it */ }
    allow(target);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(appDir, APP_ASSETS_FOLDER, ...relative.split('/')), target);
    copied.push(relative);
  }
  return copied;
}
