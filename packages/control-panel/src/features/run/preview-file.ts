import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { HttpError, serveStatic } from '../../http.ts';
import { prependDocumentHead } from '@app/runtime/core';
import { headsetEndedDocument } from '@app/runtime/headset-ended';
import { headsetPreviewHead } from '../../headset-startup.ts';
import type { Panel } from '../../panel.ts';
import { effectiveProjectOutput, effectiveOutputRoot } from '../../embedded-project-output.ts';
import { assertWritablePath } from '../../project-access.ts';
import { requireProjectOutput, projectPreviewRoute } from '../../project-build.ts';
import { projectFile, projectPath } from '../../embedded-projects.ts';
import { defaultEntry, readProject, type Project } from '../../projects.ts';
import type { Manifest } from '../../projects.ts';
import { handPolicyDocument } from '../../hand-policy-document.ts';
import { controllerMappingDocument } from '../../controller-mapping-document.ts';
import { appSettingsDocument, renderingDocument, resolveAppSettings } from '@app/runtime';
import { renderForRuntime } from '../../../ui/shared/models/render-settings.ts';
import { previewNoticesDocument } from '../../preview-notices-document.ts';

/** The panel's own state the preview file serving reads, typed as the panel exposes it. */
export type PreviewFilePorts = Pick<Panel, 'headsetControllerAssets' | 'headsetPageCurrent' | 'headsetBuiltPreview' | 'testBrowserDocument'
  | 'previewHandPolicy' | 'previewHeadset' | 'previewControllerMapping' | 'previewHandProfile' | 'previewManifest' | 'webBuild' | 'jobs'>;

export interface PreviewFileScope {
  panel: PreviewFilePorts;
  method: string;
  url: URL;
  parts: string[];
  req: IncomingMessage;
  res: ServerResponse;
  core: string;
  workspace: string;
  fileCache: string;
  findProject: (id: string, scoped?: boolean) => Promise<Project>;
  usable: (p: Project) => Manifest;
}

/** /preview/[archive/]<project>/<file...>: a project's entry folder, for browser Run and the icon studio. */
export async function servePreviewFile({ panel, method, url, parts, req, res, core, workspace, fileCache, findProject, usable }: PreviewFileScope): Promise<void> {
  // /preview/[archive/]<project>/<file...>: a project's entry folder, for browser Run and the icon studio.
  if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
  const controllerAsset = panel.headsetControllerAssets(url.pathname);
  if (controllerAsset) return serveStatic(res, controllerAsset.folder, controllerAsset.file);
  const managedHeadset = url.searchParams.has('app-immersive-run');
  const ended = () => {
    res.writeHead(410, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(headsetEndedDocument());
  };
  if (managedHeadset && !panel.headsetPageCurrent(url)) return ended();
  const document = async (p: Project, entry: string) => {
    const timing = panel.headsetBuiltPreview(url)?.timing, started = performance.now();
    const file = await projectFile({ ...p, dir: entry }, 'index.html');
    const source = await fs.readFile(file, 'utf8');
    timing?.mark('read Built HTML', started);
    const stamp = performance.now(), policy = await panel.previewHandPolicy(p, url);
    const headset = panel.previewHeadset(p, url);
    let html = handPolicyDocument(source, policy, await panel.previewHandProfile(url, p), false, true, headset?.inputs);
    const controllers = headset ? headset.controllers : await panel.previewControllerMapping(p);
    if (controllers) html = controllerMappingDocument(html, controllers);
    html = renderingDocument(html, renderForRuntime(await panel.previewManifest(p, url)));
    const { appSettings, appSettingValues } = usable(p);
    html = appSettingsDocument(html, resolveAppSettings(appSettings, appSettingValues));
    if (managedHeadset && (!headset || !panel.headsetPageCurrent(url))) return ended();
    if (headset) html = prependDocumentHead(html, headsetPreviewHead());
    const body = previewNoticesDocument(html);
    timing?.mark('stamp Built HTML', stamp);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(body);
  };
  // An owned Built launch has already prepared this entry. Its document GET cannot start another build:
  // it comes from the app window, not the diagnostic session that holds capture.
  const admitted = managedHeadset ? panel.headsetBuiltPreview(url) : panel.testBrowserDocument(url);
  if (admitted) return document(admitted.project, admitted.entry);
  const decoded = parts.slice(1).map(decodeURIComponent);
  const n = /^(?:(?:bundled|workspace):)?archive$/.test(decoded[0]) ? 2 : 1;
  let p = await findProject(decoded.slice(0, n).join('/'));
  let file = parts.slice(1 + n).join('/');
  let bundledEntry: string | null = null;
  if (p.origin === 'bundled') {
    const marker = decodeURIComponent(parts[1 + n] ?? '');
    const generation = marker.startsWith('@r-') ? marker.slice(1) : undefined;
    if (generation !== undefined) {
      if (!/^r-[a-zA-Z0-9]{6}$/.test(generation)) throw new HttpError(409, 'Invalid project output generation');
      file = parts.slice(2 + n).join('/');
    }
    if (!generation && p.workingRoot) {
      const done = await panel.jobs.wait(panel.webBuild(p));
      if (done.state === 'failed') throw new HttpError(409, done.error ?? 'Project build failed');
      p = await findProject(p.id);
    }
    let output;
    const effectiveGeneration = p.workingRoot && generation ? path.join(effectiveOutputRoot(core, workspace, p), generation) : null;
    if (effectiveGeneration) assertWritablePath(core, workspace, effectiveGeneration);
    const oldGeneration = effectiveGeneration && !await fs.lstat(effectiveGeneration).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
    if (oldGeneration && p.productDir) {
      const source = await readProject(p.productDir, p.id, p.section);
      if (!source) throw new HttpError(409, 'Installed project is unavailable');
      output = await requireProjectOutput(core, workspace, { ...source, origin: 'bundled', readOnly: true, key: p.key }, generation);
    } else output = p.workingRoot ? await effectiveProjectOutput(core, workspace, p, generation) : await requireProjectOutput(core, workspace, p, generation);
    bundledEntry = output.entry;
    if (!generation && output.generation) {
      res.writeHead(302, { location: `${projectPreviewRoute(p, output)}${file}${url.search}`, 'cache-control': 'no-store' }); res.end(); return;
    }
  }
  if (p.origin !== 'bundled' && (!file || file === 'index.html')) {
    const job = panel.webBuild(p);
    const done = await panel.jobs.wait(job);
    if (done.state === 'failed') throw new HttpError(400, done.error ?? 'the app build failed');
  }
  const entry = bundledEntry ?? await projectPath(p, usable(p).entry ?? defaultEntry(usable(p).kind));
  if (p.origin === 'bundled') {
    const relative = decodeURIComponent(file || 'index.html'), owner = { ...p, dir: entry };
    const asset = await projectPath(owner, relative);
    if ((await fs.stat(asset)).isDirectory()) await projectFile(owner, `${relative}/index.html`);
  }
  if ((!file || file === 'index.html') && !url.searchParams.has('app-icon')) return document(p, entry);
  return serveStatic(res, entry, file);
}
