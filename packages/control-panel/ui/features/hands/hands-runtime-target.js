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

/** The server moves the first edit of a saved preset into Custom, so a request queued behind that edit still names the saved
 * preset and would copy its values over the edit. Until the editors reload, send such requests to Custom and answer them
 * under the saved preset's id, which is the id each editor captured when its action started. */
export function movedPreset() {
  let move = null, epoch = 0;
  const named = id => move && id === move.from ? move.to : id;
  return {
    // A choice of preset (clear) ends the move and invalidates every write already in flight: its late answer must not pull the
    // editors back to Custom over the choice. `epoch` is read when a write starts, `note` refuses once a choice has intervened.
    epoch() { return epoch; },
    note(from, to, started = epoch) { if (started !== epoch) return false; move = { from, to }; return true; },
    clear() { move = null; epoch += 1; },
    // Another browser changed the selection: keep the move only when the editors are being sent to the Custom it names.
    adopt(id) { if (!move || id !== move.to) this.clear(); },
    request(endpoint, body) {
      const url = new URL(endpoint, 'http://panel.local'), id = url.searchParams.get('presetId');
      const redirected = !!move && (id === move.from || body?.presetId === move.from);
      if (id) url.searchParams.set('presetId', named(id));
      return { redirected, endpoint: `${url.pathname}${url.search}`, body: body?.presetId ? { ...body, presetId: named(body.presetId) } : body };
    },
    answer(data, redirected) { return redirected && data && typeof data === 'object' ? { ...data, presetId: move?.from ?? data.presetId } : data; },
  };
}
