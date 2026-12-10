// Load the panel's real published browser chart entry without importing a core implementation path.
const local = value => { try { const url = new URL(value); return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.pathname.startsWith('/charts/'); } catch { return false; } };
export async function resolve(specifier, context, next) {
  if (local(specifier)) return { url: specifier, shortCircuit: true };
  if (local(context.parentURL) && /^(\.\.?\/|\/)/.test(specifier)) {
    const url = new URL(specifier, context.parentURL).href;
    if (!local(url)) throw new Error('Chart module escaped its published HTTP entry');
    return { url, shortCircuit: true };
  }
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (!local(url)) return next(url, context);
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok || !response.headers.get('content-type')?.includes('javascript')) throw new Error(`Chart entry failed: ${url}: ${response.status}`);
  return { format: 'module', source: await response.text(), shortCircuit: true };
}
