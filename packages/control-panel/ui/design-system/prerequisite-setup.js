// Real shared component, simulated operations only. The case CSP also blocks all connections.
import { openSetupView } from '/mesh-setup-view.js';
import { setupHelpLink } from '/setup-help.js';
const defaults = {
  title: 'Install prerequisites', status: 'Choose your model archive. It stays on this computer.',
  details: 'This app uses optional models to draw the hand mesh.\n\nDownload the model archive with your own account, choose it below and press Install.\n\nWithout it the app still works and shows the hand skeleton only.',
  label: 'Model file (models.zip)', helpLink: { text: 'Download here', url: 'https://example.org/models' },
  fileName: 'models.zip', fileSize: 183920230, installing: 'Installing models…', done: 'Models are ready.', failed: 'Install failed. Choose a file and try again.',
};
function fixtureData() {
  const encoded = new URLSearchParams(location.hash.slice(1)).get('fixture');
  if (!encoded) return defaults;
  if (encoded.length > 16384) throw new Error('Local preview data is too large.');
  const value = JSON.parse(encoded);
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !Object.hasOwn(defaults, key))) throw new Error('Invalid local preview data.');
  for (const [key, text] of Object.entries(value)) {
    if (key === 'helpLink') { setupHelpLink(text); continue; }
    if (key === 'fileSize') { if (!Number.isSafeInteger(text) || text < 0) throw new Error('Invalid preview file size.'); continue; }
    if (typeof text !== 'string' || !text.trim() || text.length > (key === 'details' ? 2048 : 240)
      || /[\x00-\x08\x0b-\x1f\x7f<>]/.test(text)) throw new Error('Invalid preview text.');
  }
  return { ...defaults, ...value };
}
try {
  const data = fixtureData(), state = new URLSearchParams(location.search).get('state') ?? 'first-start';
  let finish;
  const adapter = {
    title: data.title, initialMessage: data.status, initialOutput: data.details, hideFileOnDone: true,
    plan: async () => ({ message: data.status, output: data.details, input: { label: data.label, accept: '.zip', helpLink: data.helpLink } }),
    choose: async () => ({ name: data.fileName, size: data.fileSize }),
    openHelp: async () => { document.documentElement.dataset.simulatedHelp = 'true'; },
    async install(file, update) {
      update({ message: data.installing, output: data.details });
      if (state === 'done') return { done: true, message: data.done };
      if (state === 'failed') return { done: false, retry: true, message: data.failed, output: data.failed };
      return new Promise(resolve => { finish = resolve; });
    },
    cancel: async () => { finish?.({ done: false, retry: true, message: 'Install cancelled.', output: data.details }); },
    hide: () => {}, error: () => ({ message: 'The simulated setup could not finish.', retry: true }),
  };
  void openSetupView({ adapter });
  // Drive public interactions rather than altering the component's markup, classes or styles.
  const waitFor = async predicate => {
    for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
    throw new Error('The shared setup view did not reach its preview state.');
  };
  await waitFor(() => !document.querySelector('[data-setup-file]').hidden);
  if (['file-chosen', 'installing', 'done', 'failed'].includes(state)) {
    document.querySelector('[data-setup-choose]').click();
    await waitFor(() => !document.querySelector('[data-setup-install]').disabled);
  }
  if (['installing', 'done', 'failed'].includes(state)) {
    document.querySelector('[data-setup-install]').click();
    await waitFor(() => state === 'done' ? document.querySelector('[data-setup-file]').hidden
      : state === 'failed' ? !document.querySelector('[data-setup-install]').hidden : !document.querySelector('[data-setup-cancel]').hidden);
  }
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error'); note.textContent = error.message; note.hidden = false;
}
