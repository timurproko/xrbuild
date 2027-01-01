import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { defaultIcon, type IconColor, type IconShape } from '@xr-build/app-icon';
import { projectFile } from './embedded-projects.ts';
import type { Project } from './projects.ts';

const drawnIcons = new Map<string, { png: Buffer; drawing: string }>();

/** The default sphere of an app without its own icon, drawn once per colour and shape, with a digest of that image. The
 *  digest names the drawing in the icon's address, so a panel that draws the sphere differently gives it a new address. */
export function defaultProjectIcon(color?: IconColor, shape?: IconShape) {
  const key = `${color ?? ''}/${shape ?? ''}`;
  let icon = drawnIcons.get(key);
  if (!icon) {
    const png = defaultIcon(256, color, shape);
    icon = { png, drawing: createHash('sha256').update(png).digest('hex').slice(0, 12) };
    drawnIcons.set(key, icon);
  }
  return icon;
}

/** Read-only source hints; discovery never prepares output or installs packages. */
export async function projectIconSource(core: string, p: Project) {
  const read = (relative: string) => projectFile(p, relative).then(file => fs.readFile(file, 'utf8'), () => null);
  const source = await read('src/icon.js');
  if (source === null) return { authored: await read('src/icon.ts') !== null, generated: false };
  const normalize = (text: string) => text.replaceAll('\r\n', '\n');
  const same = async (relative: string, actual?: string) => {
    try {
      const expected = await fs.readFile(path.join(core, 'templates/app', relative), 'utf8');
      const value = actual ?? await fs.readFile(await projectFile(p, relative), 'utf8');
      return normalize(value) === normalize(expected);
    } catch { return false; }
  };
  return { authored: true, generated: !p.manifest?.icon && await same('src/icon.js', source) && await same('src/icon-theme.js') };
}
