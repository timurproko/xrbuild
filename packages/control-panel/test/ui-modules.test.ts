// Intent: the panel serves TypeScript and JSX under its UI folder without a build step, and React as ES modules from
// /vendor/ (the React foundation task). A real panel server answers real requests; nothing is stubbed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';

let ui: string, base: string, close: () => Promise<void>;

before(async () => {
  const root = await temporaryDirectory(undefined, { prefix: 'ui-modules' });
  ui = path.join(root, 'ui');
  await fs.mkdir(path.join(ui, 'react'), { recursive: true });
  await fs.writeFile(path.join(ui, 'index.html'), '<title>fixture</title>');
  await fs.writeFile(path.join(ui, 'react', 'greeting.tsx'), "import { useState } from 'react';\nexport function Greeting({ name }: { name: string }) { const [n] = useState(1); return <p className=\"xrb-help\">Hello {name} {n}</p>; }\n");
  await fs.writeFile(path.join(ui, 'react', 'broken.tsx'), 'export const x = <div;\n');
  await fs.writeFile(path.join(root, 'outside.tsx'), 'export const secret = "outside-the-ui-folder";\n');
  await fs.writeFile(path.join(ui, 'react', 'types.d.ts'), 'export type T = string;\n');
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false, uiDir: ui });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  base = app.url.replace(/\/$/, '');
  close = () => app.close();
});
after(async () => { await close?.(); });

const get = async (route: string) => { const response = await fetch(base + route); return { status: response.status, type: response.headers.get('content-type') ?? '', text: await response.text() }; };

test('a .tsx file is served as JavaScript with its JSX turned into calls of the shared jsx runtime', async () => {
  const { status, type, text } = await get('/react/greeting.tsx');
  assert.equal(status, 200);
  assert.match(type, /^text\/javascript/);
  assert.match(text, /from "react\/jsx-runtime"/);
  assert.match(text, /from "react"/);
  assert.doesNotMatch(text, /<p className/);
  assert.doesNotMatch(text, /name: string/);
});

test('an edited file is served as edited on the next request, and the answer is not cached', async () => {
  const file = path.join(ui, 'react', 'edited.ts');
  await fs.writeFile(file, 'export const answer: number = 1;\n');
  assert.match((await get('/react/edited.ts')).text, /answer = 1/);
  await fs.writeFile(file, 'export const answer: number = 22;\n');
  const future = new Date(Date.now() + 5000);
  await fs.utimes(file, future, future);
  assert.match((await get('/react/edited.ts')).text, /answer = 22/);
  const response = await fetch(`${base}/react/edited.ts`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('a file that does not compile fails with its name in the answer, never an empty module', async () => {
  const { status, text } = await get('/react/broken.tsx');
  assert.equal(status, 500);
  assert.match(text, /broken\.tsx/);
});

test('a missing .tsx file is not found, and a declaration file or a path out of the folder is never sent', async () => {
  assert.equal((await get('/react/absent.tsx')).status, 404);
  assert.notEqual((await get('/react/types.d.ts')).type.startsWith('text/javascript'), true, 'a declaration file is not a module');
  // A real .tsx file one folder above the UI folder: only the path guard stands between it and the browser.
  for (const route of ['/..%2Foutside.tsx', '/react/..%2f..%2foutside.tsx']) {
    const answer = await get(route);
    assert.equal(answer.status, 403, route);
    assert.doesNotMatch(answer.text, /outside-the-ui-folder/, route);
  }
});

test('React, its JSX runtime, React DOM and its client entry come from /vendor/ and share one React', async () => {
  const entries = { react: '/vendor/react.js', jsx: '/vendor/react-jsx-runtime.js', dom: '/vendor/react-dom.js', client: '/vendor/react-dom-client.js' };
  const text: Record<string, string> = {};
  for (const [name, route] of Object.entries(entries)) {
    const answer = await get(route);
    assert.equal(answer.status, 200, route);
    assert.match(answer.type, /^text\/javascript/, route);
    text[name] = answer.text;
  }
  assert.match(text.react!, /\bexport\b/);
  for (const name of ['useState', 'useSyncExternalStore', 'useLayoutEffect']) assert.match(text.react!, new RegExp(`\\b${name}\\b`), `react exports ${name}`);
  assert.match(text.dom!, /\bflushSync\b/, 'react-dom exports flushSync');
  assert.match(text.client!, /\bcreateRoot\b/, 'the client entry exports createRoot');
  // Every entry imports the chunk that holds React itself, so a hook called from one entry sees the dispatcher another set up.
  const chunksOf = (source: string) => new Set([...source.matchAll(/from"\.\/(chunk-[\w-]+\.js)"/g)].map(match => match[1]!));
  const shared = (a: string, b: string) => [...chunksOf(text[a]!)].filter(chunk => chunksOf(text[b]!).has(chunk));
  for (const other of ['jsx', 'client', 'dom']) assert.ok(shared('react', other).length > 0, `react and ${other} share a chunk`);
  for (const chunk of new Set(Object.values(text).flatMap(source => [...chunksOf(source)]))) assert.equal((await get(`/vendor/${chunk}`)).status, 200, chunk);
});

test('an unknown /vendor/ name is not found', async () => {
  assert.equal((await get('/vendor/lodash.js')).status, 404);
});
