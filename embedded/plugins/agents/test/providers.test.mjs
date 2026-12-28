// Intent: the captain's brief - each provider adapter tests a key, lists models, chats (text, JSON schema, input images,
// streaming) and makes images where offered; errors never echo a key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { providerAdapters } from '../src/providers/index.mjs';
import { CallError } from '../src/http.mjs';
import { anthropicServer, GOOD_KEY, openAiServer, rewrite, serve, json } from './standin.mjs';

const hello = { model: 'gpt-4o-mini', maxTokens: 64, messages: [{ role: 'user', content: 'Say hello' }], system: 'Be brief.' };
const withServer = async (make, body) => { const server = await make(); try { await body(server, { fetch: rewrite(server), signal: AbortSignal.timeout(5000) }); } finally { await server.close(); } };

test('OpenAI lists models with a bearer key at its documented address', () => withServer(openAiServer, async (server, options) => {
  const models = await providerAdapters.get('openai').listModels({ key: GOOD_KEY, headers: {} }, {}, options);
  assert.deepEqual(models, ['gpt-4o-mini', 'gpt-4o', 'gpt-image-1'], 'adapters preserve the provider’s model order');
  assert.equal(server.requests[0].path, '/v1/models');
  assert.equal(server.requests[0].headers['x-original-host'], 'api.openai.com');
  assert.equal(server.requests[0].headers.authorization, `Bearer ${GOOD_KEY}`);
}));

test('a rejected key says 401 and never repeats the key the provider echoed', () => withServer(openAiServer, async (_server, options) => {
  const bad = 'sk-test-WRONG-0123456789abcdef';
  await assert.rejects(providerAdapters.get('openai').listModels({ key: bad, headers: {} }, {}, options), error => {
    assert.ok(error instanceof CallError);
    assert.match(error.message, /rejected this key \(401 Unauthorized\)/);
    assert.ok(!error.message.includes(bad) && !error.problem.includes(bad));
    return true;
  });
}));

test('OpenAI chat sends system text, an input image and a JSON schema, and reports usage', () => withServer(openAiServer, async (server, options) => {
  const result = await providerAdapters.get('openai').chat({ key: GOOD_KEY, headers: {} }, {}, { ...hello,
    messages: [{ role: 'user', content: [{ type: 'text', text: 'What is this?' }, { type: 'image', mime: 'image/png', dataBase64: 'iVBORw0KGgo=' }] }],
    jsonSchema: { name: 'title', schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'], additionalProperties: false } } }, options);
  const sent = server.requests[0].body;
  assert.equal(server.requests[0].path, '/v1/chat/completions');
  assert.deepEqual(sent.messages[0], { role: 'system', content: 'Be brief.' });
  assert.deepEqual(sent.messages[1].content[1], { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } });
  assert.equal(sent.response_format.type, 'json_schema');
  assert.equal(sent.max_completion_tokens, 64);
  assert.deepEqual(result.json, { title: 'Moon' });
  assert.deepEqual(result.usage, { inputTokens: 11, outputTokens: 2 });
}));

test('OpenAI streaming delivers each piece of text in order and the final usage', () => withServer(openAiServer, async (server, options) => {
  const pieces = [];
  const result = await providerAdapters.get('openai').chat({ key: GOOD_KEY, headers: {} }, {}, hello, { ...options, onText: text => pieces.push(text) });
  assert.deepEqual(pieces, ['Hel', 'lo']);
  assert.equal(result.text, 'Hello');
  assert.deepEqual(result.usage, { inputTokens: 11, outputTokens: 2 });
  assert.equal(server.requests[0].body.stream_options.include_usage, true);
}));

test('aborting a call cancels the request instead of waiting for the answer', async () => {
  const server = await serve(() => new Promise(() => {}));
  try {
    const controller = new AbortController(), pending = providerAdapters.get('openai').chat({ key: GOOD_KEY, headers: {} }, {}, hello, { fetch: rewrite(server), signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    await assert.rejects(pending, error => error.name === 'AbortError');
  } finally { await server.close(); }
});

test('OpenAI makes a picture and Gemini asks for base64 so the answer holds the data', () => withServer(openAiServer, async (server, options) => {
  const route = { key: GOOD_KEY, headers: {} };
  const made = await providerAdapters.get('openai').image(route, {}, { model: 'gpt-image-1', prompt: 'A purple sphere', size: '1024x1024' }, options);
  assert.equal(made.dataBase64, 'iVBORw0KGgo=');
  assert.deepEqual(made.usage, { inputTokens: 5, outputTokens: 1000 });
  await providerAdapters.get('gemini').image(route, {}, { model: 'imagen-4.0-generate-001', prompt: 'A purple sphere' }, options);
  assert.equal(server.requests[0].path, '/v1/images/generations');
  assert.equal(server.requests[1].path, '/v1beta/openai/images/generations');
  assert.equal(server.requests[1].body.response_format, 'b64_json');
}));

test('Anthropic uses its key header, version header and Messages format for text, images and schema', () => withServer(anthropicServer, async (server, options) => {
  const adapter = providerAdapters.get('anthropic');
  assert.deepEqual(await adapter.listModels({ key: GOOD_KEY, headers: {} }, {}, options), ['claude-haiku-4-5', 'claude-sonnet-4-5']);
  const result = await adapter.chat({ key: GOOD_KEY, headers: {} }, {}, { model: 'claude-sonnet-4-5', maxTokens: 100, system: 'Be brief.',
    messages: [{ role: 'user', content: [{ type: 'image', mime: 'image/png', dataBase64: 'iVBORw0KGgo=' }, { type: 'text', text: 'Title?' }] }],
    jsonSchema: { name: 'title', schema: { type: 'object', properties: { title: { type: 'string' } } } } }, options);
  const request = server.requests[1];
  assert.equal(request.headers['x-api-key'], GOOD_KEY);
  assert.equal(request.headers['anthropic-version'], '2023-06-01');
  assert.equal(request.body.system, 'Be brief.');
  assert.deepEqual(request.body.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } });
  assert.equal(request.body.output_config.format.type, 'json_schema');
  assert.deepEqual(result.json, { title: 'Moon' });
  assert.deepEqual(result.usage, { inputTokens: 25, outputTokens: 7 });
}));

test('Anthropic streaming joins text deltas and takes input tokens from the start and output tokens from the end', () => withServer(anthropicServer, async (_server, options) => {
  const pieces = [];
  const result = await providerAdapters.get('anthropic').chat({ key: GOOD_KEY, headers: {} }, {}, { model: 'claude-sonnet-4-5', maxTokens: 100, messages: [{ role: 'user', content: 'Hi' }] }, { ...options, onText: text => pieces.push(text) });
  assert.deepEqual(pieces, ['Hi ', 'there']);
  assert.deepEqual(result.usage, { inputTokens: 25, outputTokens: 7 });
}));

test('Anthropic refuses pictures, and a wrong key reads as rejected', () => withServer(anthropicServer, async (_server, options) => {
  const adapter = providerAdapters.get('anthropic');
  await assert.rejects(adapter.image(), /cannot make pictures/);
  await assert.rejects(adapter.listModels({ key: 'sk-ant-WRONG-key-0000', headers: {} }, {}, options), /rejected this key \(401/);
}));

test('a server that is not an AI service is reported, and an unreachable one names no key', async () => {
  const server = await serve((_request, _req, res) => json(res, 200, { hello: 'world' }));
  try {
    await assert.rejects(providerAdapters.get('openai').listModels({ key: GOOD_KEY, baseUrl: server.origin, headers: {} }, {}, { fetch, signal: AbortSignal.timeout(2000) }), /no model list/);
  } finally { await server.close(); }
  await assert.rejects(providerAdapters.get('openai').listModels({ key: GOOD_KEY, baseUrl: 'http://127.0.0.1:1', headers: {} }, {}, { fetch, signal: AbortSignal.timeout(2000) }),
    error => /could not be reached/.test(error.message) && !error.message.includes(GOOD_KEY));
});

test('a provider that echoes the key in a 400 or 429 answer keeps its reason but never the key', async () => {
  const secret = 'sk-test-ECHOED-0123456789abcdef';
  for (const status of [400, 429]) {
    const server = await serve((request, _req, res) => json(res, status, { error: { message: `Bad request for ${request.headers.authorization.slice(7)} on model gpt-9` } }));
    try {
      await assert.rejects(providerAdapters.get('openai').listModels({ key: secret, baseUrl: server.origin, headers: {} }, {}, { fetch, signal: AbortSignal.timeout(2000) }), error => {
        assert.match(error.message, /Bad request for \[key\] on model gpt-9/, 'the reason is kept');
        assert.ok(!error.message.includes(secret) && !error.problem.includes(secret));
        return true;
      });
    } finally { await server.close(); }
  }
});

test('Gemini drops the models/ prefix of its list and names only its Imagen models as picture models', async () => {
  const server = await serve((_request, _req, res) => json(res, 200, { data: [{ id: 'models/gemini-2.5-flash' }, { id: 'models/imagen-4.0-generate-001' }] }));
  try {
    const adapter = providerAdapters.get('gemini');
    const models = await adapter.listModels({ key: 'AIza-test-key-0123456789', baseUrl: server.origin, headers: {} }, {}, { fetch, signal: AbortSignal.timeout(2000) });
    assert.deepEqual(models, ['gemini-2.5-flash', 'imagen-4.0-generate-001']);
    assert.deepEqual(adapter.imageModels(models), ['imagen-4.0-generate-001']);
  } finally { await server.close(); }
});

test('through a gateway the adapter uses the gateway address and headers and sends no key of its own', () => withServer(openAiServer, async (server, options) => {
  const route = { baseUrl: 'https://gateway.example/v1/acct/gw/openai', headers: { 'cf-aig-authorization': 'Bearer token-1' } };
  await assert.rejects(providerAdapters.get('openai').listModels(route, {}, options), /401/);
  assert.equal(server.requests[0].path, '/v1/acct/gw/openai/models');
  assert.equal(server.requests[0].headers.authorization, undefined);
  assert.equal(server.requests[0].headers['cf-aig-authorization'], 'Bearer token-1');
}));
