import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EyeStill, type EyeStillContext } from '../src/xr-eye-still.ts';

// Intent (captain, XR2-980): the page tells the panel at once when it cannot give two eyes, so the panel takes the system photo.
const request = '0a1b2c3d-1111-2222-3333-444455556666';
const href = 'https://app.local/?app-panel=http%3A%2F%2F127.0.0.1%3A5173%2F&app-project=demo&app-hand-profile-run=r1';

async function refusalFor(xr: { isPresenting: boolean; getSession(): { visibilityState: string } | null }): Promise<string[]> {
  const sent: string[] = [];
  const original = { fetch: globalThis.fetch, location: Object.getOwnPropertyDescriptor(globalThis, 'location') };
  globalThis.fetch = (async (url: URL) => { sent.push(new URL(url).searchParams.get('refused') ?? 'taken'); return new Response(null, { status: 204 }); }) as typeof fetch;
  Object.defineProperty(globalThis, 'location', { value: new URL(href), configurable: true });
  try {
    const still = new EyeStill(() => ({ renderer: { xr } } as unknown as EyeStillContext));
    still.ask({ requestId: request });
    still.ask({ requestId: request });
    await new Promise(resolve => setTimeout(resolve, 0));
  } finally {
    globalThis.fetch = original.fetch;
    if (original.location) Object.defineProperty(globalThis, 'location', original.location); else delete (globalThis as { location?: unknown }).location;
  }
  return sent;
}

test('a still asked for outside a session is refused once as no-session', async () => {
  assert.deepEqual(await refusalFor({ isPresenting: false, getSession: () => null }), ['no-session']);
});

test('a still asked for while the headset has hidden the session is refused once as paused', async () => {
  assert.deepEqual(await refusalFor({ isPresenting: true, getSession: () => ({ visibilityState: 'hidden' }) }), ['paused']);
});

test('a still asked for in a visible session is held for the next frame, not refused', async () => {
  assert.deepEqual(await refusalFor({ isPresenting: true, getSession: () => ({ visibilityState: 'visible' }) }), []);
});

// Intent (captain, XR2-1116): what the wearer sees in the frame decides the photo. With the room behind the app the page says so
// and the panel takes the headset's own photo; with the app alone, VR inside a passthrough session included, it draws both eyes.
/** What the page sends the panel for one still answered from a visible frame, in the session `context` describes. */
async function answerFor(context: Pick<EyeStillContext, 'mixed' | 'opaque' | 'passthroughBackground'>): Promise<string[]> {
  const sent: string[] = [];
  const original = { fetch: globalThis.fetch, location: Object.getOwnPropertyDescriptor(globalThis, 'location') };
  globalThis.fetch = (async (url: URL) => { const query = new URL(url).searchParams; sent.push(query.get('view') ?? query.get('refused') ?? 'taken'); return new Response(null, { status: 204 }); }) as typeof fetch;
  Object.defineProperty(globalThis, 'location', { value: new URL(href), configurable: true });
  try {
    // No XR frame stands behind this renderer, so a still that goes on to the two-eye draw ends as no-views.
    const xr = { isPresenting: true, getSession: () => ({ visibilityState: 'visible' }), getFrame: () => null, getReferenceSpace: () => null };
    const still = new EyeStill(() => ({ ...context, renderer: { xr }, clipping: [] } as unknown as EyeStillContext));
    still.ask({ requestId: request });
    still.answer({} as never);
    await new Promise(resolve => setTimeout(resolve, 0));
  } finally {
    globalThis.fetch = original.fetch;
    if (original.location) Object.defineProperty(globalThis, 'location', original.location); else delete (globalThis as { location?: unknown }).location;
  }
  return sent;
}
const TWO_EYE_DRAW = ['no-views'];

test('in MR, with the room behind the app, the page says the room shows instead of drawing two eyes', async () => {
  assert.deepEqual(await answerFor({ mixed: true, opaque: false, passthroughBackground: true }), ['room']);
});

test('in a VR session the page draws both eyes', async () => {
  assert.deepEqual(await answerFor({ mixed: false, opaque: false, passthroughBackground: true }), TWO_EYE_DRAW);
});

test('an app switched to VR inside a passthrough session, or with its own background over the room, is VR: the page draws both eyes', async () => {
  assert.deepEqual(await answerFor({ mixed: true, opaque: true, passthroughBackground: true }), TWO_EYE_DRAW);
  assert.deepEqual(await answerFor({ mixed: true, opaque: false, passthroughBackground: false }), TWO_EYE_DRAW);
});
