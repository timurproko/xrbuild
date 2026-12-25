# Proposal

## Why

Apps run from XR Build can use AI, but a packaged station, desktop or headset app and a published page cannot: the only way to reach a provider is a key, and a key must never sit in a package. People need packaged apps to use AI while the keys stay in their own account.

## What Changes

- Add a relay: a small Cloudflare Worker with one Durable Object, deployed to the person's own account from Settings > Agents after a consent that names the price. It alone holds the AI Gateway token, and the gateway holds the provider keys.
- Each app makes a device pass on first open: a P-256 key that cannot be exported. It registers the public half, a name and a platform, signed by the pass. Every call is signed over its body, time and a nonce; the relay refuses stale, replayed, tampered and unknown calls.
- Provisioning is visible: installed apps are approved at once or wait, by a setting; published pages always wait with a 4-character code. Settings > Agents lists devices with Allow, Deny and Revoke.
- Build stamps the relay address and app id into a package; the relay is told the app's provider, model and limits first.
- The first iteration does not add a 24-hour approval window, a device cap or monthly budgets; the per-call and per-minute limits the app already has are enforced.

## Capabilities

### Modified Capabilities

- `agents`: the relay, its setup, device provisioning and the Settings > Agents relay card.
- `app-runtime`: a packaged app or published page calls AI through the relay.

## Impact

`embedded/plugins/agents` (relay code, setup, panel operations), `@app/runtime` (relay client and stamp), the panel's package and publication builds, Settings > Agents. Packages carry only the relay address and app id. No key, token or private key is in a package, the repository, a log or a setting. Stations and desktops use the same non-extractable browser key as headsets until a native TPM-backed pass is built.
