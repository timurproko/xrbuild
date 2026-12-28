// Public Cloudflare API: Secrets Store uses page/per_page and optional result_info; AI Gateway provider_configs
// publishes page/per_page but its success envelope need not include result_info. Neither supplies a reliable,
// resource-specific item-404 code, so prove absence from a complete, unfiltered list under the recorded parent.
const PAGE_SIZE = 100, MAX_PAGES = 100;
const whole = value => Number.isSafeInteger(value) && value >= 0;
export const secretStatus = value => ['active', 'pending', 'deleted'].includes(value) ? value : value === undefined ? '-' : 'unknown';

export function keyCheckDiagnostic(kind, response, status = '-') {
  const { status: http, code } = response ?? {};
  console.warn(`[AI] Cloudflare key check inconclusive: resource=${kind} http=${whole(http) ? http : '-'} code=${whole(code) ? code : '-'} status=${status}.`);
}

const invalid = (status, json) => Object.assign(new Error('Invalid Cloudflare inventory answer'), {
  cloudflare: { status, code: json?.errors?.[0]?.code },
});
function resultOf({ json, status }) {
  if (status !== 200 || json?.success !== true || (json.errors !== undefined && (!Array.isArray(json.errors) || json.errors.length))) throw invalid(status, json);
  return json.result;
}

export async function confirmedParent(request, path, id, kind) {
  try {
    const response = await request(path), result = resultOf(response);
    if (!id || result?.id !== id) throw invalid(response.status, response.json);
    return { ok: true };
  } catch (error) {
    keyCheckDiagnostic(kind, error?.cloudflare);
    return { ok: false, missing: error?.cloudflare?.status === 404 };
  }
}

export async function completeKeyList(request, path, kind, storeId) {
  try {
    const items = new Map();
    let total, pages;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const response = await request(`${path}?page=${page}&per_page=${PAGE_SIZE}`), data = resultOf(response);
      const { json, status } = response, info = json.result_info;
      if (!Array.isArray(data) || data.length > PAGE_SIZE || (info !== undefined && (!info || typeof info !== 'object' || Array.isArray(info)))) throw invalid(status, json);
      if (info) {
        if ((info.page !== undefined && info.page !== page) || (info.count !== undefined && info.count !== data.length)) throw invalid(status, json);
        if (info.total_count !== undefined) {
          if (!whole(info.total_count) || (total !== undefined && total !== info.total_count)) throw invalid(status, json);
          total = info.total_count;
        }
        if (info.total_pages !== undefined) {
          if (!whole(info.total_pages) || (pages !== undefined && pages !== info.total_pages)) throw invalid(status, json);
          pages = info.total_pages;
        }
      }
      for (const item of data) {
        if (typeof item?.id !== 'string' || !item.id || items.has(item.id) || (storeId && item.store_id !== undefined && item.store_id !== storeId)) throw invalid(status, json);
        items.set(item.id, item);
      }
      if (total !== undefined && items.size > total) throw invalid(status, json);
      if (!data.length || page === pages || (pages === undefined && total !== undefined && items.size === total)) {
        if ((pages !== undefined && Math.max(1, pages) !== page) || (total !== undefined && items.size !== total) || (pages === 0 && items.size)) throw invalid(status, json);
        return items;
      }
      if (page === MAX_PAGES) throw invalid(status, json);
    }
  } catch (error) { keyCheckDiagnostic(kind, error?.cloudflare); }
  return null; // No evidence from a partial inventory, even if a candidate was seen on an earlier page.
}
