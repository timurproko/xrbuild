// The app route for AI: what a run started from the panel may ask of the AI plugin. The app's own settings (switch,
// provider, key, model, limits) decide every call; the plugin never learns which app asked beyond the id it counts tokens for.
// Prompts and answers pass through memory only: nothing here writes, logs or keeps them.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AI_KEY_OFF } from '../ui/shared/models/ai-notices.ts';
import { effectiveChatModel } from '../ui/shared/models/app-ai-choices.ts';
import { AgentsCallError, type AgentsServiceV1, type AiAvailability, type AiContentPart, type AiMessage, type AiPackagingWarning, type AppAiAvailable, type AppAiSettings } from './agents-contract.ts';
import type { AppAiConfig } from '@app/runtime';
import { HttpError, readBody } from './http.ts';

export const APP_AI_BODY_LIMIT = 12 * 1024 * 1024;
const MESSAGES_MAX = 64, PARTS_MAX = 16, TEXT_MAX = 400_000, SYSTEM_MAX = 40_000, IMAGE_BASE64_MAX = 8 * 1024 * 1024, RESULT_IMAGE_MAX = 12 * 1024 * 1024;
const MINUTE = 60_000;
const SIZES = ['1024x1024', '1536x1024', '1024x1536'];
const OFF = 'AI is off for this app';
const KEY_GONE = 'The key chosen for this app is no longer saved. Choose another key in its AI settings';

/** An installed destination is configuration, not a health probe: startup or a short outage does not make it local-only. */
export function aiPackagingWarning(settings: AppAiSettings, relayConfigured = () => true): AiPackagingWarning | null {
  if (!settings.enabled) return null;
  if ((settings.storage ?? 'this-pc') !== 'cloudflare') return 'local-storage';
  return relayConfigured() ? null : 'relay-not-configured';
}

export interface AppAiOptions {
  agents(): AgentsServiceV1 | null;
  settings(projectId: string): Promise<AppAiSettings>;
  now?(): number;
}

function parts(content: unknown): string | AiContentPart[] {
  if (typeof content === 'string') { if (content.length > TEXT_MAX) throw new HttpError(413, 'A message is too long'); return content; }
  if (!Array.isArray(content) || !content.length || content.length > PARTS_MAX) throw new HttpError(400, 'A message needs text or up to 16 parts');
  let text = 0;
  return content.map((part): AiContentPart => {
    if (part?.type === 'text' && typeof part.text === 'string') { text += part.text.length; if (text > TEXT_MAX) throw new HttpError(413, 'A message is too long'); return { type: 'text', text: part.text }; }
    if (part?.type === 'image' && typeof part.mime === 'string' && /^image\/(?:png|jpeg|webp|gif)$/.test(part.mime) && typeof part.dataBase64 === 'string' && part.dataBase64.length <= IMAGE_BASE64_MAX)
      return { type: 'image', mime: part.mime, dataBase64: part.dataBase64 };
    throw new HttpError(400, 'A message part is not valid text or a PNG, JPEG, WebP or GIF image');
  });
}
function messagesOf(value: unknown): AiMessage[] {
  if (!Array.isArray(value) || !value.length || value.length > MESSAGES_MAX) throw new HttpError(400, 'Send 1 to 64 messages');
  return value.map(item => {
    if (!item || (item.role !== 'user' && item.role !== 'assistant')) throw new HttpError(400, 'A message role must be user or assistant');
    return { role: item.role, content: parts(item.content) };
  });
}

export class AppAi {
  private readonly inflight = new Map<string, Set<AbortController>>();
  private readonly calls = new Map<string, number[]>();
  private closed = false;
  private readonly options: AppAiOptions;
  constructor(options: AppAiOptions) { this.options = options; }

  /** Cancels every provider call of an app, or of all apps. */
  abort(projectId?: string): void {
    for (const [id, set] of this.inflight) if (!projectId || id === projectId) for (const controller of set) controller.abort();
  }
  close(): void { this.closed = true; this.abort(); }

  private async resolve(projectId: string, saved?: AppAiSettings): Promise<{ settings: AppAiSettings; service: AgentsServiceV1; provider: AiAvailability['providers'][number]; model: string } | { reason: string }> {
    const settings = saved ?? await this.options.settings(projectId);
    if (!settings.enabled) return { reason: OFF };
    const service = this.options.agents();
    if (!service) return { reason: 'The AI plugin is off or unavailable.' };
    const availability = await service.availability(settings.storage ?? 'this-pc');
    if (!settings.provider) return { reason: 'Choose a provider in this app\'s AI settings' };
    if (settings.key && availability.disabledKeys?.some(key => key.provider === settings.provider && key.id === settings.key)) return { reason: AI_KEY_OFF };
    const provider = availability.providers.find(item => item.id === settings.provider);
    if (!provider) return { reason: availability.reason ?? 'The chosen provider has no working key' };
    // A chosen key that is gone is refused here, before any call: the provider's other keys may belong to other apps.
    if (settings.key && !provider.keys.some(key => key.id === settings.key)) return { reason: KEY_GONE };
    return { settings, service, provider, model: effectiveChatModel(provider, settings.key, settings.model) };
  }

  async available(projectId: string): Promise<AppAiAvailable> {
    const found = await this.resolve(projectId);
    if ('reason' in found) return { available: false, reason: found.reason, images: false };
    return { available: true, provider: found.provider.id, model: found.model, images: found.provider.canImage };
  }

  /**
   * What a package of this app carries so it can call AI with no key: the relay's address and the app id, after the relay
   * is told what the app may do. `note` says why a package has no AI, for the build log.
   */
  async relayStamp(projectId: string, platform: AppAiConfig['platform']): Promise<{ config: AppAiConfig | null; note: string }> {
    const saved = await this.options.settings(projectId);
    if (!saved.enabled) return { config: null, note: '' };
    // Existing packages/pages already have their own remote policy. Do not contact the relay for a local-only choice.
    if (aiPackagingWarning(saved) === 'local-storage') return { config: null, note: 'This app uses keys on this PC. Choose Cloudflare in its AI tab to use AI in built apps.' };
    const found = await this.resolve(projectId, saved);
    if ('reason' in found) return { config: null, note: `No AI in this package: ${found.reason.replace(/\.$/, '')}.` };
    const relay = found.service.relay, address = relay?.address();
    if (aiPackagingWarning(saved, () => !!address) || !relay || !address) return { config: null, note: 'AI is on for this app, but the relay is not set up (Plugins > AI), so this package has no AI.' };
    const app = projectId.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 63) || 'app';
    try {
      await relay.syncApp(app, { enabled: true, provider: found.provider.id, key: found.settings.key, model: found.model, imageModel: found.provider.imageModel, maxTokens: found.settings.maxTokens, callsPerMinute: found.settings.callsPerMinute });
    } catch (error) { return { config: null, note: `No AI in this package: the relay could not be updated (${(error as Error).message}).` }; }
    return { config: { relay: address, app, platform }, note: `AI: this package calls the relay as app ${app} (${found.provider.id}, ${found.model || 'default model'}).` };
  }

  private admit(projectId: string, limit: number): void {
    const now = (this.options.now ?? Date.now)(), recent = (this.calls.get(projectId) ?? []).filter(at => now - at < MINUTE);
    if (recent.length >= limit) throw new HttpError(429, `This app may make ${limit} AI call${limit === 1 ? '' : 's'} per minute; try again shortly`);
    recent.push(now); this.calls.set(projectId, recent);
  }

  /** `text` is the raw request body. Writes the whole response. */
  async handle(projectId: string, text: string, res: ServerResponse): Promise<void> {
    if (this.closed) throw new HttpError(503, 'The panel is closing');
    let request: any;
    try { request = JSON.parse(text); } catch { throw new HttpError(400, 'Invalid AI request'); }
    if (!request || typeof request !== 'object') throw new HttpError(400, 'Invalid AI request');
    if (request.op === 'available') return json(res, 200, await this.available(projectId));
    if (request.op !== 'chat' && request.op !== 'image') throw new HttpError(400, 'Unknown AI operation');
    const found = await this.resolve(projectId);
    if ('reason' in found) throw new HttpError(409, found.reason);
    const { settings, service, provider, model } = found;
    // Everything the call carries is checked before it counts against the minute.
    const chat = request.op === 'chat';
    const messages = chat ? messagesOf(request.messages) : [];
    if (chat && request.system !== undefined && (typeof request.system !== 'string' || request.system.length > SYSTEM_MAX)) throw new HttpError(400, 'The system text is invalid');
    const schema = chat ? request.jsonSchema : undefined;
    if (schema !== undefined && (!schema || typeof schema.name !== 'string' || !/^[\w-]{1,64}$/.test(schema.name) || !schema.schema || typeof schema.schema !== 'object')) throw new HttpError(400, 'The JSON schema is invalid');
    const asked = request.maxTokens;
    if (asked !== undefined && !(Number.isInteger(asked) && asked > 0)) throw new HttpError(400, 'maxTokens must be a positive whole number');
    if (!chat) {
      if (!provider.canImage) throw new HttpError(409, 'The chosen provider makes no images');
      if (typeof request.prompt !== 'string' || !request.prompt || request.prompt.length > 8000) throw new HttpError(400, 'Describe the image in 1 to 8000 characters');
      if (request.size !== undefined && !SIZES.includes(request.size)) throw new HttpError(400, 'The image size is not offered');
    }
    this.admit(projectId, settings.callsPerMinute);
    const controller = new AbortController();
    let set = this.inflight.get(projectId);
    if (!set) this.inflight.set(projectId, set = new Set());
    set.add(controller);
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      if (!chat) {
        const image = await service.image({ provider: provider.id, ...routeOf(settings), prompt: request.prompt, size: request.size, usageApp: projectId }, { signal: controller.signal });
        if (image.dataBase64.length > RESULT_IMAGE_MAX) throw new AgentsCallError('The image is too large', 502);
        return json(res, 200, image);
      }
      const call = { provider: provider.id, ...routeOf(settings), model, system: request.system, messages, jsonSchema: schema, maxTokens: Math.min(asked ?? settings.maxTokens, settings.maxTokens), usageApp: projectId };
      if (request.stream === true) {
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        try {
          const result = await service.chat(call, { signal: controller.signal, onText: piece => { if (!res.writableEnded) res.write(`${JSON.stringify({ text: piece })}\n`); } });
          res.end(`${JSON.stringify({ done: true, result })}\n`);
        } catch (error) { res.end(`${JSON.stringify({ error: failure(error, controller).message, status: failure(error, controller).status })}\n`); }
        return;
      }
      return json(res, 200, await service.chat(call, { signal: controller.signal }));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const { message, status } = failure(error, controller);
      throw new HttpError(status, message);
    } finally { set.delete(controller); if (!set.size) this.inflight.delete(projectId); }
  }
}

/** Provider default sends no key, so the plugin uses whichever key is the provider's first at the time of the call. */
const routeOf = ({ key, storage }: AppAiSettings): { storage: NonNullable<AppAiSettings['storage']>; key?: string } => ({ storage: storage ?? 'this-pc', ...(key ? { key } : {}) });

function failure(error: unknown, controller: AbortController): { message: string; status: number } {
  if (controller.signal.aborted) return { message: 'The AI call was cancelled', status: 409 };
  // The plugin cannot import core's class, so its refusals are recognised by name and shape; the plugin's service test pins that its refusals are named 'CallError' with an integer status.
  const refusal = error as { name?: unknown; status?: unknown; message?: unknown };
  if (['AgentsCallError', 'CallError'].includes(String(refusal?.name)) && typeof refusal.message === 'string' && Number.isInteger(refusal.status))
    return { message: refusal.message, status: refusal.status as number };
  return { message: 'The AI call failed', status: 502 };
}
function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** Reads the request body under the route's limit. */
export async function readAppAiBody(req: IncomingMessage): Promise<string> {
  return (await readBody(req, APP_AI_BODY_LIMIT)).toString('utf8');
}
