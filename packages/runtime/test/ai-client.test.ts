import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_UNAVAILABLE_OUTSIDE_RUN, AiError, createAi } from '../src/ai-client.ts';

// Intent source: the task's brief - "ai.available(), ai.chat(), ai.image() in @app/runtime over the run link ...
// Elsewhere ai.available() is false until part 2. Cancel calls when the run stops."

const run = 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5180&app-project=demo&app-hand-profile-run=run-1';
type Seen = { url: URL; init: RequestInit };
function panel(answer: (body: any, seen: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchStub = (async (url: URL, init: RequestInit) => { const entry = { url, init }; seen.push(entry); return answer(JSON.parse(String(init.body)), entry); }) as unknown as typeof fetch;
  return { seen, ai: createAi({ href: run, fetch: fetchStub }) };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const lines = (parts: string[]) => new Response(new ReadableStream({ start(controller) { for (const part of parts) controller.enqueue(new TextEncoder().encode(part)); controller.close(); } }));

test('outside a run started from the panel nothing is available and nothing is sent', async () => {
  let sent = 0;
  const ai = createAi({ href: 'https://example.org/index.html', fetch: (async () => { sent++; return json({}); }) as unknown as typeof fetch });
  assert.deepEqual(await ai.available(), { available: false, reason: AI_UNAVAILABLE_OUTSIDE_RUN, images: false });
  await assert.rejects(ai.chat({ prompt: 'hi' }), (error: AiError) => error.message === AI_UNAVAILABLE_OUTSIDE_RUN);
  await assert.rejects(ai.image({ prompt: 'a cat' }), (error: AiError) => error.message === AI_UNAVAILABLE_OUTSIDE_RUN);
  assert.equal(sent, 0);
});

test('available asks the run\'s panel route without credentials and reports its answer', async () => {
  const { ai, seen } = panel(() => json({ available: true, provider: 'alpha', model: 'a-1', images: true }));
  assert.deepEqual(await ai.available(), { available: true, provider: 'alpha', model: 'a-1', images: true });
  assert.equal(seen[0]!.url.pathname, '/api/app-ai');
  assert.equal(seen[0]!.url.searchParams.get('project'), 'demo');
  assert.equal(seen[0]!.url.searchParams.get('run'), 'run-1');
  assert.equal(seen[0]!.init.credentials, 'omit');
  const off = panel(() => json({ available: false, reason: 'AI is off for this app', images: false }));
  assert.deepEqual(await off.ai.available(), { available: false, reason: 'AI is off for this app', images: false });
  const gone = panel(() => json({ error: 'x' }, 404));
  assert.equal((await gone.ai.available()).available, false);
});

test('chat sends one user message for a prompt and returns the answer; a refusal carries the panel\'s words', async () => {
  const { ai, seen } = panel(body => body.messages[0].content === 'again' ? json({ error: 'This app may make 2 AI calls per minute; try again shortly' }, 429) : json({ text: 'hello', usage: { inputTokens: 1, outputTokens: 2 }, model: 'a-1' }));
  assert.deepEqual(await ai.chat({ prompt: 'hi', system: 'be brief', maxTokens: 50 }), { text: 'hello', usage: { inputTokens: 1, outputTokens: 2 }, model: 'a-1' });
  assert.deepEqual(JSON.parse(String(seen[0]!.init.body)), { op: 'chat', messages: [{ role: 'user', content: 'hi' }], system: 'be brief', maxTokens: 50, stream: false });
  await assert.rejects(ai.chat({ prompt: 'again' }), (error: AiError) => error.status === 429 && /2 AI calls per minute/.test(error.message));
  await assert.rejects(ai.chat({}), /prompt or messages/);
});

test('a streamed chat delivers text as it arrives, even when lines split across chunks', async () => {
  const { ai } = panel(() => lines(['{"text":"Hel"}\n{"te', 'xt":"lo"}\n', '{"done":true,"result":{"text":"Hello","usage":{"inputTokens":1,"outputTokens":1},"model":"m"}}\n']));
  const got: string[] = [];
  const result = await ai.chat({ prompt: 'hi', onText: piece => got.push(piece) });
  assert.deepEqual(got, ['Hel', 'lo']);
  assert.equal(result.text, 'Hello');
});

test('a stream that ends without a result or carries an error rejects', async () => {
  const cut = panel(() => lines(['{"text":"Hel"}\n']));
  await assert.rejects(cut.ai.chat({ prompt: 'hi', onText: () => {} }), /cut off/);
  const bad = panel(() => lines(['{"error":"The provider refused the key","status":401}\n']));
  await assert.rejects(bad.ai.chat({ prompt: 'hi', onText: () => {} }), (error: AiError) => error.status === 401 && error.message === 'The provider refused the key');
});

test('aborting the signal ends the call with a cancelled error', async () => {
  const controller = new AbortController();
  const ai = createAi({ href: run, fetch: ((_url: URL, init: RequestInit) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))) as unknown as typeof fetch });
  const pending = ai.chat({ prompt: 'wait', signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error: AiError) => error.message === 'The AI call was cancelled');
});

test('image returns the picture the panel sends', async () => {
  const { ai, seen } = panel(() => json({ mime: 'image/png', dataBase64: 'AAAA', usage: { inputTokens: 0, outputTokens: 0 }, model: 'img-1' }));
  assert.equal((await ai.image({ prompt: 'a cat', size: '1024x1024' })).dataBase64, 'AAAA');
  assert.deepEqual(JSON.parse(String(seen[0]!.init.body)), { op: 'image', prompt: 'a cat', size: '1024x1024' });
});
