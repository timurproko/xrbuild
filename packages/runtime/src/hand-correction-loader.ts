import { correctionFilteringPolicy, type HandCorrectionModule, type CorrectionFilteringPolicy } from './hand-correction.ts';
import { handCorrectionModules } from './hand-correction-modules.ts';
export interface HandCorrectionDescriptor {
  version: 1; key: string; provider: string; filteringPolicy: CorrectionFilteringPolicy;
  settingsVersion: number; settings: Record<string, boolean | number | string>;
  url?: string; hash?: string; problem?: string; activation?: string;
}
export function correctionDescriptor(value: unknown): HandCorrectionDescriptor | null {
  if (value === undefined || value === null) return null;
  const d = value as HandCorrectionDescriptor;
  if (typeof d !== 'object' || Object.keys(d).some(k => !['version', 'key', 'provider', 'filteringPolicy', 'settingsVersion', 'settings', 'url', 'hash', 'problem', 'activation'].includes(k)) || d.version !== 1 || typeof d.key !== 'string' || !/^(core|(?:bundled|workspace):[\w.-]+)\/[\w.-]+$/.test(d.key)
    || typeof d.provider !== 'string' || !d.provider || d.provider.length > 256 || /[\x00-\x1f\x7f]/.test(d.provider)
    || d.activation !== undefined && (typeof d.activation !== 'string' || !/^[a-f0-9-]{36}$/.test(d.activation)) || !Number.isSafeInteger(d.settingsVersion) || d.settingsVersion < 1
    || !d.settings || Array.isArray(d.settings) || typeof d.settings !== 'object' || JSON.stringify(d.settings).length > 2048
    || Object.values(d.settings).some(v => !['boolean', 'number', 'string'].includes(typeof v) || typeof v === 'number' && !Number.isFinite(v))
    || d.problem !== undefined && (typeof d.problem !== 'string' || d.problem.length > 256)) throw new Error('Invalid correction configuration');
  correctionFilteringPolicy(d.filteringPolicy);
  if (d.url !== undefined && (typeof d.url !== 'string' || typeof d.hash !== 'string' || !/^[a-f0-9]{64}$/.test(d.hash))) throw new Error('Invalid correction artifact');
  return structuredClone(d);
}
async function boundedLoad<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Correction preparation timed out')), 3000); })]); }
  finally { clearTimeout(timer!); }
}
/** Selected trusted code only. Fetches checked bytes, imports a document-origin blob, fences late loads. */
export class HandCorrectionLoader {
  private generation = 0;
  private signature = '';
  module: HandCorrectionModule | null = null;
  problem = '';
  private readonly origin: string;
  constructor(origin: string) { this.origin = origin; }
  async load(descriptor: HandCorrectionDescriptor | null): Promise<void> {
    // Setting values do not change which module runs, so they must not reload it or drop the loaded instance.
    const signature = JSON.stringify(descriptor && { ...descriptor, settings: undefined });
    if (signature === this.signature && (this.module || this.problem)) return;
    this.signature = signature;
    const generation = ++this.generation; this.module = null; this.problem = '';
    if (!descriptor) return;
    try {
      if (descriptor.problem) throw new Error(descriptor.problem);
      let module: HandCorrectionModule;
      if (descriptor.key.startsWith('core/')) {
        const builtin = handCorrectionModules().find(m => `${m.owner}/${m.id}` === descriptor.key);
        if (!builtin) throw new Error('Correction module is missing');
        module = await boundedLoad(builtin.load());
      } else {
        const url = new URL(descriptor.url ?? '', this.origin);
        if (url.origin !== this.origin || url.username || url.password || url.search || url.hash || !/^\/api\/hands\/correction\/module\/[a-f0-9-]{36}\/[a-f0-9]{64}\.js$/.test(url.pathname)) throw new Error('Unsafe correction artifact');
        const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(3000) });
        if (!response.ok) throw new Error('Correction artifact is unavailable');
        const buffer = await response.arrayBuffer(); if (buffer.byteLength > 4 * 1024 * 1024) throw new Error('Correction artifact is oversized');
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(x => x.toString(16).padStart(2, '0')).join('');
        if (hash !== descriptor.hash) throw new Error('Correction artifact changed');
        if (generation !== this.generation) return;
        const blob = URL.createObjectURL(new Blob([buffer], { type: 'text/javascript' }));
        try { module = (await boundedLoad(import(/* @vite-ignore */ blob))).default; } finally { URL.revokeObjectURL(blob); }
      }
      if (generation !== this.generation) return;
      if (!module || typeof module.create !== 'function' || correctionFilteringPolicy(module.filteringPolicy) !== descriptor.filteringPolicy) throw new Error('Correction module policy or factory mismatch');
      this.module = module;
    } catch (error) { if (generation === this.generation) this.problem = error instanceof Error ? error.message.slice(0, 256) : 'Correction failed to load'; }
  }
  close() { this.generation++; this.signature = ''; this.module = null; this.problem = ''; }
}
