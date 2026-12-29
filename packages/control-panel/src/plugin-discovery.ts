import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { catalogFromGeneration, pluginDeclarationDir, resolvePluginCatalog, pluginEnabled, pluginPackageDirs, containedPath, type PluginCatalog } from './extension-catalog.ts';
import { pluginPrefsRevision } from './plugin-manager.ts';
import { metadataText } from './embedded-inputs.ts';
import { embeddedServiceRuntime, ServiceRebuildRequired, type ServiceReadiness } from './service-artifacts.ts';

/**
 * What a plugin package's direct dependencies resolve to in its own node_modules: missing, or where the installed
 * entry points (a package manager's link moves when the version changes). An install after the panel loaded the
 * plugin changes this, so the panel asks for a restart: a module that failed to import, or loaded an older
 * dependency, stays cached until then.
 */
async function installedDependencies(dir: string, pkg: any): Promise<string> {
  const names = [...new Set([pkg.dependencies, pkg.optionalDependencies, pkg.devDependencies].flatMap(deps => deps && typeof deps === 'object' ? Object.keys(deps) : []))].sort();
  const state: string[] = [];
  for (const name of names) {
    const entry = path.join(dir, 'node_modules', ...name.split('/'));
    const stat = await fs.lstat(entry).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; });
    state.push(`${name}=${!stat ? 'missing' : stat.isSymbolicLink() ? `link:${await fs.readlink(entry)}` : `${stat.ino}:${stat.mtimeMs}`}`);
  }
  return state.join('|');
}

export interface DiscoverySnapshot { revision: string; code: Map<string, string>; roots: string[]; problem: string | null; problemCode?: 'rebuild-required'; /** Listed from the last good copy while components await a rebuild: no problem, but Build and Publish wait. */ outdated?: true; /** The copy being listed while components are out of date. */ runtime?: string; catalog?: PluginCatalog }
export async function pluginDiscoverySnapshot(core: string, workspace: string, stage: (name: string) => void = () => {}, readiness?: Promise<ServiceReadiness>): Promise<DiscoverySnapshot> {
  stage('catalog');
  let catalog = await resolvePluginCatalog(workspace, core, true);
  const hash = createHash('sha256'), code = new Map<string, string>();
  stage('declarations');
  let needsRuntime = false;
  for (const plugin of catalog.plugins) {
    for (const dir of await pluginPackageDirs(plugin)) {
      const file = await containedPath(plugin.sourceRoot, path.relative(plugin.sourceRoot, path.join(dir, 'package.json')).split(path.sep).join('/')).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
      if (!file) continue;
      // A bundled declaration the sources can no longer supply (oversized, unreadable) is not a reason to list nothing: the verified copy answers for it.
      const text = await metadataText(file).catch(error => { if (plugin.origin === 'bundled') return null; throw error; });
      if (text === null) { needsRuntime = true; continue; }
      if (plugin.origin === 'bundled' && catalog.selected.some(item => item.key === plugin.key) && pluginEnabled(plugin, catalog.prefs)) {
        let pkg: any; try { pkg = JSON.parse(text); } catch { continue; }
        needsRuntime ||= !!(pkg.xrBuild?.packager || pkg.xrBuild?.publisher || pkg.xrBuild?.publishers);
      }
    }
    if (catalog.selected.some(item => item.key === plugin.key) && pluginEnabled(plugin, catalog.prefs)
      && (plugin.origin === 'bundled' && plugin.meta.panelTools?.length || Object.values(plugin.meta.references ?? {}).some(reference => reference.plugin.startsWith('bundled:')))) needsRuntime = true;
  }
  stage('runtime lookup');
  let runtime: string | null = null, problem: string | null = null, outdated: true | undefined, problemCode: DiscoverySnapshot['problemCode'];
  if (needsRuntime) {
    // Out of date alone is no problem: the last complete generation keeps the plugins listed until its replacement is ready.
    try { const used = await embeddedServiceRuntime(core, workspace, readiness, { stale: 'allow' }); runtime = used.root; outdated = used.outdated; hash.update(runtime ?? 'packaged'); }
    catch (error) {
      problem = (error as Error).message;
      if (error instanceof ServiceRebuildRequired) problemCode = error.code;
      hash.update(`unavailable:${problem}`);
    }
  }
  // Sources that no longer declare a service must not hide the copy that still has it: look for an out-of-date copy anyway.
  if (!needsRuntime && catalog.plugins.some(plugin => plugin.origin === 'bundled')) {
    const peek = await embeddedServiceRuntime(core, workspace, readiness, { stale: 'allow' }).catch(() => null);
    if (peek?.outdated && peek.root) { runtime = peek.root; outdated = true; hash.update(runtime); }
  }
  // Bundled plugins are listed and loaded from the one copy found above: metadata, declarations and code never come from different builds.
  if (runtime) catalog = await catalogFromGeneration(catalog, runtime, core, workspace);
  hash.update(await pluginPrefsRevision(workspace)); hash.update(JSON.stringify(catalog.problems));
  for (const plugin of catalog.plugins) {
    hash.update(JSON.stringify([plugin.key, plugin.sourceRoot, plugin.meta]));
    for (const dir of await pluginPackageDirs(plugin)) {
      const file = await containedPath(pluginDeclarationDir(plugin, dir), 'package.json').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
      if (file) hash.update(await metadataText(file));
    }
  }
  stage('source scan');
  const roots: string[] = [];
  const omit = new Set(['.git', '.xrbuild', '.artifacts', 'node_modules', 'bin', 'build', 'builds', 'third_party', 'logs', 'recordings', 'screenshots']);
  for (const plugin of catalog.selected.filter(plugin => pluginEnabled(plugin, catalog.prefs))) {
    const root = plugin.origin === 'bundled' && runtime ? path.join(runtime, path.relative(plugin.workspaceRoot, plugin.sourceRoot)) : plugin.sourceRoot;
    roots.push(root);
    const visit = async (dir: string) => {
      for (const entry of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (omit.has(entry.name.toLowerCase())) continue;
        const file = path.join(dir, entry.name), stat = await fs.lstat(file);
        if (stat.isSymbolicLink()) throw new Error('Plugin discovery source contains a symbolic link or junction');
        if (stat.isDirectory()) await visit(file);
        else if (stat.isFile() && (/\.(?:mjs|js|cjs|ts)$/.test(entry.name) || ['xrb-plugin.json', 'package.json'].includes(entry.name))) {
          if (stat.nlink !== 1) throw new Error('Plugin discovery source contains a hard link');
          const stamp = `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
          if (entry.name === 'package.json') {
            try {
              const pkg = JSON.parse(await metadataText(file));
              code.set(`${file}\0dependencies`, JSON.stringify([pkg.type, pkg.dependencies, pkg.devDependencies, pkg.optionalDependencies, pkg.imports, pkg.exports]));
              const installed = await installedDependencies(dir, pkg);
              code.set(`${file}\0installed`, installed); hash.update(`${file}\0installed\0${installed}\0`);
            } catch { /* Discovery reports malformed declarations. */ }
          } else if (entry.name !== 'xrb-plugin.json') code.set(file, stamp);
          hash.update(`${file}\0${stamp}\0`);
        }
      }
    };
    await visit(root);
  }
  stage('configuration');
  // Services are created from the user's plugin configuration: an edit outside Settings must refresh them too
  // (this is configuration, not code, so it never requires a restart).
  for (const plugin of catalog.selected.filter(plugin => pluginEnabled(plugin, catalog.prefs) && plugin.meta.config?.length)) {
    const file = path.join(workspace, 'config', 'plugins', plugin.id, 'config.json');
    const stamp = await fs.lstat(file).then(stat => `${stat.ino}:${stat.size}:${stat.mtimeMs}`, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return 'absent'; throw error; });
    hash.update(`config\0${plugin.key}\0${stamp}\0`);
  }
  return { revision: hash.digest('hex'), code, roots, problem, problemCode, outdated, ...(outdated && runtime ? { runtime } : {}), catalog: { ...catalog, selected: catalog.selected.filter(plugin => pluginEnabled(plugin, catalog.prefs)) } };
}
