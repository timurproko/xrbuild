// A page's side of the app's Run settings, for tests that start something through the server: read the view, then act with its receipt.
export interface RunReply { status: number; json: any }
export function runSettingsClient(url: string) {
  const origin = new URL(url).origin;
  const request = async (method: string, route: string, body?: unknown): Promise<RunReply> => {
    const response = await fetch(new URL(route, origin), { method, headers: { origin, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, json: await response.json() };
  };
  const at = (id: string, rest: string) => `/api/projects/${encodeURIComponent(id)}/${rest}`;
  const ok = async (method: string, route: string, body?: unknown) => { const reply = await request(method, route, body); if (reply.status !== 200) throw new Error(`${method} ${route}: ${reply.status} ${JSON.stringify(reply.json)}`); return reply.json; };
  const view = (id: string) => ok('GET', at(id, 'portable-run'));
  return {
    request, view,
    /** Run, preview, publish, package or export with the current receipt. */
    act: async (id: string, action: string, body: object = {}): Promise<RunReply> => {
      const current = await request('GET', at(id, 'portable-run'));
      return current.status === 200 ? request('POST', at(id, action), { receipt: current.json.receipt, ...body }) : current;
    },
    /** Replace the app's whole saved choice on its current platform. */
    choose: async (id: string, values: object) => { const { platform, workingRevision } = await view(id); return ok('PUT', at(id, 'portable-run'), { action: 'write', platform, revision: workingRevision, values }); },
    platform: async (id: string, platform: string) => ok('PUT', at(id, 'active-run-slot'), { platform, revision: (await view(id)).slotRevision }),
    overlay: async (id: string, enabled: boolean) => ok('PUT', at(id, 'portable-run/overlay'), { enabled, revision: (await view(id)).localRevision }),
  };
}
