// AI for apps: ai.available(), ai.chat() and ai.image(). A call goes to the panel that started the run, which holds the
// provider keys and applies the app's own AI switch and limits; an app never sees a key. A package or published page that
// was built with AI on has no panel: it carries a relay address and app id (`__APP_AI__`) and signs each call with its
// device's pass instead. Anywhere else ai.available() answers false with a reason.
import { managedSettingsEndpoint } from './component-settings-client.ts';
import { appAiConfig, createRelayChannel, type AppAiConfig, type PassStore } from './relay-client.ts';

export type AiContentPart = { type: 'text'; text: string } | { type: 'image'; mime: string; dataBase64: string };
export interface AiMessage { role: 'user' | 'assistant'; content: string | AiContentPart[] }
export interface AiAvailability { available: boolean; reason?: string; provider?: string; model?: string; images: boolean }
export interface AiUsage { inputTokens: number; outputTokens: number }
export interface AiChatOptions {
  /** Either `prompt` (one user message) or `messages`. */
  prompt?: string;
  messages?: AiMessage[];
  system?: string;
  /** Ask for JSON matching this schema; the parsed value comes back as `json`. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  /** At most the app's own "tokens per call" setting applies. */
  maxTokens?: number;
  /** Receives the answer as it arrives. */
  onText?: (text: string) => void;
  signal?: AbortSignal;
}
export interface AiChatResult { text: string; json?: unknown; usage: AiUsage; model: string }
export interface AiImageOptions { prompt: string; size?: '1024x1024' | '1536x1024' | '1024x1536'; signal?: AbortSignal }
export interface AiImageResult { mime: string; dataBase64: string; usage: AiUsage; model: string }

/** A refused or failed call. `message` is safe to show people. */
export class AiError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) { super(message); this.name = 'AiError'; this.status = status; }
}

export const AI_UNAVAILABLE_OUTSIDE_RUN = 'AI is not set up for this build. Turn on Allow AI for the app and build it again';

export function createAi(options: { href?: string; fetch?: typeof fetch; relay?: AppAiConfig | null; pass?: PassStore } = {}) {
  const href = () => options.href ?? (typeof location === 'undefined' ? '' : location.href);
  let channel: ReturnType<typeof createRelayChannel> | null = null;
  const relay = () => options.relay !== undefined ? options.relay : appAiConfig();
  const route = (): 'panel' | 'relay' | null => managedSettingsEndpoint(href(), '/api/app-ai') ? 'panel' : relay() ? 'relay' : null;
  const send = (body: unknown, signal?: AbortSignal): Promise<Response> => {
    const endpoint = managedSettingsEndpoint(href(), '/api/app-ai');
    if (!endpoint) {
      const config = relay();
      if (!config) return Promise.reject(new AiError(AI_UNAVAILABLE_OUTSIDE_RUN));
      channel ??= createRelayChannel(config, { ...(options.fetch ? { fetch: options.fetch } : {}), ...(options.pass ? { pass: options.pass } : {}) });
      return channel.call(body, signal).catch(error => { throw error instanceof AiError ? error : new AiError(signal?.aborted ? 'The AI call was cancelled' : `The AI relay could not be reached: ${(error as Error).message}`); });
    }
    // No content type: the page and the panel are different origins, and a plain body needs no preflight.
    return (options.fetch ?? globalThis.fetch)(endpoint, { method: 'POST', credentials: 'omit', signal, body: JSON.stringify(body) });
  };
  const failure = async (response: Response): Promise<AiError> => {
    let message = `The AI call failed (${response.status})`;
    try { const body = await response.json(); if (typeof body?.error === 'string') message = body.error; } catch { /* keep the status text */ }
    if (response.status === 404 && route() === 'panel') message = 'AI is unavailable: this run is no longer active';
    return new AiError(message, response.status);
  };

  async function available(): Promise<AiAvailability> {
    if (!route()) return { available: false, reason: AI_UNAVAILABLE_OUTSIDE_RUN, images: false };
    try {
      const response = await send({ op: 'available' });
      if (!response.ok) return { available: false, reason: (await failure(response)).message, images: false };
      const body = await response.json();
      return { available: body.available === true, ...(typeof body.reason === 'string' ? { reason: body.reason } : {}), ...(typeof body.provider === 'string' ? { provider: body.provider } : {}),
        ...(typeof body.model === 'string' ? { model: body.model } : {}), images: body.images === true };
    } catch (error) { return { available: false, reason: route() === 'relay' && error instanceof AiError ? error.message : 'The panel did not answer', images: false }; }
  }

  async function chat(input: AiChatOptions): Promise<AiChatResult> {
    const messages = input.messages ?? (typeof input.prompt === 'string' ? [{ role: 'user' as const, content: input.prompt }] : null);
    if (!messages) throw new AiError('ai.chat needs a prompt or messages');
    const stream = typeof input.onText === 'function';
    const response = await send({ op: 'chat', messages, system: input.system, jsonSchema: input.jsonSchema, maxTokens: input.maxTokens, stream }, input.signal).catch(error => { throw error instanceof AiError ? error : new AiError(input.signal?.aborted ? 'The AI call was cancelled' : 'The panel did not answer'); });
    if (!response.ok) throw await failure(response);
    if (!stream) return await response.json() as AiChatResult;
    if (!response.body) throw new AiError('The panel sent no stream');
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffered = '', result = null as AiChatResult | null;
    const line = (text: string) => {
      if (!text.trim()) return;
      const item = JSON.parse(text);
      if (typeof item.text === 'string') input.onText!(item.text);
      else if (item.done === true) result = item.result;
      else if (typeof item.error === 'string') throw new AiError(item.error, typeof item.status === 'number' ? item.status : 502);
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffered += decoder.decode(value, { stream: true });
        let at: number;
        while ((at = buffered.indexOf('\n')) >= 0) { line(buffered.slice(0, at)); buffered = buffered.slice(at + 1); }
      }
      line(buffered + decoder.decode());
    } catch (error) {
      if (error instanceof AiError) throw error;
      throw new AiError(input.signal?.aborted ? 'The AI call was cancelled' : 'The AI answer was cut off');
    }
    if (!result) throw new AiError('The AI answer was cut off');
    return result;
  }

  async function image(input: AiImageOptions): Promise<AiImageResult> {
    const response = await send({ op: 'image', prompt: input.prompt, size: input.size }, input.signal).catch(error => { throw error instanceof AiError ? error : new AiError(input.signal?.aborted ? 'The AI call was cancelled' : 'The panel did not answer'); });
    if (!response.ok) throw await failure(response);
    return await response.json() as AiImageResult;
  }
  return { available, chat, image };
}

/** The AI of the page this runs in. */
export const ai = createAi();
