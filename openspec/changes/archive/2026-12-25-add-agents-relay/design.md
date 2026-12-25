# Design

## Relay

One Worker routes everything to one SQLite Durable Object. The Durable Object serialises calls, so a nonce is checked and remembered with nothing between. The same `createRelay` code runs in the Durable Object and in a Node server used by tests. The Worker holds secrets as bindings: the gateway token, an admin token, and the gateway address as plain text.

## Signed calls

A call is signed with ECDSA P-256 over `app-relay-v1`, method, path, app id, device id, time, nonce and the SHA-256 of the body. The device id is the first 32 hex digits of the key's RFC 7638 thumbprint, so it cannot be claimed for another key. A call is refused when its time is more than two minutes from the relay's, when its nonce was seen, when the signature does not match the registered key, or when the device does not belong to the app. Registration is signed by the new key, proving the device holds it.

## Provisioning and limits

A device is approved, waiting, denied or revoked. Platform is self-reported, so a copy of a package can register as an installed app; the New devices setting lets the person choose to approve each device instead. Published pages always wait. A waiting device shows a 4-character code the person matches in Settings > Agents. The relay also bounds waiting devices (20) and devices (500) per app.

Enforced per call: provider and model must be the app's own, tokens per call are clamped to the app's setting, and calls per minute are counted per device. Token counts per device and month are kept; no prompt, answer or key is stored.

## Setup and secrets

Settings > Agents deploys the Worker with the Cloudflare sign-in of the key store. Setup needs a few more permissions than keys do, so it asks for them in its own sign-in step. The admin token lives only in Windows Credential Manager; the gateway token exists only as a Worker secret. The state file holds the relay address and script name.

## Not in this change

The 24-hour approval window after each AI-enabled build, the 10-device cap and monthly device and app budgets; a TPM-backed pass for stations and desktops through a native host call; recognising a headset's installed page and upgrading its platform from page to headset. Setup has been run only against a local stand-in, not a live account.
