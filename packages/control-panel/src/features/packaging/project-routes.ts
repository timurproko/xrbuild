import type { PackagingProjectPort } from './contracts.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { parseRunReceipt } from '../../run-operation-snapshot.ts';

export async function packagingProjectRoute(service: PackagingProjectPort, method: string, project: import('../../projects.ts').Project,
  rest: string[], req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<boolean> {
  const key = `${method} ${rest.join('/')}`;
  if (key === 'GET package/setup-status') {
    sendJson(res, 200, await service.packageSetupStatus(project));
    return true;
  }
  if (method !== 'POST' || rest.length !== 1) return false;
  if (rest[0] === 'package' || rest[0] === 'export-source') {
    const raw = await readJson<Record<string, unknown>>(req);
    const options = rest[0] === 'package' ? ['version', 'confirm'] : [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'The request must be an object');
    const unknown = Object.keys(raw).find(name => name !== 'receipt' && !options.includes(name));
    if (unknown) throw new HttpError(400, `Unsupported field ${unknown.slice(0, 40)}; the app's saved Run settings are used`);
    const admission = { ...raw, receipt: parseRunReceipt(raw.receipt) };
    const job = rest[0] === 'package'
      ? await service.packageBuild(project, admission as Parameters<PackagingProjectPort['packageBuild']>[1])
      : await service.sourceExport(project, admission);
    sendJson(res, 202, { ...job, lines: undefined });
    return true;
  }
  if (rest[0] === 'package-setup') {
    const body = await readJson<{ acceptTerms?: unknown; step?: unknown }>(req);
    if (body.acceptTerms !== undefined && typeof body.acceptTerms !== 'boolean') throw new HttpError(400, 'acceptTerms must be a boolean');
    if (body.step !== undefined && (typeof body.step !== 'string' || !/^[a-z0-9-]{1,40}$/.test(body.step))) throw new HttpError(400, 'step must be a setup step id');
    const job = await service.packageSetup(project, body.acceptTerms === true, body.step as string | undefined);
    sendJson(res, 202, { ...job, lines: undefined });
    return true;
  }
  if (rest[0] === 'render-icon') {
    const job = service.renderIcon(project);
    sendJson(res, 202, { ...job, lines: undefined });
    return true;
  }
  return false;
}
