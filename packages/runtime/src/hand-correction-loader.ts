import { correctionFilteringPolicy, type HandCorrectionModule, type CorrectionFilteringPolicy } from './hand-correction.ts';
import { handCorrectionModules } from './hand-correction-modules.ts';
export interface HandCorrectionDescriptor {
  version: 1; key: string; provider: string; filteringPolicy: CorrectionFilteringPolicy;
  settingsVersion: number; settings: Record<string, boolean | number | string>;
  url?: string; hash?: string; problem?: string; activation?: string;
}
/**
 * The correction a run is told to use: an ordered stack of skeleton layers. `key` is the layers' keys joined, which
 * is what acknowledgements are matched on. A format-1 descriptor on the wire (one layer) reads as a stack of one.
 */
export interface HandCorrectionStack { version: 2; key: string; provider: string; activation?: string; layers: HandCorrectionDescriptor[] }
export const correctionStackKey = (layers: readonly Pick<HandCorrectionDescriptor, 'key'>[]): string => layers.map(l => l.key).join('+');
export function correctionDescriptor(value: unknown): HandCorrectionStack | null {
  if (value === undefined || value === null) return null;
  const stack = value as Partial<HandCorrectionStack>;
  if (typeof stack === 'object' && stack.version === 2) {
    if (Object.keys(stack).some(k => !['version', 'key', 'provider', 'activation', 'layers'].includes(k)) || !Array.isArray(stack.layers) || !stack.layers.length || stack.layers.length > 2)
      throw new Error('Invalid correction configuration');
    const layers = stack.layers.map(l => correctionLayerDescriptor(l)!);
    if (new Set(layers.map(l => l.key)).size !== layers.length || stack.key !== correctionStackKey(layers) || stack.provider !== layers[0].provider) throw new Error('Invalid correction configuration');
    return { version: 2, key: stack.key, provider: stack.provider, ...(stack.activation === undefined ? {} : { activation: stack.activation }), layers };
  }
  const layer = correctionLayerDescriptor(value)!;
  return { version: 2, key: layer.key, provider: layer.provider, ...(layer.activation === undefined ? {} : { activation: layer.activation }), layers: [layer] };
}
export function correctionLayerDescriptor(value: unknown): HandCorrectionDescriptor | null {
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
export interface LoadedCorrectionLayer { key: string; module: HandCorrectionModule; settings: Record<string, boolean | number | string>; settingsVersion: number }
/** Selected trusted code only. Fetches checked bytes, imports a document-origin blob, fences late loads. */
export class HandCorrectionLoader {
  private generation = 0;
  private signature = '';
  /** The loaded layers in run order; empty while loading, with a problem, or with correction off. One layer that fails leaves none. */
  layers: LoadedCorrectionLayer[] = [];
  problem = '';
  private readonly origin: string;
  constructor(origin: string) { this.origin = origin; }
  /** `value` is a stack, or a format-1 descriptor of one layer. */
  async load(value: unknown): Promise<void> {
    let stack: HandCorrectionStack | null = null, invalid = false;
    try { stack = correctionDescriptor(value); } catch { invalid = true; }
    // Keeping the same module lets ingress apply settings in place without resetting the live skeleton.
    const signature = invalid ? 'invalid' : JSON.stringify(stack && { ...stack, layers: stack.layers.map(l => ({ ...l, settings: undefined })) });
    if (signature === this.signature) {
      if (stack && this.layers.length) {
        this.layers = stack.layers.map((descriptor, index) => ({ ...this.layers[index], settings: descriptor.settings }));
        return;
      }
      if (this.problem) return;
    }
    this.signature = signature;
    const generation = ++this.generation; this.layers = []; this.problem = '';
    if (invalid) { this.problem = 'Invalid correction configuration'; return; }
    if (!stack) return;
    try {
      const loaded: LoadedCorrectionLayer[] = [];
      for (const descriptor of stack.layers) {
        const module = await this.loadModule(descriptor, generation);
        if (!module || generation !== this.generation) return;
        loaded.push({ key: descriptor.key, module, settings: descriptor.settings, settingsVersion: descriptor.settingsVersion });
      }
      this.layers = loaded;
    } catch (error) { if (generation === this.generation) this.problem = error instanceof Error ? error.message.slice(0, 256) : 'Correction failed to load'; }
  }
  private async loadModule(descriptor: HandCorrectionDescriptor, generation: number): Promise<HandCorrectionModule | null> {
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
      if (generation !== this.generation) return null;
      const blob = URL.createObjectURL(new Blob([buffer], { type: 'text/javascript' }));
      try { module = (await boundedLoad(import(/* @vite-ignore */ blob))).default; } finally { URL.revokeObjectURL(blob); }
    }
    if (generation !== this.generation) return null;
    if (!module || typeof module.create !== 'function' || correctionFilteringPolicy(module.filteringPolicy) !== descriptor.filteringPolicy) throw new Error('Correction module policy or factory mismatch');
    return module;
  }
  close() { this.generation++; this.signature = ''; this.layers = []; this.problem = ''; }
}
