// An app's browser build: the build script, the shipped assets, the favicon finalization and the receipt that says the output is current.
// RebuildService owns it; publishing, packaging and a headset Run reach it through that service.
import fs from 'node:fs/promises';
import path from 'node:path';
import { APP_FAVICON_FILE, finalizeBrowserBuild } from '../../browser-build.ts';
import { collectBuildInputs, localDependencyFingerprint, type BuildInputs } from '../../build-inputs.ts';
import { copyMissingAppAssets } from '../../app-assets.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';
import { effectiveInputFingerprint, markEffectiveBuildFailed, publishEffectiveOutput } from '../../embedded-project-output.ts';
import { prepareEmbeddedDependencies, runEmbeddedProjectScript } from '../../embedded-project-state.ts';
import { trackSourceFinalization } from '../../embedded-source-refresh.ts';
import { log } from '../../env.ts';
import { HttpError } from '../../http.ts';
import type { Job, JobContext } from '../../jobs.ts';
import { assertEditableProject, assertWritablePath } from '../../project-access.ts';
import { projectIconSource } from '../../project-icons.ts';
import { isArchivedId, projectManifest, readProject, type Manifest, type Project } from '../../projects.ts';
import { verifyBuildReceipt, writeBuildReceipt } from '../../publication.ts';
import type { RebuildPort } from './contracts.ts';

/** What the browser build reads from the panel and from the rebuild service that owns it. */
export type BrowserBuildPort = Pick<RebuildPort, 'paths' | 'editableManifest' | 'entryOf' | 'writableRoot' | 'appRunning' | 'ensureInstalled' | 'appEnv' | 'prepareProject' | 'waitForJob'> & {
  ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext): Promise<void>;
  webBuild(p: Project): Job;
};

export class BrowserBuild {
  private readonly port: BrowserBuildPort;

  constructor(port: BrowserBuildPort) { this.port = port; }

  async finalizeBrowserOutput(p: Project, m: Manifest, checkOnly = false): Promise<boolean> {
    const { repo, projects } = this.port.paths();
    this.port.editableManifest(p);
    for (const name of ['index.html', APP_FAVICON_FILE]) assertWritablePath(repo, this.port.writableRoot(p), path.join(this.port.entryOf(p, m), name));
    const finalize = () => finalizeBrowserBuild(this.port.entryOf(p, m), {
      file: m.icon ? path.resolve(p.dir, m.icon) : undefined,
      color: m.iconColor,
      shape: m.iconShape,
      description: m.description,
    }, { checkOnly });
    return (await (checkOnly ? finalize() : trackSourceFinalization(repo, projects, p, finalize))).changed;
  }

  /** The app's assets/ folder ships in its build: copies what a Vite config without `appAssets()` left out (app-assets.ts). */
  private async shipAppAssets(p: Project, m: Manifest, ctx: JobContext): Promise<void> {
    if (p.workingRoot) return;  // core projects build with appAssets()
    const { repo } = this.port.paths();
    const output = this.port.entryOf(p, m);
    const copied = await copyMissingAppAssets(p.dir, output, (file) => assertWritablePath(repo, this.port.writableRoot(p), file));
    if (copied.length) ctx.line(`Copied ${copied.length} file${copied.length === 1 ? '' : 's'} from assets/ into the build. Add appAssets() from '@app/runtime/vite' to vite.config.js so the dev server serves them too.`);
  }

  /** `refresh`: install even when the package graph is unchanged, as after a refreshed core copy. */
  private async executeBrowserBuild(p: Project, m: Manifest, ctx: JobContext, refresh = false, unfrozen = false): Promise<void> {
    const { repo, projects } = this.port.paths();
    const script = m.scripts?.build;
    if (!script) throw new Error(`${p.id} has no build script`);
    if (p.workingRoot) await prepareEmbeddedDependencies(repo, projects, p, ctx);
    else {
      // pnpm copies `file:` dependencies (an app's runtime and libraries) at install time, so an install is also due when
      // their content changed since the last one; the package graph stamp cannot see that.
      const local = await localDependencyFingerprint(p.dir), stamp = path.join(p.dir, 'node_modules', '.xrb-local-dependencies');
      const installed = await fs.readFile(stamp, 'utf8').then(text => text.trim(), () => null);
      await this.port.ensureInstalled(ctx, refresh || local !== installed, unfrozen);
      await fs.mkdir(path.dirname(stamp), { recursive: true }); await fs.writeFile(stamp, `${local}\n`);
    }
    // Corepack ships with Node and provides the workspace's pinned pnpm version without requiring
    // a global pnpm command. It runs through cmd.exe; script names are plain names (manifest rules).
    if (p.workingRoot) await runEmbeddedProjectScript(repo, projects, p, ctx, script);
    else await ctx.run('cmd.exe', ['/d', '/s', '/c', `corepack pnpm run ${script}`], { cwd: p.dir, env: { ...process.env, ...this.port.appEnv() } });
    await this.shipAppAssets(p, m, ctx);
    if (await this.finalizeBrowserOutput(p, m)) ctx.line('Applied the project icon as the browser favicon.');
  }

  /** The fingerprint of what this app's build is made from (build-inputs.ts), for the receipt and its check. */
  buildInputsOf(p: Project, m: Manifest): Promise<BuildInputs> {
    const { workspace, projects } = this.port.paths();
    const ignoreFrom = [p.dir], relative = path.relative(workspace, p.dir);
    if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
      let folder = p.dir;
      for (let i = 0; i < relative.split(path.sep).length; i++) { folder = path.dirname(folder); ignoreFrom.unshift(folder); }
    }
    return collectBuildInputs({ dir: p.dir, manifest: m as unknown as Record<string, unknown>, manifestFile: projectManifest(p), entry: this.port.entryOf(p, m), ignoreFrom,
      packageFiles: [path.join(projects, 'package.json'), path.join(projects, 'pnpm-workspace.yaml')] });
  }

  async recordBrowserBuild(p: Project, entry: string, inputs: BuildInputs): Promise<void> {
    const { repo, workspace } = this.port.paths();
    const file = path.join(workspace, '.xrb', 'state', 'builds', `${p.id.replace(/[^a-zA-Z0-9_.-]/g, '_')}.json`);
    assertWritablePath(repo, workspace, file);
    await writeBuildReceipt(workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs);
    if (p.workingRoot) await publishEffectiveOutput(repo, workspace, p);
  }

  async checkEffectiveManifest(p: Project): Promise<void> {
    if (!p.workingRoot) return;
    const { repo, projects } = this.port.paths();
    assertEditableProject(repo, projects, p);
    const current = await readProject(p.dir, p.id, p.section);
    if (!current || current.manifestMtimeMs !== p.manifestMtimeMs || JSON.stringify(current.manifest) !== JSON.stringify(p.manifest)) throw new HttpError(409, 'Project settings changed before Build');
  }

  async rebuildBrowserOutput(p: Project, m: Manifest, ctx: JobContext, install: { unfrozen?: boolean; refresh?: boolean } = {}): Promise<void> {
    const { repo, workspace } = this.port.paths();
    await this.checkEffectiveManifest(p);
    const before = p.workingRoot ? await effectiveInputFingerprint(repo, p) : null;
    // Taken before the build, so an edit made while it runs leaves the receipt behind the files and the app out of date.
    const inputs = await this.buildInputsOf(p, m);
    if (p.workingRoot) await markEffectiveBuildFailed(repo, workspace, p);
    await this.clearDevDependencyCache(p, ctx);
    await this.executeBrowserBuild(p, m, ctx, install.refresh ?? false, install.unfrozen ?? false);
    if (before && before !== await effectiveInputFingerprint(repo, p)) throw new HttpError(409, 'Project source changed during Build; try again');
    const entry = this.port.entryOf(p, m);
    if (p.workingRoot) {
      const currentMtimeMs = (await fs.stat(path.join(p.dir, projectManifest(p)))).mtimeMs;
      if (currentMtimeMs !== p.manifestMtimeMs) throw new Error('Project settings changed during Build. Review them and try again.');
    } else {
      const current = await readProject(p.dir, p.id, p.section);
      const now = await this.buildInputsOf(p, current?.manifest ?? m);
      if (JSON.stringify(now.manifest) !== JSON.stringify(inputs.manifest)) throw new Error('Project settings changed during Build. Review them and try again.');
    }
    await this.recordBrowserBuild(p, entry, inputs);
    await verifyBuildReceipt(workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs);
  }

  /**
   * Vite pre-bundles an app's dependencies once into node_modules/.vite and does not watch them, so a changed local
   * dependency (a vendored runtime or library) would keep serving old code in the dev server. Rebuild clears it; Vite
   * recreates it on the next dev start. Left alone while this app's dev server is running.
   */
  private async clearDevDependencyCache(p: Project, ctx: JobContext): Promise<void> {
    const { repo, workspace } = this.port.paths();
    if (this.port.appRunning(p.id)) return;
    const cache = path.join(p.dir, 'node_modules', '.vite');
    if (!await fs.access(cache).then(() => true, () => false)) return;
    assertWritablePath(repo, p.readOnly ? workspace : this.port.writableRoot(p), cache);
    await fs.rm(cache, { recursive: true, force: true });
    ctx.line('Cleared the dev server\'s dependency cache; the next dev start uses the current dependencies.');
  }

  /** Only an explicit catalog launch may prepare other apps; catalog GETs stay read-only. */
  async prepareCatalogIcons(p: Project, ctx?: JobContext): Promise<void> {
    if (!p.manifest?.catalog) return;
    const { repo, workspace, projects } = this.port.paths();
    const catalog = await discoverProjectCatalog(repo, workspace, projects);
    for (const { project } of catalog.projects) {
      if (project.id === p.id || isArchivedId(project.id) || project.manifest?.kind !== 'app' || !project.manifest.scripts?.build) continue;
      const icon = await projectIconSource(repo, project);
      if (!icon.authored || icon.generated) continue;
      // Jobs expose cold preparation in Activity; the managed build lane deduplicates current output.
      if (ctx) {
        try {
          const effective = await this.port.prepareProject(project);
          await this.port.ensureBrowserBuild(effective, this.port.editableManifest(effective), ctx);
        } catch (error) {
          // Other catalog entries are best-effort, just like their standalone icon jobs.
          const warning = `Library icon unavailable for ${project.id}: ${(error as Error).message}`;
          ctx.line(warning); log(`[panel] ${warning}`);
        }
      } else {
        const done = await this.port.waitForJob(this.port.webBuild(project));
        if (done.state === 'failed') log(`[panel] Library icon unavailable for ${project.id}: ${done.error}`);
      }
    }
  }
}
