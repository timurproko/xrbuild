# Proposal

## Why

XR Build apps and panel features have no way to use an AI model. People already hold provider accounts and API keys, and want to choose which provider and model each app uses, with the keys kept off their projects and out of every package.

## What Changes

- Add an embedded, on-by-default Agents plugin that tests, stores and uses provider API keys. Providers and key stores are adapters that declare their own settings, so a later one is one adapter.
- Providers: those that speak a common chat-completions protocol, and those with their own message protocol. Each tests a key, lists models, chats (text, JSON schema, input images, streaming) and makes images where the provider offers them.
- Key storage is a list. A cloud key store comes first: signing in uses OAuth with PKCE, each tested key is saved to the account's write-only secret store as a gateway provider key, and calls go through that gateway. This PC keeps keys in Windows Credential Manager.
- Add Settings > Agents: a Key storage section, an Add provider picker built like the Hands Add layer picker, and one card per provider like a Hands layer card.
- Add a versioned agents contract in core for panel features and the app route.
- Add `ai.available()`, `ai.chat()` and `ai.image()` to `@app/runtime`, reaching the panel over the existing run link, and an AI tab in each app's Runtime card with Allow AI off by default.
- Show the plugin with a robot glyph drawn with the detail tint, through a `glyphDetail` manifest flag.

## Capabilities

### New Capabilities

- `agents`: provider and key-storage adapters, key handling, Settings > Agents and the versioned contract.

### Modified Capabilities

- `app-runtime`: apps may ask the panel for an AI answer or image during a run started from XR Build.
- `control-panel`: each app's Runtime card gains an AI tab.

## Impact

`embedded/plugins/agents`, the panel extension host, the panel server's app route and per-app project route, the Settings and Plugins pages, the Runtime card's sections and `@app/runtime`. Keys never reach plugin settings, pages, logs, jobs or packages. Outside a run started from XR Build, `ai.available()` answers false until a later change adds packaged apps. Live use of a provider or a cloud account needs the person's own keys and account.
