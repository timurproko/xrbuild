import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const runtime = import.meta.resolve('@app/runtime/core');
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
        return specifier === '@app/runtime/core' ? { url: runtime, shortCircuit: true } : nextResolve(specifier, context);
    } });
const { voiceAssetHosts } = await import('../src/asset-hosts.ts');
const { createWorkerModel } = await import('../src/model/client.ts');
hooks.deregister();
test('approved model store uses the active managed preview scope and leaves public pages on public hosts', () => {
    const preview = new URL('http://127.0.0.1:53193/preview/bundled/voice-assistant/');
    preview.searchParams.set('app-panel', 'http://127.0.0.1:53193/');
    preview.searchParams.set('app-project', 'bundled:voice-assistant');
    preview.searchParams.set('app-preview-token', 'preview-token');
    preview.searchParams.set('app-preview-session', 'preview-session');
    preview.searchParams.set('app-preview-route', '/preview/bundled/voice-assistant/');
    const hosts = voiceAssetHosts(preview.href, null);
    assert.ok(hosts);
    const url = new URL(hosts.commands);
    const scope = new URLSearchParams(Buffer.from(url.pathname.split('/')[3], 'base64url').toString('utf8'));
    assert.equal(scope.get('project'), 'bundled:voice-assistant');
    assert.equal(scope.get('token'), 'preview-token');
    assert.ok(url.pathname.endsWith('/commands-model/'));
    assert.ok(hosts.speechModels.endsWith('/speech-models/'));
    assert.equal(voiceAssetHosts('https://example.org/voice-assistant/', null), null);
});
test('approved managed and packaged launches disable the duplicate model browser cache', async () => {
    const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    try {
        for (const [href, packageBase, expected] of [
            ['http://127.0.0.1:53193/preview/bundled/voice-assistant/?app-panel=http%3A%2F%2F127.0.0.1%3A53193%2F&app-project=bundled%3Avoice-assistant&app-preview-token=token&app-preview-session=session&app-preview-route=%2Fpreview%2Fbundled%2Fvoice-assistant%2F', null, false],
            ['http://127.0.0.1:53193/app/index.html', './voice-assets/', false],
            ['https://example.org/voice-assistant/', null, undefined],
        ]) {
            Object.defineProperty(globalThis, 'location', { configurable: true, value: { href } });
            Object.defineProperty(globalThis, 'document', { configurable: true, value: { querySelector: (selector) => selector === 'meta[name="app-voice-assets"]' && packageBase ? { content: packageBase } : null } });
            let sent;
            const worker = { onmessage: null,
                postMessage(message) { sent = message; queueMicrotask(() => this.onmessage?.({ data: { type: 'ready', id: message.id, device: 'webgpu', loadMs: 1 } })); }, terminate() { } };
            const model = createWorkerModel({ device: 'gpu', worker: worker });
            assert.equal((await model.load()).state, 'ready');
            assert.equal(sent.options.useBrowserCache, expected);
            model.dispose();
        }
    }
    finally {
        if (previousLocation)
            Object.defineProperty(globalThis, 'location', previousLocation);
        else
            Reflect.deleteProperty(globalThis, 'location');
        if (previousDocument)
            Object.defineProperty(globalThis, 'document', previousDocument);
        else
            Reflect.deleteProperty(globalThis, 'document');
    }
});
