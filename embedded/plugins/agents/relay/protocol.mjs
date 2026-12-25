// The wire protocol between a packaged app and its relay. This file is the only definition of the signed string; the app's
// client (packages/runtime/src/relay-client.ts) builds the same string and a test checks the two agree.
// Names are neutral ("app", never the build tool's name) because the client ships inside packages.

export const PROTOCOL = 'app-relay-v1';
/** How far a call's time may differ from the relay's clock. Inside it a nonce is remembered, so a replay is refused. */
export const SKEW_MS = 120_000;
export const PLATFORMS = ['station', 'desktop', 'headset', 'page'];
export const HEADERS = { app: 'x-app-id', device: 'x-app-device', time: 'x-app-time', nonce: 'x-app-nonce', signature: 'x-app-signature' };

const encoder = new TextEncoder();
export const toBase64Url = bytes => { let text = ''; for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte); return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(bytes) { return hex(await crypto.subtle.digest('SHA-256', bytes)); }

/** What a pass signs: the request's method, path, app, device, time, nonce and a hash of the body bytes. */
export async function signingString({ method, path, app, device, time, nonce, body }) {
  return [PROTOCOL, method.toUpperCase(), path, app, device, String(time), nonce, await sha256Hex(typeof body === 'string' ? encoder.encode(body) : body)].join('\n');
}

const isCoordinate = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
/** Only the public half of a P-256 key, nothing else, so a private field sent by mistake is never stored. */
export function publicJwk(key) {
  if (!key || key.kty !== 'EC' || key.crv !== 'P-256' || !isCoordinate(key.x) || !isCoordinate(key.y)) return null;
  return { kty: 'EC', crv: 'P-256', x: key.x, y: key.y };
}

/** The device id: the first 16 bytes of the RFC 7638 thumbprint, in hex. */
export async function deviceIdOf(jwk) {
  return (await sha256Hex(encoder.encode(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })))).slice(0, 32);
}

export async function verifySignature(jwk, signature, text) {
  try {
    const key = await crypto.subtle.importKey('jwk', { ...jwk, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64Url(signature), encoder.encode(text));
  } catch { return false; }
}
