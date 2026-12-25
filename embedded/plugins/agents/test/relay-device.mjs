// A stand-in packaged device for relay tests: a real P-256 key signing the real protocol with WebCrypto.
import { HEADERS, deviceIdOf, signingString, toBase64Url } from '../relay/protocol.mjs';

export async function standInDevice({ app = 'planet', name = 'Test PC', platform = 'station' } = {}) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const key = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
  const id = await deviceIdOf(key);
  const nonceOf = () => toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  /** `overrides` lets a test send a stale time, a reused nonce or a body that differs from the signed one. */
  async function signed(address, path, payload, overrides = {}) {
    const body = overrides.rawBody ?? JSON.stringify(payload), time = overrides.time ?? Date.now(), nonce = overrides.nonce ?? nonceOf();
    const text = await signingString({ method: 'POST', path, app: overrides.app ?? app, device: id, time, nonce, body: overrides.signedBody ?? body });
    const signature = toBase64Url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(text)));
    return fetch(`${address}${path}`, { method: 'POST', body, headers: { [HEADERS.app]: overrides.app ?? app, [HEADERS.device]: id, [HEADERS.time]: String(time), [HEADERS.nonce]: nonce, [HEADERS.signature]: signature } });
  }
  return {
    id, app, key, name, platform,
    register: (address, overrides) => signed(address, '/v1/register', { app, name, platform, key }, overrides),
    call: (address, payload, overrides) => signed(address, '/v1/ai', payload, overrides),
  };
}
