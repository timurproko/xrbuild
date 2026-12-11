import fs from 'node:fs/promises';
import path from 'node:path';
const META = '<meta name="app-xr-start-policy" content="1">';
/** Compatibility declaration only, not a security capability or evidence of device XR support. */
export function hasXrStartPolicy(html: string): boolean {
 return (html.match(/<meta\b[^>]*>/gi) ?? []).some(tag => /\bname\s*=\s*(["'])app-xr-start-policy\1/i.test(tag) && /\bcontent\s*=\s*(["'])1\1/i.test(tag));
}
/** Stamp only an authored declaration or a current emitted runtime marker, never blindly bless old JS. */
export async function xrStartPolicyDocument(html: string, root: string, files: readonly string[]): Promise<string> {
 if (hasXrStartPolicy(html)) return html;
 let capable = /__APP_XR_START_POLICY__["']?\s*[:=]\s*1\b/.test(html), scanned = 0;
 for (const relative of files) {
  if (capable) break;
  if (!/\.[cm]?js$/i.test(relative)) continue;
  const file = path.join(root, relative), stat = await fs.stat(file);
  if (stat.size > 8 * 1024 * 1024 || scanned + stat.size > 32 * 1024 * 1024) continue;
  scanned += stat.size;
  capable = /__APP_XR_START_POLICY__["']?\s*[:=]\s*1\b/.test(await fs.readFile(file, 'utf8'));
 }
 if (!capable) return html;
 return /<head(?:\s[^>]*)?>/i.test(html) ? html.replace(/<head(?:\s[^>]*)?>/i, head => head + META) : META + html;
}
export async function checkPublishedXrStartPolicy(address: string, request: typeof fetch = fetch): Promise<void> {
 const guidance = 'Update the app runtime, rebuild and republish before building its headset launcher: the published page must support the Headset start-mode policy.';
 const url = new URL(address);
 if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error(guidance);
 const response = await request(url.href, { signal: AbortSignal.timeout(8000), redirect: 'follow', headers: { accept: 'text/html' } });
 if (!response.ok || response.url && new URL(response.url).href !== url.href || !response.body) { await response.body?.cancel(); throw new Error(guidance); }
 const reader = response.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
 try {
  while (true) { const result = await reader.read(); if (result.done) break; size += result.value.byteLength; if (size > 2 * 1024 * 1024) throw new Error(guidance); chunks.push(result.value); }
 } finally { await reader.cancel(); reader.releaseLock(); }
 const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
 if (!hasXrStartPolicy(new TextDecoder().decode(bytes))) throw new Error(guidance);
}
