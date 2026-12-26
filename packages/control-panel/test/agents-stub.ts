// Intent: Settings > Agents manages key storage and providers, a key is saved only once its provider accepts it and is
// never kept in the page, and each app's App card has an AI tab that saves on change. The Agents plugin and the app's
// AI route are stood in for by a page-level stub that answers the contract's shapes; the keys below are fixtures.
export const STUB = `(() => {
  const catalog = [
    { id: 'other-ai', label: 'Other AI', group: 'API key', keyPrefix: 'sk-ant-', canImage: false },
    { id: 'example-ai', label: 'Example AI', group: 'API key', keyPrefix: 'sk-', canImage: true },
  ];
  const model = { storage: { selected: window.__unselectedStore ? '' : 'cloud-store', options: [{ id: 'cloud-store', label: 'Cloud store', note: 'Encrypted in your Cloud store account' }, { id: 'local', label: 'This PC', note: 'Windows credential store' }],
    state: 'signed-out', signInLabel: 'Sign in to Cloud store' }, providers: [] };
  const ai = { settings: { enabled: false, provider: '', model: '', maxTokens: 2048, callsPerMinute: 10 }, revision: 1 };
  window.__calls = [];
  // A test may seed a saved key before the page loads, to start from a signed-out store that already holds one.
  if (window.__seedSavedKey) model.providers.push({ id: 'example-ai', label: 'Example AI', enabled: true, key: { state: 'saved', hint: 'sk-…' }, tokensMonth: 0, models: window.__seedModels ?? [], imageModels: [], defaultModel: '', imageModel: '', canImage: true, ready: false });
  // The plugin decides what leaving does; the stub mirrors its rule: only a signed-in store holding keys removes them.
  const leaving = () => model.storage.state === 'ready' && model.providers.some(p => p.key.state === 'saved')
    ? { removesKeys: true, message: 'Leaving Cloud store removes your saved keys from its account.' }
    : { removesKeys: false, message: 'Your saved keys stay in the Cloud store account.' };
  const state = () => ({ version: 1, storage: { ...model.storage, leaving: leaving() }, catalog, providers: model.providers, relay: { state: model.storage.state === 'ready' ? 'not-set-up' : 'needs-cloudflare', price: 'The Workers paid plan starts at $5 a month.', permissions: false, fields: [] } });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const real = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const [url, options] = args, init = options || {}, href = String(url?.url ?? url), body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    const agents = href.match(/\\/api\\/panel-extensions\\/bundled%3Aagents\\/(.+)$|\\/api\\/panel-extensions\\/bundled:agents\\/(.+)$/);
    if (agents) {
      const action = agents[1] || agents[2];
      window.__calls.push({ action, body, url: href });
      // A test may hold the first answer back to look at the page while it loads.
      if (action === 'state' && window.__holdState) await window.__holdState;
      if (action === 'storage/select') model.storage.selected = body.id;
      if (action === 'storage/sign-in') { model.storage = { ...model.storage, state: 'ready', account: 'owner@example.test', signInLabel: undefined }; }
      if (action === 'provider/add') model.providers.push({ id: body.id, label: catalog.find(c => c.id === body.id).label, enabled: true, key: { state: 'none' }, tokensMonth: 0, models: [], imageModels: [], defaultModel: '', imageModel: '', canImage: catalog.find(c => c.id === body.id).canImage, ready: false });
      if (action === 'provider/remove') model.providers = model.providers.filter(p => p.id !== body.id);
      if (action === 'provider/update' && typeof body.enabled === 'boolean') model.providers.find(p => p.id === body.id).enabled = body.enabled;
      if (action === 'key/remove') { const provider = model.providers.find(p => p.id === body.id); provider.key = { state: 'none' }; provider.ready = false; }
      if (action === 'key/save') {
        if (!body.key.startsWith('sk-good')) return json({ ...state(), result: { ok: false, problem: 'The provider rejected this key (401).' } });
        const provider = model.providers.find(p => p.id === body.id);
        Object.assign(provider, { key: { state: 'saved', name: body.name ?? provider.key.name, testedAt: '2025-12-03T11:02:00Z', createdAt: '2025-12-03T10:52:00Z' }, models: ['model-a', 'model-b'], imageModels: ['model-img'], defaultModel: 'model-a', ready: true });
        return json({ ...state(), result: { ok: true, models: provider.models } });
      }
      return json(state());
    }
    if (/\\/api\\/projects\\/sample\\/ai$/.test(href)) {
      if (init.method === 'PUT') { window.__calls.push({ action: 'ai/put', body }); ai.settings = body.settings; ai.revision++; }
      // A test may hold the reads (window.__holdAiReads, a promise), refuse them as the panel does an unreadable file
      // (window.__aiReadRefused), take the provider's key away (window.__aiNoKey; the reason is the Agents plugin's own) or
      // answer as the panel does while its plugin services are away (window.__aiServicesAway), counting those answers.
      else if (window.__holdAiReads) await window.__holdAiReads;
      if (window.__aiReadRefused && init.method !== 'PUT') return json({ error: "The app's AI settings cannot be read; review config/projects/sample/run-ai.json" }, 409);
      if (window.__aiServicesAway && init.method !== 'PUT') { window.__aiAwayAnswers = (window.__aiAwayAnswers || 0) + 1; return json({ ...ai, providers: [], available: false, reason: 'The Agents plugin is off or unavailable.', servicesAbsent: true }); }
      const offer = window.__aiNoKey ? { providers: [], available: false, reason: 'No AI provider is ready; add a key in Settings > Agents.' }
        : { providers: [{ id: 'example-ai', label: 'Example AI', keyName: 'SHOWROOM_AI', models: ['model-a', 'model-b'], defaultModel: 'model-a', imageModel: '', canImage: true }], available: true };
      return json({ ...ai, ...offer });
    }
    return real(...args);
  };
})();`;
