// The Azure management API, read-only except for the explicit "Enable website hosting" action: subscriptions,
// storage accounts, the account's website endpoint and whether the signed-in user may write blobs to it.
import { MANAGEMENT_RESOURCE, STORAGE_RESOURCE } from './account.mjs';

const ARM = 'https://management.azure.com';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCOUNT_ID = /^\/subscriptions\/([0-9a-f-]{36})\/resourceGroups\/([\w.()-]{1,90})\/providers\/Microsoft\.Storage\/storageAccounts\/([a-z0-9]{3,24})$/i;
export const BLOB_WRITE = 'Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write';
export const DATA_ROLE = 'Storage Blob Data Contributor';
const text = (value, max) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '';

/** A storage account resource ID as saved in config, or null. */
export function parseAccountId(value) {
  const match = typeof value === 'string' ? ACCOUNT_ID.exec(value) : null;
  return match ? { id: value, subscription: match[1].toLowerCase(), resourceGroup: match[2], name: match[3].toLowerCase() } : null;
}
export const validSubscription = (value) => typeof value === 'string' && GUID.test(value);

/** Whether an Azure permission pattern (with `*` wildcards) grants an action. */
const grants = (pattern, action) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&')).join('.*')}$`, 'i').test(action);
/** The effective data actions of `GET …/providers/Microsoft.Authorization/permissions`: allowed minus not-allowed. */
export function allowsBlobWrite(permissions) {
  const entries = Array.isArray(permissions?.value) ? permissions.value : [];
  return entries.some((entry) => (entry?.dataActions ?? []).some((p) => typeof p === 'string' && grants(p, BLOB_WRITE))
    && !(entry?.notDataActions ?? []).some((p) => typeof p === 'string' && grants(p, BLOB_WRITE)));
}

/** `<StaticWebsite><Enabled>true</Enabled>` of the blob service properties. */
export const websiteEnabled = (xml) => /<StaticWebsite>[\s\S]*?<Enabled>\s*true\s*<\/Enabled>/i.test(String(xml));

export function createManagement(account, { fetch: fetchImpl = globalThis.fetch } = {}) {
  async function arm(subscription, route, { method = 'GET', body } = {}) {
    const token = await account.token(MANAGEMENT_RESOURCE, subscription);
    const response = await fetchImpl(`${ARM}${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), redirect: 'error' });
    const answer = await response.json().catch(() => null);
    if (!response.ok) throw Error(armError(response.status, answer));
    return answer;
  }
  async function paged(subscription, route) {
    const items = [];
    let next = route;
    for (let page = 0; next && page < 20; page++) {
      const answer = await arm(subscription, next);
      items.push(...(Array.isArray(answer?.value) ? answer.value : []));
      next = typeof answer?.nextLink === 'string' && answer.nextLink.startsWith(`${ARM}/`) ? answer.nextLink.slice(ARM.length) : null;
    }
    return items;
  }
  async function blobService(endpoint, { method = 'GET', body } = {}) {
    const token = await account.token(STORAGE_RESOURCE);
    const response = await fetchImpl(`${endpoint}?restype=service&comp=properties`, { method, redirect: 'error',
      headers: { authorization: `Bearer ${token}`, 'x-ms-version': '2023-11-03', ...(body ? { 'content-type': 'application/xml' } : {}) }, body });
    const answer = await response.text();
    if (!response.ok) throw Error(response.status === 403 ? 'You may not read or change website hosting of this storage account. Ask for the Storage Account Contributor role on it, or turn static website on in the Azure portal.' : `Azure Storage answered ${response.status}.`);
    return answer;
  }
  return {
    async subscriptions() {
      const items = await paged(undefined, '/subscriptions?api-version=2022-12-01');
      return items.filter((item) => validSubscription(item?.subscriptionId) && item.state !== 'Disabled')
        .map((item) => ({ value: item.subscriptionId.toLowerCase(), label: text(item.displayName, 120) || item.subscriptionId, detail: item.subscriptionId.toLowerCase() }));
    },
    /** Storage accounts that can host a static website (general-purpose v2 and block blob). */
    async storageAccounts(subscription) {
      if (!validSubscription(subscription)) throw Error('Choose a subscription first.');
      const items = await paged(subscription, `/subscriptions/${subscription}/providers/Microsoft.Storage/storageAccounts?api-version=2023-05-01`);
      return items.filter((item) => parseAccountId(item?.id) && ['StorageV2', 'BlockBlobStorage'].includes(item.kind))
        .map((item) => { const id = parseAccountId(item.id); return { value: item.id, label: id.name, detail: `${text(item.location, 40)} · ${id.resourceGroup}` }; });
    },
    /** The chosen account's blob and website endpoints. */
    async endpoints(accountId) {
      const id = parseAccountId(accountId);
      if (!id) throw Error('The storage account is invalid. Choose it again in Settings.');
      const resource = await arm(id.subscription, `${accountId}?api-version=2023-05-01`);
      const blob = text(resource?.properties?.primaryEndpoints?.blob, 200), web = text(resource?.properties?.primaryEndpoints?.web, 200);
      const valid = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } };
      if (!valid(blob) || !valid(web)) throw Error(`${id.name} has no website endpoint. Choose a general-purpose v2 storage account.`);
      return { blob: new URL(blob).origin, web: new URL(web).origin };
    },
    async canWriteBlobs(accountId) {
      const id = parseAccountId(accountId);
      return allowsBlobWrite(await arm(id.subscription, `${accountId}/providers/Microsoft.Authorization/permissions?api-version=2022-04-01`));
    },
    async websiteEnabled(blobEndpoint) { return websiteEnabled(await blobService(blobEndpoint)); },
    /** The explicit Settings action: turns static website hosting on, with index.html as the index document. */
    async enableWebsite(blobEndpoint) {
      await blobService(blobEndpoint, { method: 'PUT', body: '<?xml version="1.0" encoding="utf-8"?><StorageServiceProperties><StaticWebsite><Enabled>true</Enabled><IndexDocument>index.html</IndexDocument></StaticWebsite></StorageServiceProperties>' });
    },
  };
}

function armError(status, answer) {
  const message = text(answer?.error?.message, 240);
  if (status === 401) return 'The Azure sign-in expired. Sign in again in Settings.';
  if (status === 403) return `Azure refused access${message ? `: ${message}` : '.'}`;
  return `Azure answered ${status}${message ? `: ${message}` : '.'}`;
}
