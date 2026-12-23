import { componentSettingsEndpoint } from './component-settings-client.ts';
import { MAX_DEBUG_OVERLAY_CARDS, validDebugWidget, validCameraOptions, type DebugOverlayConfig, type DebugOverlayLiveControls, type DebugOverlayOptions, type DebugOverlaySharedOptions } from './debug-overlay.ts';

/** Managed native launches only; packages and ordinary browser pages have no live authority. */
export function liveOverlayEndpoint(href: string, channelUrl: string): URL | null {
  const endpoint = componentSettingsEndpoint(href);
  if (!endpoint?.searchParams.has('run')) return null;
  try {
    const channel = new URL(channelUrl);
    if (channel.protocol !== 'ws:' || !['127.0.0.1', 'localhost', '[::1]'].includes(channel.hostname) || !channel.port || channel.username || channel.password) return null;
    endpoint.pathname = '/api/debug/overlay'; endpoint.searchParams.set('channel', channelUrl); return endpoint;
  } catch { return null; }
}
function validOverlayOptions(overlay: DebugOverlayOptions): boolean {
  return !!overlay && typeof overlay === 'object' && ['top', 'bottom', 'left', 'right', 'center', 'fill'].includes(overlay.position) && ['small', 'medium', 'large'].includes(overlay.size) &&
    (overlay.align === undefined || ['center','left','right'].includes(overlay.align)) && (overlay.toolbar === undefined || ['top', 'bottom'].includes(overlay.toolbar)) &&
    typeof overlay.opacity === 'number' && Number.isFinite(overlay.opacity) && overlay.opacity >= 0 && overlay.opacity <= 1;
}
function validConfig(value: unknown, endpoint: URL): value is DebugOverlayConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const config = value as DebugOverlayConfig, preset = config.preset, overlay = preset?.overlay;
  return config.module === new URL('/debug/tools/cards.mjs', endpoint).href && config.charts === new URL('/charts/index.js', endpoint).href &&
    typeof config.shortcut === 'string' && config.shortcut.length <= 80 && Array.isArray(preset?.cards) && preset.cards.length <= MAX_DEBUG_OVERLAY_CARDS && preset.cards.every(validDebugWidget) &&
    new Set(preset.cards.map(card => typeof card === 'string' ? card : card.id)).size === preset.cards.length &&
    (preset.camera === undefined || validCameraOptions(preset.camera)) && (!overlay || validOverlayOptions(overlay));
}
function validSharedOptions(value: unknown): value is DebugOverlaySharedOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const options = value as DebugOverlaySharedOptions;
  return typeof options.shortcut === 'string' && options.shortcut.length <= 80 && validOverlayOptions(options.overlay);
}

/** Per-app preset reads reuse the managed-run authority; there is no workspace or global write. */
export function liveOverlayPresets(options: {href:string;channelUrl:string;apply(config:DebugOverlayConfig):void|Promise<void>;fetch?:typeof fetch}): DebugOverlayLiveControls | null {
  const endpoint=liveOverlayEndpoint(options.href,options.channelUrl);if(!endpoint)return null;
  const request=options.fetch??globalThis.fetch, pending=new Set<AbortController>();let stopped=false, selection=0;
  const read=async(key:string,value:string)=>{
    if(stopped)throw new Error('Overlay is closed');
    const url=new URL(endpoint);url.searchParams.set(key,value);const controller=new AbortController();pending.add(controller);const timer=setTimeout(()=>controller.abort(),2000);
    try{const response=await request(url,{cache:'no-store',signal:controller.signal});if(!response.ok)throw new Error('Overlay preset is unavailable');const text=await response.text();if(stopped||text.length>65536)throw new Error('Invalid overlay response');return JSON.parse(text);}
    finally{clearTimeout(timer);pending.delete(controller);}
  };
  return {
    async list(){const data=await read('presets','1');if(!Array.isArray(data.presets)||data.presets.length>64||!data.presets.every((p:unknown)=>!!p&&typeof p==='object'&&typeof (p as {id?:unknown}).id==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test((p as {id:string}).id)&&typeof (p as {name?:unknown}).name==='string'&&(p as {name:string}).name.length<=60))throw new Error('Invalid preset list');return data.presets.map((p:{id:string;name:string})=>({id:p.id,name:p.name}));},
    async select(id){const intent=++selection,data=await read('preset',id);if(!validConfig(data.config,endpoint))throw new Error('Invalid overlay preset');if(!stopped&&intent===selection)await options.apply(structuredClone(data.config));},
    dispose(){stopped=true;for(const controller of pending)controller.abort();pending.clear();},
  };
}

/**
 * Serial bounded polling: explicit selections replace only this authenticated run's overlay, and the panel's shared
 * options reach it once each time they change.
 */
export function watchLiveOverlay(options: { href: string; channelUrl: string; apply(config: DebugOverlayConfig | null): void | Promise<void>; options?(shared: DebugOverlaySharedOptions): void | Promise<void>; fetch?: typeof fetch; intervalMs?: number }) {
  const endpoint = liveOverlayEndpoint(options.href, options.channelUrl), request = options.fetch ?? globalThis.fetch;
  let stopped = false, revision = 0, seen = false, shared = '', timer: ReturnType<typeof setTimeout> | undefined, controller: AbortController | undefined;
  const read = async () => {
    if (stopped || !endpoint) return;
    controller = new AbortController(); const timeout = setTimeout(() => controller?.abort(), 2000);
    try {
      const response = await request(endpoint, { cache: 'no-store', signal: controller.signal });
      if (response.status === 404 && seen) { stopped = true; return; }
      if (!response.ok) return;
      const text = await response.text(); if (stopped || text.length > 65536) return;
      const data = JSON.parse(text);
      if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0) return;
      seen = true;
      if (data.revision > revision && Object.hasOwn(data, 'config') && (data.config === null || validConfig(data.config, endpoint))) {
        revision = data.revision;
        await options.apply(data.config === null ? null : structuredClone(data.config));
      }
      if (stopped || !options.options || !validSharedOptions(data.options) || JSON.stringify(data.options) === shared) return;
      shared = JSON.stringify(data.options);
      await options.options(structuredClone(data.options));
    } catch { /* Keep the last valid overlay during a transient panel outage. */ }
    finally {
      clearTimeout(timeout); controller = undefined;
      if (!stopped) timer = setTimeout(() => void read(), options.intervalMs ?? 400);
    }
  };
  if (endpoint) void read();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
