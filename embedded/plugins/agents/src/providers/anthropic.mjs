// Anthropic Messages wire format. Structured output uses `output_config.format`, the current replacement for forcing a tool call.
import { CallError, failure, joinUrl, send, sseData } from '../http.mjs';

const VERSION = '2023-06-01';
const part = item => item.type === 'image'
  ? { type: 'image', source: { type: 'base64', media_type: item.mime, data: item.dataBase64 } }
  : { type: 'text', text: item.text };
const headers = route => ({ 'anthropic-version': VERSION, 'content-type': 'application/json', ...(route.key ? { 'x-api-key': route.key } : {}), ...route.headers });
const base = route => route.baseUrl ?? 'https://api.anthropic.com/v1';

export const anthropic = {
  id: 'anthropic', label: 'Anthropic', group: 'API key', keyUrl: 'https://console.anthropic.com/settings/keys', keyPrefix: 'sk-ant-',
  canImage: false, defaultImageModel: '', imageModels: () => [], gatewaySlug: 'anthropic', gatewayPath: 'anthropic/v1', baseUrl: () => 'https://api.anthropic.com/v1',

  // https://platform.claude.com/docs/en/models/overview — Haiku is the fast/budget tier; Sonnet before Opus.
  chatPolicy: { chat: /^claude-/, prefer: [/(?:^|-)haiku(?:-|$)/, /(?:^|-)sonnet(?:-|$)/] },

  async listModels(route, _values, { fetch: fetchImpl, signal }) {
    const response = await send(fetchImpl, joinUrl(base(route), 'models'), { headers: headers(route), signal }, [route.key]);
    if (!response.ok) throw await failure(response, [route.key]);
    const json = await response.json().catch(() => null);
    if (!Array.isArray(json?.data)) throw new CallError('The provider did not answer like an AI service (no model list).', 502);
    return json.data.map(entry => String(entry.id)).sort();
  },

  async chat(route, _values, call, { fetch: fetchImpl, signal, onText }) {
    const stream = !!onText;
    const body = { model: call.model, max_tokens: call.maxTokens, ...(call.system ? { system: call.system } : {}),
      messages: call.messages.map(message => ({ role: message.role, content: typeof message.content === 'string' ? message.content : message.content.map(part) })),
      ...(call.jsonSchema ? { output_config: { format: { type: 'json_schema', schema: call.jsonSchema.schema } } } : {}), ...(stream ? { stream: true } : {}) };
    const response = await send(fetchImpl, joinUrl(base(route), 'messages'), { method: 'POST', headers: headers(route), body: JSON.stringify(body), signal }, [route.key]);
    if (!response.ok) throw await failure(response, [route.key]);
    let text = '', usage = { inputTokens: 0, outputTokens: 0 }, model = call.model;
    if (stream) {
      for await (const data of sseData(response)) {
        let event; try { event = JSON.parse(data); } catch { throw new CallError('The provider sent a stream this app cannot read.', 502); }
        if (event.type === 'message_start') { model = event.message?.model ?? model; usage.inputTokens = event.message?.usage?.input_tokens ?? 0; usage.outputTokens = event.message?.usage?.output_tokens ?? 0; }
        else if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') { text += event.delta.text; onText(event.delta.text); }
        else if (event.type === 'message_delta') usage.outputTokens = event.usage?.output_tokens ?? usage.outputTokens;
        else if (event.type === 'error') throw new CallError(`The provider stopped the answer: ${event.error?.type ?? 'error'}.`, 502);
      }
    } else {
      const json = await response.json().catch(() => null);
      if (!json) throw new CallError('The provider sent an answer this app cannot read.', 502);
      model = json.model ?? model;
      text = (json.content ?? []).filter(block => block.type === 'text').map(block => block.text).join('');
      usage = { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 };
    }
    let parsed;
    if (call.jsonSchema) { try { parsed = JSON.parse(text); } catch { throw new CallError('The model did not answer with the requested JSON.', 502); } }
    return { text, usage, model, ...(call.jsonSchema ? { json: parsed } : {}) };
  },

  async image() { throw new CallError('Anthropic cannot make pictures.', 400); },
};
