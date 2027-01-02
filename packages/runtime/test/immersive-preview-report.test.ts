import assert from 'node:assert/strict';
import { test } from 'node:test';
import { immersivePreview } from '../src/immersive-preview.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// The real report sender: a refused draw (205) is an answer, not the end of the page, and the next report still goes out.
test('the report sender hands each Environment answer to its draw, and a 205 neither ends the page nor holds back the next report', async (t) => {
  const sent: string[] = [], answers: Array<[string, boolean]> = [];
  const status = (stage: string) => stage === `environment:${id(1)}:ok` ? 205 : stage.startsWith('environment:') ? 204 : stage === 'loaded' || stage === 'lease' ? 200 : 204;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => {
    const stage = JSON.parse(init.body).stage as string;
    sent.push(stage);
    return new Response(null, { status: status(stage) });
  });
  const g = globalThis as any, saved = { window: g.window, sessionStorage: g.sessionStorage, location: g.location, document: g.document };
  const win: any = { addEventListener() {}, removeEventListener() {} }; win.top = win;
  g.window = win; g.sessionStorage = { getItem: () => null, setItem() {} }; g.document = {};
  g.location = { href: `http://127.0.0.1:5000/?app-immersive-run=${id(9)}&app-headset-entry=manual&app-preview-panel=${encodeURIComponent('http://127.0.0.1:5173')}` };
  const preview = immersivePreview()!;
  try {
    preview.outcome = (stage, accepted) => answers.push([stage, accepted]);
    preview.start(() => {}, async () => {});
    for (let i = 0; i < 50 && !sent.includes('loaded'); i++) await new Promise(r => setTimeout(r, 5));
    preview.report(`environment:${id(1)}:ok`); preview.report(`environment:${id(2)}:ok`); preview.report('frame');
    for (let i = 0; i < 100 && !sent.includes('frame'); i++) await new Promise(r => setTimeout(r, 5));
    assert.deepEqual(answers, [[`environment:${id(1)}:ok`, false], [`environment:${id(2)}:ok`, true]], 'each draw hears its own answer, in order');
    assert.ok(sent.includes('frame'), 'a report queued behind the refused one is still sent');
    assert.ok(preview.usable(), 'the page is still live after a 205');
  } finally {
    preview.dispose();
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});
