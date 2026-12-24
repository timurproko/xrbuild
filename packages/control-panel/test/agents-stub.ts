// Intent: Settings > Agents manages key storage and providers, a key is saved only once its provider accepts it and is
// never kept in the page, and each app's Settings card has an AI tab that saves on change. The Agents plugin and the app's
// AI route are stood in for by a page-level stub that answers the contract's shapes; the keys below are fixtures.
export const STUB = `(() => {
  const catalog = [
    { id: 'other-ai', label: 'Other AI', group: 'API key', keyPrefix: 'sk-ant-', canImage: false },
    { id: 'example-ai', label: 'Example AI', group: 'API key', keyPrefix: 'sk-', canImage: true },
  ];
  const model = { storage: { selected: 'cloud-store', options: [{ id: 'cloud-store', label: 'Cloud store', note: 'Encrypted in your Cloud store account' }, { id: 'local', label: 'This PC', note: 'Windows credential store' }],
    state: 'signed-out', problem: 'Sign in to Cloud store to keep keys there.', signInLabel: 'Sign in to Cloud store' }, providers: [] };
  const ai = { settings: { enabled: false, provider: '', model: '', maxTokens: 2048, callsPerMinute: 10 }, revision: 1 };
  window.__calls = [];
  const state = () => ({ version: 1, storage: model.storage, catalog, providers: model.providers });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const real = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const [url, options] = args, init = options || {}, href = String(url?.url ?? url), body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    const agents = href.match(/\\/api\\/panel-extensions\\/bundled%3Aagents\\/(.+)$|\\/api\\/panel-extensions\\/bundled:agents\\/(.+)$/);
    if (agents) {
      const action = agents[1] || agents[2];
      window.__calls.push({ action, body, url: href });
      if (action === 'storage/sign-in') { model.storage = { ...model.storage, state: 'ready', account: 'owner@example.test', signInLabel: undefined }; }
      if (action === 'provider/add') model.providers.push({ id: body.id, label: catalog.find(c => c.id === body.id).label, enabled: true, key: { state: 'none' }, tokensMonth: 0, models: [], imageModels: [], defaultModel: '', imageModel: '', canImage: catalog.find(c => c.id === body.id).canImage, ready: false });
      if (action === 'provider/remove') model.providers = model.providers.filter(p => p.id !== body.id);
      if (action === 'key/save') {
        if (!body.key.startsWith('sk-good')) return json({ ...state(), result: { ok: false, problem: 'The provider rejected this key (401).' } });
        const provider = model.providers.find(p => p.id === body.id);
        Object.assign(provider, { key: { state: 'saved', hint: '…' + body.key.slice(-4), testedAt: Date.now() }, models: ['model-a', 'model-b'], imageModels: ['model-img'], defaultModel: 'model-a', ready: true });
        return json({ ...state(), result: { ok: true, models: provider.models } });
      }
      return json(state());
    }
    if (/\\/api\\/projects\\/sample\\/ai$/.test(href)) {
      if (init.method === 'PUT') { window.__calls.push({ action: 'ai/put', body }); ai.settings = body.settings; ai.revision++; }
      return json({ ...ai, providers: [{ id: 'example-ai', label: 'Example AI', models: ['model-a', 'model-b'], defaultModel: 'model-a', imageModel: '', canImage: true }], available: true });
    }
    return real(...args);
  };
})();`;
