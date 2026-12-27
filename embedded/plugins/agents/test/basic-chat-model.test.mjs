import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAgents } from '../src/service.mjs';
import { basicChatModel, chatModels } from '../src/providers/chat-models.mjs';
import { providerAdapters } from '../src/providers/index.mjs';
import { fakeCredentials, GOOD_KEY, OTHER_KEY, tempFolder } from './standin.mjs';

const samples = [
  { id: 'openai', basic: 'gpt-6-luna', second: 'gpt-5.4-mini', manual: 'gpt-6.3-astra', fallback: 'gpt-4o',
    alternatives: ['gpt-5.6-luna', 'gpt-6-luna-2026-10-12', 'gpt-7-mini-preview', 'gpt-4o-mini', 'gpt-4.1-mini'],
    other: ['gpt-6-mini-audio-preview', 'gpt-image-1', 'text-embedding-3-small', 'omni-moderation-latest', 'whisper-1', 'gpt-6-mini-codex'] },
  { id: 'anthropic', basic: 'claude-haiku-5-5', second: 'claude-haiku-4-5', manual: 'claude-opus-4-8', fallback: 'claude-sonnet-5',
    alternatives: ['claude-haiku-5-5-20261106', 'claude-haiku-6-preview', 'claude-3-haiku-20240307'], other: ['claude-haiku-6-audio', 'claude-embed-v1'] },
  { id: 'gemini', basic: 'gemini-3.5-flash-lite', second: 'gemini-2.5-flash-lite', manual: 'gemini-4-carbon', fallback: 'gemini-helium',
    alternatives: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite-001', 'gemini-4-flash-lite-preview', 'gemini-3.8-flash'],
    other: ['gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-lite-image', 'gemini-embedding-2', 'gemini-live-1', 'imagen-4.0-generate-001'] },
];

for (const { id, basic, second, manual, fallback, alternatives, other } of samples) test(`${id} chooses a basic chat model per tested key and only replaces a vanished choice`, async t => {
  const workspace = await tempFolder(t, 'agents-basic-model');
  let first = [...other, manual, ...alternatives, basic, second], calls = [];
  const fetch = async (url, init) => {
    if (new URL(url).pathname.endsWith('/models')) {
      const credential = init.headers['x-api-key'] ?? init.headers.authorization?.slice(7);
      return Response.json({ data: (credential === GOOD_KEY ? first : [manual, second, ...other]).map(id => ({ id })) });
    }
    const { model } = JSON.parse(init.body);
    calls.push(model);
    return Response.json({ model, content: [{ type: 'text', text: 'Hi' }], choices: [{ message: { content: 'Hi' } }] });
  };
  const service = await createAgents({ workspace, credentials: fakeCredentials(), fetch });
  t.after(() => service.close());
  const post = async (action, data) => (await service.request(action, 'POST', { id, ...data })).providers[0];
  const chat = (key, model) => service.agents.chat({ provider: id, key, model, maxTokens: 16, usageApp: 'fixture', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  await post('provider/add');
  const added = await post('key/save', { key: GOOD_KEY, name: 'First' });
  const [key1] = added.keys;
  assert.equal(added.defaultModel, basic);
  assert.ok(other.every(model => !added.models.includes(model)));
  const withSecond = await post('key/save', { key: OTHER_KEY, name: 'Second' });
  const [, key2] = withSecond.keys;
  assert.equal(withSecond.defaultModel, basic, 'testing a different key does not overwrite the default key list');
  const [offer] = (await service.agents.availability()).providers;
  assert.deepEqual(offer.keys.map(key => key.defaultModel), [basic, second]);
  await chat(); await chat(key2.id);
  assert.deepEqual(calls, [basic, second]);
  await post('provider/update', { defaultModel: manual });
  assert.equal((await post('key/test', { keyId: key1.id })).defaultModel, manual);
  await chat(); await chat(key2.id);
  assert.deepEqual(calls.slice(-2), [manual, manual]);
  first = [basic, ...other];
  assert.equal((await post('key/test', { keyId: key1.id })).defaultModel, basic);
  await chat(key1.id, manual);
  assert.equal(calls.at(-1), basic, 'a stale app choice falls back only on that key');
  first = [manual, fallback, ...other];
  assert.equal((await post('key/test', { keyId: key1.id })).defaultModel, fallback);
  first = other;
  const none = await post('key/test', { keyId: key1.id });
  assert.deepEqual([none.models, none.defaultModel], [[], '']);
  await assert.rejects(chat(key1.id), /No chat model is available/);
});

test('aliases beat their dated duplicates, dated-only versions rank numerically, and stable beats preview', () => {
  const policy = providerAdapters.get('anthropic').chatPolicy;
  assert.equal(basicChatModel(['claude-haiku-5-10-20260101', 'claude-haiku-5-9', 'claude-haiku-6-preview'], policy), 'claude-haiku-5-10-20260101');
  assert.equal(basicChatModel(['claude-haiku-6-preview', 'claude-sonnet-5'], policy), 'claude-sonnet-5');
  assert.equal(basicChatModel(['claude-haiku-5-5-20260101', 'claude-haiku-5-5'], policy), 'claude-haiku-5-5');
});

test('a generic Chat Completions server uses its first usable chat id, not alphabetic order or a vendor tier', () => {
  const ids = ['models/audio-preview', 'example/embedding-v1', 'rerank-mini', 'zeta:7b', 'alpha:8b', 'zeta:7b'];
  assert.deepEqual(chatModels(ids), ['zeta:7b', 'alpha:8b']);
  assert.equal(basicChatModel(ids), 'zeta:7b');
  assert.equal(basicChatModel([]), '');
});
