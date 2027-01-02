export const unanswered = status => !status || status >= 500 || [408, 425, 429].includes(status);

export async function media(port, route, signal, headers) {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, { signal, headers });
  if (!response.ok) throw Object.assign(new Error(`Read answered ${response.status}`), { status: response.status });
  return { status: response.status, type: response.headers.get('content-type'), bytes: Buffer.from(await response.arrayBuffer()) };
}
