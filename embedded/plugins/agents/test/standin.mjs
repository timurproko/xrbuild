// Local stand-ins for the wire formats the plugin speaks. Bodies follow the shapes the providers document; nothing here
// reaches a real service. `rewrite(server)` sends every request, whatever its address, to the stand-in so the adapters'
// real default addresses are exercised.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import http from 'node:http';

export const GOOD_KEY = 'sk-test-DISTINCT-7f3a91c2b8e4d6';
export const OTHER_KEY = 'sk-test-REPLACEMENT-51d0c7e92ab3f8';

export async function serve(handler) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    const record = { method: req.method, path: req.url, headers: req.headers, bearer: req.headers.authorization?.replace(/^Bearer /, '') ?? null, raw, body: raw && /json/.test(req.headers['content-type'] ?? '') ? JSON.parse(raw) : null };
    requests.push(record);
    try { await handler(record, req, res); } catch (error) { res.writeHead(500).end(String(error)); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, requests, close: () => { server.closeAllConnections?.(); return new Promise(resolve => server.close(resolve)); } };
}

export const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
export const sse = (res, events) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); for (const event of events) res.write(`data: ${typeof event === 'string' ? event : JSON.stringify(event)}\n\n`); res.end(); };

export const rewrite = server => (url, init) => {
  const target = new URL(url);
  return fetch(`${server.origin}${target.pathname}${target.search}`, { ...init, headers: { ...init?.headers, 'x-original-host': target.host } });
};

/** A chat-completions server: accepts `GOOD_KEY` only. */
export function openAiServer(extra = () => false) {
  return serve((request, _req, res) => {
    if (extra(request, res)) return;
    if (request.headers.authorization !== `Bearer ${GOOD_KEY}` && request.headers.authorization !== `Bearer ${OTHER_KEY}`) {
      return json(res, 401, { error: { message: `Incorrect API key provided: ${request.headers.authorization?.slice(7)}. You can find your API key at https://platform.openai.com/account/api-keys.`, type: 'invalid_request_error', code: 'invalid_api_key' } });
    }
    if (request.method === 'GET' && request.path.endsWith('/models')) return json(res, 200, { object: 'list', data: [{ id: 'gpt-4o-mini', object: 'model', owned_by: 'openai' }, { id: 'gpt-4o', object: 'model', owned_by: 'openai' }, { id: 'gpt-image-1', object: 'model', owned_by: 'system' }] });
    if (request.path.endsWith('/chat/completions')) {
      if (request.body.stream) return sse(res, [
        { id: 'chatcmpl-1', model: 'gpt-4o-mini', choices: [{ index: 0, delta: { role: 'assistant', content: '' } }] },
        { id: 'chatcmpl-1', model: 'gpt-4o-mini', choices: [{ index: 0, delta: { content: 'Hel' } }] },
        { id: 'chatcmpl-1', model: 'gpt-4o-mini', choices: [{ index: 0, delta: { content: 'lo' } }] },
        { id: 'chatcmpl-1', model: 'gpt-4o-mini', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
        { id: 'chatcmpl-1', model: 'gpt-4o-mini', choices: [], usage: { prompt_tokens: 11, completion_tokens: 2, total_tokens: 13 } }, '[DONE]']);
      const content = request.body.response_format ? '{"title":"Moon"}' : 'Hello';
      return json(res, 200, { id: 'chatcmpl-1', object: 'chat.completion', model: 'gpt-4o-mini-2024-07-18', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 2, total_tokens: 13 } });
    }
    if (request.path.endsWith('/images/generations')) return json(res, 200, { created: 1, data: [{ b64_json: 'iVBORw0KGgo=' }], usage: { input_tokens: 5, output_tokens: 1000 } });
    json(res, 404, { error: { message: 'not found' } });
  });
}

/** A Messages server: accepts `GOOD_KEY` only. */
export function anthropicServer() {
  return serve((request, _req, res) => {
    if (request.headers['x-api-key'] !== GOOD_KEY && request.headers['x-api-key'] !== OTHER_KEY) return json(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
    if (request.path === '/v1/models') return json(res, 200, { data: [{ id: 'claude-sonnet-4-5', type: 'model' }, { id: 'claude-haiku-4-5', type: 'model' }], has_more: false });
    if (request.path === '/v1/messages') {
      if (request.body.stream) return sse(res, [
        { type: 'message_start', message: { id: 'msg_1', model: 'claude-sonnet-4-5', usage: { input_tokens: 25, output_tokens: 1 } } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi ' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'there' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }, { type: 'message_stop' }]);
      const text = request.body.output_config ? '{"title":"Moon"}' : 'Hi there';
      return json(res, 200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-4-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 25, output_tokens: 7 } });
    }
    json(res, 404, { type: 'error', error: { type: 'not_found_error', message: 'not found' } });
  });
}

/** In-memory credential backend with the three-method interface of the Windows one. */
export function fakeCredentials() {
  const map = new Map();
  return { map, get: async target => map.get(target) ?? null, set: async (target, secret) => { map.set(target, secret); }, delete: async target => { map.delete(target); } };
}

/** A folder the repository's test runner owns and removes, from the plugin API's temp helper the panel hands plugin tests. */
export async function tempFolder(scope, prefix) {
  if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
  const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
  return temporaryDirectory(scope, { prefix });
}
