// The panel's entry point: the Azure destination with its sign-in, its prerequisite (the command-line tool, then
// website hosting) and the subscription and storage account choices of Settings.
import { createCli } from './cli.mjs';
import { createAccount } from './account.mjs';
import { installPlan, runInstall } from './install.mjs';
import { createManagement, parseAccountId, validSubscription, DATA_ROLE } from './management.mjs';
import { createBlobStorage } from './storage.mjs';
import { createAzurePublisher } from './publisher.mjs';

const PLACEHOLDER = 'https://unconfigured.invalid';
const text = (values, key) => typeof values?.[key] === 'string' ? values[key].trim() : '';
function plainOrigin(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash ? u.origin : null; } catch { return null; }
}

/** The pieces a destination needs; tests replace the tool, the installer, the network and the storage. */
function parts(deps) {
  const cli = deps.cli ?? createCli();
  const account = createAccount(cli);
  return { cli, account, management: deps.management ?? createManagement(account, { fetch: deps.fetch }), plan: deps.installPlan ?? (() => installPlan()), run: deps.runInstall ?? runInstall };
}

/**
 * Where the destination stands, read live: the tool, the sign-in, the chosen account, its website hosting and the
 * user's right to write blobs. Read-only and never interactive.
 */
async function readiness({ cli, account, management, plan }, values) {
  if (!cli.installed()) {
    const { plan: install, reason } = plan();
    return { setup: install ? { state: 'setup-required', reason: `The Azure command-line tool signs you in to Azure. Install adds it with ${install.name}; Windows may ask for administrator approval.` } : { state: 'blocked', reason } };
  }
  const status = await account.status();
  if (status.state !== 'signedIn') return { setup: { state: 'ready' }, problem: status.state === 'signedOut' ? 'Sign in to Azure in Settings to publish here.' : status.problem };
  const subscription = text(values, 'subscription'), accountId = parseAccountId(text(values, 'storageAccount'));
  if (!validSubscription(subscription) || !accountId) return { setup: { state: 'ready' }, problem: 'Choose a subscription and a storage account in Settings, then save.' };
  if (accountId.subscription !== subscription.toLowerCase()) return { setup: { state: 'ready' }, problem: 'The storage account belongs to another subscription. Choose it again in Settings.' };
  try {
    const endpoints = await management.endpoints(accountId.id);
    if (!(await management.canWriteBlobs(accountId.id))) return { setup: { state: 'ready' }, problem: `You cannot write files to ${accountId.name}. Ask for the ${DATA_ROLE} role on it, then refresh.` };
    if (!(await management.websiteEnabled(endpoints.blob)))
      return { setup: { state: 'setup-required', reason: `Static website hosting is off for ${accountId.name}. Enable it to publish here; everything published is public.`, action: 'Enable website hosting' }, endpoints, accountId };
    const publicOrigin = text(values, 'publicOrigin');
    if (publicOrigin && !plainOrigin(publicOrigin)) return { setup: { state: 'ready' }, problem: 'The public address must be a plain HTTPS address such as https://apps.example.' };
    return { setup: { state: 'ready' }, endpoints, accountId, origin: publicOrigin ? plainOrigin(publicOrigin) : endpoints.web };
  } catch (error) {
    return { setup: { state: 'ready' }, problem: error.message };
  }
}

function unconfigured(problem) {
  const reject = async () => { throw Error(problem); };
  return { name: 'azure', label: 'Azure', origin: PLACEHOLDER, routePrefix: 'apps', configured: false, configurationProblem: problem,
    validate: () => [{ field: 'publisher', message: problem }], status: async (publication) => ({ state: 'unavailable', selectedUrl: `${PLACEHOLDER}/apps/${publication.slug}/`, error: problem }),
    publish: reject, unpublish: reject, releases: { catalog: reject, publish: reject, activate: reject, delete: reject } };
}

export async function createPublisher(context, deps = {}) {
  const values = context?.config?.values ?? {};
  const p = parts(deps);
  const state = await readiness(p, values);
  let publisher;
  if (state.origin) {
    try {
      publisher = createAzurePublisher({ origin: state.origin, routePrefix: text(values, 'routePrefix') || 'apps', verifyTimeoutMs: values.verifyTimeoutMs },
        { storage: deps.storage ?? createBlobStorage({ endpoint: state.endpoints.blob, account: p.account, fetch: deps.fetch }), fetch: deps.fetch, sleep: deps.sleep, now: deps.now });
    } catch (error) { publisher = unconfigured(`Configure Azure in Settings: ${error.message}.`); }
  } else publisher = unconfigured(state.problem ?? state.setup.reason ?? 'Finish setting up Azure in Settings.');
  return {
    ...publisher,
    account: p.account,
    // Read live, so the panel's re-check after Install or Enable sees the new state.
    async setupStatus() { return (await readiness(p, values)).setup; },
    async setup({ log, signal }) {
      const now = await readiness(p, values);
      if (now.setup.state === 'ready') return log('Nothing to set up.');
      if (now.setup.state === 'blocked') throw Error(now.setup.reason);
      if (!p.cli.installed()) {
        const { plan, reason } = p.plan();
        if (!plan) throw Error(reason);
        log(`Installing the Azure command-line tool with ${plan.name}.`);
        await p.run(plan, { log, signal });
        if (!p.cli.installed()) throw Error('The Azure command-line tool was not found after installing. Restart XR Build if Windows asked for a restart of apps.');
        return log('The Azure command-line tool is installed. Sign in next.');
      }
      log(`Turning static website hosting on for ${now.accountId.name}.`);
      await p.management.enableWebsite(now.endpoints.blob);
      log('Static website hosting is on.');
    },
  };
}

/** Options of the subscription and storage account fields, for the signed-in account; `values` holds the draft. */
export function createConfigChoices(deps = {}) {
  return async function configChoices(_context, key, values) {
    const p = parts(deps);
    if (!['subscription', 'storageAccount'].includes(key)) return { options: [] };
    if (!p.cli.installed()) return { options: [], problem: 'Install the Azure command-line tool above first.' };
    const status = await p.account.status();
    if (status.state !== 'signedIn') return { options: [], problem: status.state === 'signedOut' ? 'Sign in to Azure above to list your subscriptions.' : status.problem };
    try {
      if (key === 'subscription') {
        const options = await p.management.subscriptions();
        return options.length ? { options } : { options, problem: 'This account has no enabled subscription.' };
      }
      const subscription = text(values, 'subscription');
      if (!validSubscription(subscription)) return { options: [], problem: 'Choose a subscription first.' };
      const options = await p.management.storageAccounts(subscription.toLowerCase());
      return options.length ? { options } : { options, problem: 'This subscription has no general-purpose v2 storage account. Create one in the Azure portal; XR Build creates no Azure resources.' };
    } catch (error) {
      return { options: [], problem: error.message };
    }
  };
}
export const configChoices = createConfigChoices();
