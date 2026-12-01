/** Unbound editor reads follow the current run. Bound reads/writes keep their original identity:
 * a stopped run must fail, never silently save into the idle preset or a replacement app. */
export function handsRuntimeRequests(send) {
  return async (method, body, endpoint = '/api/hands') => {
    const url = new URL(endpoint, 'http://panel.local');
    if (method === 'GET' && ['/api/hands', '/api/hands/postprocessing', '/api/hands/correction'].includes(url.pathname) && !url.searchParams.has('presetId')) {
      const target = await send('GET', null, '/api/hands/runtime');
      if (target.presetId) url.searchParams.set('presetId', target.presetId);
      endpoint = `${url.pathname}${url.search}`;
    }
    return send(method, body, endpoint);
  };
}
