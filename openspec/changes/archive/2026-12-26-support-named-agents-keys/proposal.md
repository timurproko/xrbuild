## Why

Agents keeps one key per AI provider, so every app that uses a provider spends the same key. People want several named keys for one provider, such as a separate key for one app, and want an app to keep using exactly the key it was given.

## What changes

- Let each added provider hold several named keys. In the cloud key store each key gets its own secret and its own gateway provider configuration, whose alias is the key's id; on This PC each key gets its own credential.
- Show one Saved keys row per key, with its own Test, Replace and Delete and its own monthly tokens, and keep Add key available on a provider that already has keys. The provider's first key is its default.
- Let an app's AI tab choose Provider default or one named key. Calls from runs started in the panel use that key, and the packaged-app relay uses the same choice for packages and published pages.
- Refuse a call whose chosen key is no longer saved, with a message saying how to fix it, and never send it with another key. The AI tab shows the missing choice as not available until another key is chosen.
- Keep the single key saved by the earlier version as each provider's default key, with no cloud change, and update an existing relay in place so it can route keys.
- Keep a saved key's three-dot menu open on the click that opens it. A page-wide menu close hid it at once, so Test, Replace and Delete could not be chosen.

## Capabilities

### Modified Capabilities

- `agents`: several named keys per provider, per-key usage and actions, key-aware calls and relay routing.
- `control-panel`: the app AI tab chooses the provider key.

## Impact

- The Agents plugin's service, both key stores, the relay and its panel side, the panel's app AI route and settings file, the Settings > Agents page, the app AI tab and their tests.
- Packages keep carrying only the relay address and app id. No new cloud permission; the relay update uses the permissions its setup already asked for.
