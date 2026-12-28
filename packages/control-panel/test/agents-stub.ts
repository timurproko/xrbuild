// Intent: Plugins > AI manages key storage and providers, a key is saved only once its provider accepts it and is
// never kept in the page, and each app's App card has an AI tab that saves on change. The captain's ask for several named
// keys per provider, so an app can use a specific key: a provider lists each key and an app chooses one. The Agents plugin
// and the app's AI route are stood in for by a page-level stub that answers the contract's shapes; the keys below are fixtures.
// Fixture policy returned by the stand-in service. The real adapter's rule is tested by its owner.
const keyNameRule = { pattern: '^[A-Za-z0-9_-]+(?![\\s\\S])', maxLength: 100,
  characters: 'Use letters A–Z, numbers, - and _.', length: 'Enter a key name of up to 100 characters.' };

export const STUB = `(() => {
  const catalog = [
    { id: 'other-ai', label: 'Other AI', group: 'API key', keyPrefix: 'sk-ant-', canImage: false },
    { id: 'example-ai', label: 'Example AI', group: 'API key', keyPrefix: 'sk-', canImage: true },
  ];
  const stores = {
    'this-pc': { storage: { selected: 'this-pc', state: 'ready' }, providers: [] },
    cloudflare: { storage: { selected: 'cloudflare', state: 'signed-out', signInLabel: 'Sign in to Cloudflare' }, providers: [] },
  };
  const seed = stores[window.__storageState?.selected ?? 'cloudflare'];
  Object.assign(seed.storage, window.__storageState);
  const appView = settings => ({ settings: { enabled: false, storage: 'this-pc', provider: '', key: '', model: '', maxTokens: 2048, callsPerMinute: 10, ...settings }, revision: 1 });
  const apps = new Map([['sample',appView(window.__aiSettings)], ...Object.entries(window.__fixtureAppSettings ?? {}).map(([id,settings])=>[id,appView(settings)])]);
  window.__calls = [];
  // A test may seed a saved key before the page loads, to start from a signed-out store that already holds one.
  if (window.__seedSavedKey || window.__seedProviderOff || window.__seedKeys) seed.providers.push({ id: 'example-ai', label: 'Example AI', enabled: !window.__seedProviderOff,
    keys: window.__seedKeys ?? (window.__seedSavedKey ? [{ id: 'default', name: '', hint: 'sk-…', tokensMonth: 0, problem: window.__seedKeyProblem }] : []),
    fields: window.__seedProviderFields, tokensMonth: 0, models: window.__seedModels ?? [], imageModels: window.__seedImageModels ?? [],
    defaultModel: (window.__persistModelChoice ? sessionStorage.getItem('fixtureDefaultModel') : null) ?? window.__seedDefaultModel ?? '', imageModel: '', canImage: true, ready: false });
  if (window.__seedBothStores) stores['this-pc'].providers = structuredClone(stores.cloudflare.providers);
  // Ids the plugin gives new keys: never reused, so an app's choice cannot pass to another key.
  let keysMade = 0, relayAuthorization = false, autoSetup = false;
  window.__relayDeployments = 0;
  const finishRelay = () => {
    window.__relayView = window.__finishRelaySetup === 'failed' ? { state:'not-set-up', permissions:true, setupProblem:'Cloudflare did not allow creating the relay. The sign-in is missing a Workers permission.' }
      : { state:'ready',permissions:true };
    if (window.__followRelayPackaging && window.__relayView.state === 'ready') sessionStorage.setItem('fixtureAiRelay', 'installed');
  };
  const storageOptions = () => [{ id: 'this-pc', label: 'This PC', state: 'ready' }, { id: 'cloudflare', label: 'Cloudflare', state: stores.cloudflare.storage.state, account: stores.cloudflare.storage.account }];
  const state = model => ({ version: 1, storage: { ...model.storage, options: storageOptions() }, catalog, keyNameRule: ${JSON.stringify(keyNameRule)}, providers: model.providers,
    ...(model === stores.cloudflare ? { relay: { state: model.storage.state === 'ready' ? 'not-set-up' : 'needs-cloudflare', price: 'The Workers paid plan starts at $5 a month.', permissions: false, fields: [], ...window.__relayView, ...(relayAuthorization ? { authorizing:true, authorizationUrl:window.__oauthUrl } : {}) } } : {}) });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const real = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const [url, options] = args, init = options || {}, href = String(url?.url ?? url), body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
    const agents = href.match(/\\/api\\/panel-extensions\\/bundled%3Aagents\\/(.+)$|\\/api\\/panel-extensions\\/bundled:agents\\/(.+)$/);
    if (agents) {
      const route = agents[1] || agents[2], action = route.startsWith('state/') ? 'state' : route;
      const model = stores[action === 'state' ? route.split('/')[1] ?? 'this-pc' : body.storage ?? 'this-pc'];
      window.__calls.push({ action, body, url: href });
      if (window.__pluginGap || window.__gapOnAction === action) {
        if (window.__gapOnAction === action) { window.__gapOnAction = null; window.__pluginGap = true; }
        return json({ error: 'Extension unavailable', details: { code: 'panel-extension-unavailable', recovery: window.__pluginGapRecovery ?? null } }, 404);
      }
      if (window.__pluginRefusal === action) return json({ error: 'The provider was not found.', details: { code: 'panel-extension-operation' } }, 404);
      if (window.__holdAction === action && window.__actionRelease) await window.__actionRelease;
      const keyNamed = name => model.providers.flatMap(p => p.keys).find(k => k.name.toLowerCase() === name.toLowerCase());
      // A test may hold a read back while the page loads or selects a view.
      if (action === 'state' && window.__holdState) await window.__holdState;
      if (action === 'state' && model === stores.cloudflare && window.__holdStore) await window.__holdStore;
      if (model === stores.cloudflare && window.__missingCloudKeys && ['state', 'key/save', 'key/update'].includes(action)) {
        for (const provider of model.providers) provider.keys = provider.keys.filter(key => !window.__missingCloudKeys.includes(key.id));
        if (action === 'key/save' && window.__missingCloudKeys.includes(body.keyId))
          return json({ ...state(model), result: { ok: false, status: 404, problem: 'This key was deleted. Add it again.' } });
        if (action === 'key/update' && window.__missingCloudKeys.includes(body.keyId)) return json(state(model));
      }
      if (action === 'key/refresh' || action === 'relay/refresh') {
        if (window.__legacyRefresh) return json({ error: 'This AI plugin operation is unavailable', details: { code: 'panel-extension-operation' } }, 404);
        if (window.__refreshProblem) return json({ ...state(model), refreshProblem: window.__refreshProblem });
        if (action === 'key/refresh' && window.__refreshEmptiesKeys) for (const provider of model.providers) provider.keys = [];
        if (action === 'relay/refresh' && window.__refreshEmptiesDevices) window.__relayView = { ...window.__relayView, devices: [] };
        return json(state(model));
      }
      if (action === 'state' && model === stores.cloudflare && model.storage.state === 'signing-in') {
        if (window.__finishOauth) {
          model.storage = { ...model.storage, state: 'ready', account: 'Studio', signInUrl: undefined };
        } else if (window.__oauthUrl) model.storage.signInUrl = window.__oauthUrl;
      }
      if (action === 'state' && model === stores.cloudflare && window.__relayView?.settingUp && window.__finishRelaySetup) finishRelay();
      if (action === 'state' && model === stores.cloudflare && relayAuthorization && window.__finishOauth) {
        relayAuthorization = false;
        if (window.__finishOauth === 'granted') {
          window.__relayView = { state:'not-set-up', permissions:true, settingUp:autoSetup };
          if (autoSetup) window.__relayDeployments++;
        } else if (window.__finishOauth === 'invalid-scope') {
          window.__relayView = { state:'not-set-up', permissions:false, setupProblem:'Cloudflare does not know a permission XR Build asked for.' };
        }
        autoSetup = false;
      }
      if (action === 'storage/sign-in' || action === 'relay/authorize') {
        if (window.__oauthFails) return json({error: 'The sign-in request failed.'}, 503);
        if (action === 'relay/authorize') {
          relayAuthorization = !!window.__holdOauth;
          autoSetup = body.consent === true;
          if (!relayAuthorization) {
            window.__relayView = { state:'not-set-up', permissions:true, settingUp:autoSetup };
            if (autoSetup) window.__relayDeployments++;
          }
        } else model.storage = window.__holdOauth ? { ...model.storage, state: 'signing-in', signInUrl: window.__oauthUrl }
          : { ...model.storage, state: 'ready', account: window.__signedInAccount ?? 'owner@example.test', signInLabel: undefined };
      }
      if (action === 'relay/cancel-authorize' || action === 'storage/sign-out') { relayAuthorization = false; autoSetup = false; }
      if (action === 'relay/setup') {
        if (body.consent !== true) return json({error:'Confirm the price before setup.'},400);
        window.__relayDeployments++; finishRelay();
      }
      if (window.__followRelayPackaging && action === 'relay/remove') {
        window.__relayView = { state:'not-set-up', permissions:true };
        sessionStorage.removeItem('fixtureAiRelay');
      }
      if (action === 'storage/sign-out' || (action === 'storage/cancel-sign-in' && model.storage.state === 'signing-in')) {
        model.storage = { ...model.storage, state: 'signed-out', account: undefined, signInUrl: undefined, signInLabel: 'Sign in to Cloudflare' };
      }
      if (action === 'provider/add') model.providers.push({ id: body.id, label: catalog.find(c => c.id === body.id).label, enabled: true, keys: [], tokensMonth: 0, models: [], imageModels: [], defaultModel: '', imageModel: '', canImage: catalog.find(c => c.id === body.id).canImage, ready: false });
      if (action === 'provider/remove') model.providers = model.providers.filter(p => p.id !== body.id);
      if (action === 'provider/update') {
        const provider = model.providers.find(p => p.id === body.id);
        for (const field of ['defaultModel','imageModel']) if (typeof body[field] === 'string') provider[field] = body[field];
        if (window.__persistModelChoice && typeof body.defaultModel === 'string') sessionStorage.setItem('fixtureDefaultModel',body.defaultModel);
      }
      if (action === 'key/update') model.providers.find(p => p.id === body.id).keys.find(key => key.id === body.keyId).enabled = body.enabled;
      if (action === 'key/remove') {
        const provider = model.providers.find(p => p.id === body.id);
        provider.keys = provider.keys.filter(k => k.id !== body.keyId);
        if (!provider.keys.length) Object.assign(provider, { models: [], ready: false });
      }
      if (action === 'key/save') {
        const provider = model.providers.find(p => p.id === body.id), replaced = body.keyId && provider.keys.find(k => k.id === body.keyId);
        if (body.keyId && !replaced) return json({ error: 'That key is not saved.' }, 404);
        if (window.__holdKeySave) await window.__holdKeySave;
        if (window.__keySaveError) return json({ ...state(model), result: { ok: false, ...window.__keySaveError } });
        if (!replaced && keyNamed(body.name)) return json({ ...state(model), result: { ok: false, field: 'name', problem: 'Another saved key has this name.' } });
        if (!body.key.startsWith('sk-good')) return json({ ...state(model), result: { ok: false, field: 'key', problem: 'The provider rejected this key (401).' } });
        const tested = { testedAt: '2025-12-03T11:02:00Z' };
        if (replaced) Object.assign(replaced, tested);
        else provider.keys.push({ id: 'k' + String(++keysMade).padStart(8, '0'), name: body.name, createdAt: '2025-12-03T10:52:00Z', tokensMonth: 0, ...tested });
        Object.assign(provider, { models: ['model-a', 'model-b'], imageModels: ['model-img'], defaultModel: 'model-a', ready: true });
        return json({ ...state(model), result: { ok: true, models: provider.models } });
      }
      return json(state(model));
    }
    const app = href.match(/\\/api\\/projects\\/([^/]+)\\/ai$/)?.[1];
    const ai = app && apps.get(decodeURIComponent(app));
    if (ai) {
      if (init.method === 'PUT') {
        window.__calls.push({ action: 'ai/put', body });
        if (window.__holdNextAiPut) { const wait = window.__holdNextAiPut; window.__holdNextAiPut = null; await wait; }
        if (window.__externalAiEdit) { ai.settings = { ...ai.settings, ...window.__externalAiEdit }; ai.revision++; window.__externalAiEdit = null; }
        if (window.__forceAiConflict || body.revision !== ai.revision) return json({error: "The app's AI settings changed; reload before saving."},409);
        ai.settings = body.settings; ai.revision++;
      }
      // A test may hold the reads (window.__holdAiReads, a promise), refuse them as the panel does an unreadable file
      // (window.__aiReadRefused), take the provider's key away (window.__aiNoKey; the reason is the Agents plugin's own),
      // answer as the panel does while its plugin services are away (window.__aiServicesAway), counting those answers, or
      // list other saved keys (window.__aiKeys). A test may also start from saved settings (window.__aiSettings).
      else if (window.__holdAiReads) await window.__holdAiReads;
      if (window.__aiReadRefused && init.method !== 'PUT') return json({ error: "The app's AI settings cannot be read; review config/projects/sample/run-ai.json" }, 409);
      if (window.__aiServicesAway && init.method !== 'PUT') { window.__aiAwayAnswers = (window.__aiAwayAnswers || 0) + 1; return json({ ...ai, providers: [], available: false, reason: 'The AI plugin is off or unavailable.', servicesAbsent: true, servicesRecovery: window.__aiServicesRecovery ?? null }); }
      const storage = ai.settings.storage || 'this-pc';
      const base = [{ id: 'example-ai', label: 'Example AI', keys: window.__aiKeys ?? [{ id: 'k1a2b3c4d', name: 'SHOWROOM_AI' }], models: window.__appModels ?? ['model-a', 'model-b'], defaultModel: window.__appDefaultModel ?? 'model-a', imageModel: '', canImage: true }];
      const presence = app === 'sample' && window.__storeProviders ? window.__storeProviders : { 'this-pc': !window.__aiNoKey, cloudflare: !window.__aiNoKey && stores.cloudflare.storage.state === 'ready' };
      const storeOffers = window.__storeOfferOverrides ?? Object.fromEntries(Object.entries(stores).map(([id, model])=>[id, window.__linkAppAi
        ? model.storage.state === 'ready' ? model.providers.map(p=>({...p,keys:p.keys.filter(k=>k.enabled!==false)})).filter(p=>p.keys.length) : []
        : presence[id] === null ? null : presence[id] ? base : []]));
      const storeProviders = Object.fromEntries(Object.entries(storeOffers).map(([id, offer])=>[id,offer===null?null:!!offer.length]));
      const providers = storeOffers[storage] ?? [];
      const packagingWarning = !ai.settings.enabled ? null : storage === 'this-pc' ? 'local-storage'
        : sessionStorage.getItem('fixtureAiRelay') ? null : 'relay-not-configured';
      return json({ ...ai, providers, available: !!providers.length, ...(window.__followRelayPackaging ? { packagingWarning } : {}), storageChosen: !!(ai.settings.provider || ai.settings.key || ai.settings.storage === 'cloudflare'),
        ...(window.__legacyAppAi ? {} : { storeProviders, storeOffers }), storageOptions: storageOptions(), disabledKeys: window.__aiDisabledKeys });
    }
    return real(...args);
  };
})();`;
