# Proposal

## Why

Launcher and UI Kit are live on the production site, yet their Publish tabs showed "Not live" or "publication ID is invalid". The embedded sources carry no publication identity, so opening Publish gave each app a new ID the site does not know. A publisher chosen while the first save was still running was also saved without that ID, and a workspace without the package associations the site serves showed a misleading "different version" reason.

## What Changes

- Adopt, once per workspace, the identity a configured destination's inventory already holds for the embedded Launcher (site root) and UI Kit (`ui-kit`). A new optional read-only `identities()` publisher capability lists them. An ID the Publish tab minted earlier is replaced.
- Write a publication whole when the shown manifest carries an ID the panel has not served yet, so a publisher chosen during the first save keeps the app's ID.
- Name a difference in the site's `assetlinks.json` when that, not the version, is why a published app is not live.

## Capabilities

### Modified Capabilities

- `control-panel`: Core app publication identity, publisher choice during the first save, not-live reason.

## Impact

`packages/control-panel` (`core-publication-adoption.ts`, `server.ts`, `publishers.ts`, the Publish save in `ui/`), the WebXR publisher plugin and `docs/publisher-plugins.md`.
