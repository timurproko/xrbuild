// One adapter for every server that speaks the chat-completions wire format. Differences between such providers are
// data (base address, token parameter, image support), not branches.
import { CallError, failure, joinUrl, send, sseData } from '../http.mjs';

const part = item => item.type === 'image'
  ? { type: 'image_url', image_url: { url: `data:${item.mime};base64,${item.dataBase64}` } }
  : { type: 'text', text: item.text };
const wireMessages = call => [
  ...(call.system ? [{ role: 'system', content: call.system }] : []),
  ...call.messages.map(message => ({ role: message.role, content: typeof message.content === 'string' ? message.content : message.content.map(part) })),
];
const authHeaders = route => ({ ...(route.key ? { authorization: `Bearer ${route.key}` } : {}), ...route.headers });
const jsonHeaders = route => ({ 'content-type': 'application/json', ...authHeaders(route) });

function parseJson(text) {
  try { return JSON.parse(text); } catch { throw new CallError('The model did not answer with the requested JSON.', 502); }
}

/** `spec`: { id, label, keyUrl, keyPrefix, baseUrl, gatewaySlug, gatewayPath, tokenParam, imageModel, imageResponseFormat, fields, canImage } */
export function openAiCompatible(spec) {
  const baseOf = (route, values) => route.baseUrl ?? spec.baseUrl ?? String(values?.baseUrl ?? '').trim();
  return {
    id: spec.id, label: spec.label, group: 'API key', keyUrl: spec.keyUrl, keyPrefix: spec.keyPrefix,
    canImage: !!spec.canImage, fields: spec.fields, defaultImageModel: spec.imageModel ?? '',
    gatewaySlug: spec.gatewaySlug ?? null,
    /** Appended to the gateway root in place of the provider's own base address. */
    gatewayPath: spec.gatewayPath ?? null,
    baseUrl: values => spec.baseUrl ?? String(values?.baseUrl ?? '').trim(),

    async listModels(route, values, { fetch: fetchImpl, signal }) {
      const base = baseOf(route, values);
      if (!base) throw new CallError('Enter the server address first.', 400);
      const response = await send(fetchImpl, joinUrl(base, 'models'), { headers: authHeaders(route), signal }, [route.key]);
      if (!response.ok) throw await failure(response, [route.key]);
      const json = await response.json().catch(() => null);
      const list = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : null;
      if (!list) throw new CallError('The server did not answer like an AI service (no model list).', 502);
      return list.map(entry => String(entry.id ?? entry.name ?? '').replace(/^models\//, '')).filter(Boolean).sort();
    },

    async chat(route, values, call, { fetch: fetchImpl, signal, onText }) {
      const stream = !!onText;
      const body = { model: call.model, messages: wireMessages(call), [spec.tokenParam ?? 'max_tokens']: call.maxTokens,
        ...(call.jsonSchema ? { response_format: { type: 'json_schema', json_schema: { name: call.jsonSchema.name, schema: call.jsonSchema.schema, strict: true } } } : {}),
        ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}) };
      const response = await send(fetchImpl, joinUrl(baseOf(route, values), 'chat/completions'), { method: 'POST', headers: jsonHeaders(route), body: JSON.stringify(body), signal }, [route.key]);
      if (!response.ok) throw await failure(response, [route.key]);
      let text = '', usage = { inputTokens: 0, outputTokens: 0 }, model = call.model;
      const take = json => {
        model = json.model ?? model;
        if (json.usage) usage = { inputTokens: json.usage.prompt_tokens ?? 0, outputTokens: json.usage.completion_tokens ?? 0 };
      };
      if (stream) {
        for await (const data of sseData(response)) {
          if (data === '[DONE]') break;
          let json; try { json = JSON.parse(data); } catch { throw new CallError('The provider sent a stream this app cannot read.', 502); }
          take(json);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) { text += delta; onText(delta); }
        }
      } else {
        const json = await response.json().catch(() => null);
        if (!json) throw new CallError('The provider sent an answer this app cannot read.', 502);
        take(json);
        text = json.choices?.[0]?.message?.content ?? '';
      }
      return { text, usage, model, ...(call.jsonSchema ? { json: parseJson(text) } : {}) };
    },

    async image(route, values, call, { fetch: fetchImpl, signal }) {
      if (!spec.canImage) throw new CallError(`${spec.label} cannot make pictures.`, 400);
      const body = { model: call.model, prompt: call.prompt, n: 1, ...(call.size ? { size: call.size } : {}), ...(spec.imageResponseFormat ? { response_format: 'b64_json' } : {}) };
      const response = await send(fetchImpl, joinUrl(baseOf(route, values), 'images/generations'), { method: 'POST', headers: jsonHeaders(route), body: JSON.stringify(body), signal }, [route.key]);
      if (!response.ok) throw await failure(response, [route.key]);
      const json = await response.json().catch(() => null), data = json?.data?.[0]?.b64_json;
      if (!data) throw new CallError('The provider did not return a picture.', 502);
      const usage = { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 };
      return { mime: json.output_format ? `image/${json.output_format}` : 'image/png', dataBase64: data, usage, model: call.model };
    },
  };
}
