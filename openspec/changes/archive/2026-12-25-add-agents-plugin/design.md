# Design

## Boundaries

Core knows roles, never provider names: a provider id the plugin lists, a model it offers, and the shapes in `agents-contract.ts`. The plugin exposes two things on its panel-extension instance: `request(action, method, body)` for the Settings page, and an `agents` service (`availability`, `chat`, `image`) for in-process callers. Core finds the service through the extension host and refuses when the plugin is disabled or the service shape is wrong.

## Keys

A key is typed into a masked field, sent in one request body to the plugin, tested with the provider, and only then stored. A failed replacement leaves the old key in place. The page forgets the typed value on submit. Keys are never part of plugin settings, `xrb-plugins.json`, state returned to a page, logs, job output or packages.

- This PC: Windows Credential Manager generic credentials for this user, written by a small helper process that receives the secret outside its command line.
- Cloud key store: OAuth authorization code flow with PKCE against a private client in the person's account. The refresh token is the only secret kept locally, in Credential Manager. Provider keys go to the account's write-only secret store as gateway provider keys and are never read back, so calls go through the gateway. Signing out keeps the keys and only stops their use until the next sign-in. Switching from This PC moves its keys to the cloud store; switching to This PC asks for confirmation and removes the keys, because the cloud store returns none.

## Apps

An app's AI settings (Allow AI, provider, model, tokens per call, calls per minute) are kept beside its working copy on this PC, off by default, never in a preset, manifest or package. The app reaches `POST /api/app-ai` with its run scope. The route applies the app's own limits, aborts the provider call when the run stops or the client leaves, and counts tokens per app and provider, never prompts or answers.

## Open items

The cloud store's sign-in returning to the local page is unconfirmed; the fallback is a command-line login run as a panel job. Creating the OAuth client and any gateway needs the person's consent.
