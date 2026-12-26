// Shared request helpers. Every error message passes through `redact`, so a provider echoing a key never reaches a page or log.

export class CallError extends Error {
  constructor(message, status = 502, problem = message) { super(message); this.name = 'CallError'; this.status = status; this.problem = problem; }
}

/** Replaces each secret (and its URL-encoded form) in `text`. */
export function redact(text, secrets) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (!secret || secret.length < 6) continue;
    out = out.split(secret).join('[key]').split(encodeURIComponent(secret)).join('[key]');
  }
  return out;
}

const statusProblem = status => status === 401 || status === 403
  ? `The provider rejected this key (${status} ${status === 401 ? 'Unauthorized' : 'Forbidden'}).`
  : status === 429 ? 'The provider is rate limiting this key (429). Try again shortly.' : `The provider answered ${status}.`;

/** Reads a failed response into a CallError. The provider's own message is kept (short, key-free) because it names the real cause. */
export async function failure(response, secrets = []) {
  let detail = '';
  try {
    const text = await response.text();
    try { const json = JSON.parse(text); detail = json?.error?.message ?? json?.message ?? json?.errors?.[0]?.message ?? ''; } catch { /* not JSON */ }
  } catch { /* body unreadable */ }
  detail = redact(typeof detail === 'string' ? detail : '', secrets).replace(/\s+/g, ' ').slice(0, 200);
  const base = statusProblem(response.status);
  const error = new CallError(detail && ![401, 403].includes(response.status) ? `${base} ${detail}` : base, [401, 403, 429].includes(response.status) ? response.status : 502, base);
  error.upstreamStatus = response.status;
  return error;
}

/** fetch that turns network failures into a key-free CallError and keeps abort as an abort. */
export async function send(fetchImpl, url, init, secrets = []) {
  try { return await fetchImpl(url, init); }
  catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new CallError(`The provider could not be reached: ${redact(error?.cause?.code ?? error?.message ?? 'network error', secrets)}`, 502);
  }
}

/** Server-sent events: yields each `data:` payload string. */
export async function* sseData(response) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let at;
    while ((at = buffer.search(/\r?\n\r?\n/)) >= 0) {
      const block = buffer.slice(0, at);
      buffer = buffer.slice(at).replace(/^\r?\n\r?\n/, '');
      const data = block.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
      if (data) yield data;
    }
  }
}

export const joinUrl = (base, path) => `${String(base).replace(/\/+$/, '')}/${String(path).replace(/^\/+/, '')}`;
