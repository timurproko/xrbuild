import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO } from '../src/env.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { PanelExtensions } from '../src/panel-extensions.ts';

/** An owner test can exercise the real panel extension lifecycle from a disposable workspace. */
export async function extensionOwnerFixture(workspace: string, owner: string) {
  const catalog = await resolvePluginCatalog(workspace, REPO);
  return {
    createHost: () => new PanelExtensions(REPO, workspace, undefined, () => workspace),
    catalog,
    withoutOwner: { ...catalog, selected: catalog.selected.filter(entry => entry.key !== owner) },
  };
}

/** The authored icon/token reference for owner tests of standalone pages. */
export async function designSystemReference() {
  const dir = path.join(REPO, 'packages', 'control-panel', 'ui', 'design-system');
  const [icons, css] = await Promise.all(['enhancers/icons.js', 'design-system.css'].map(file => fs.readFile(path.join(dir, file), 'utf8')));
  return { icons, css };
}
