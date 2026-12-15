// An app's own files (models, textures, HDRIs, sounds, fonts) live in its root `assets/` folder. The dev server serves
// it and the build ships it as `assets/` beside index.html (`@app/runtime/vite`'s `appAssets()`, or the panel after
// a build without it), so the same relative URL works in the dev server, the browser build and the desktop and headset
// packages:
//   const url = assetUrl('models/hand.glb');   // assets/models/hand.glb next to the page
export const APP_ASSETS_FOLDER = 'assets';

/**
 * The URL of `path` inside the app's `assets/` folder, against the page (or `base`). A leading `./`, `/` or `assets/`
 * is ignored; `..` is refused, so an app cannot reach outside its folder; an absolute URL passes unchanged.
 */
export function assetUrl(path: string, base?: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
  const parts = path.replaceAll('\\', '/').split('/').filter((part) => part && part !== '.');
  if (parts[0] === APP_ASSETS_FOLDER) parts.shift();
  if (!parts.length) throw new Error('assetUrl needs a file inside assets/');
  if (parts.includes('..')) throw new Error(`assetUrl: "${path}" leaves the app's assets/ folder`);
  const page = base ?? (typeof document !== 'undefined' ? document.baseURI : undefined);
  const relative = `${APP_ASSETS_FOLDER}/${parts.map(encodeURIComponent).join('/')}`;
  return page ? new URL(relative, page).href : relative;
}
