## Why

Apps can be published to a local test address and to one Git-hosted production site. Teams whose hosting is a
Microsoft Azure subscription cannot publish from the panel at all. They need the same publish, update, activate,
delete and unpublish flow against their own Azure account, signed in as themselves.

## What Changes

- A new bundled publisher plugin, `embedded/plugins/publisher-azure`, off by default. It publishes WebXR apps to the
  static website of an Azure Storage account and implements the complete versioned-release capability, so the
  Publish tab's Live version, Next version, Activate, Delete and Unpublish work as they do for the existing
  publishers.
- The Publish tab gets no new controls. The plugin adds one entry to the Publisher dropdown. A signed-out or
  incomplete destination uses the existing "not configured" block with its Configure link, drawn with a warning
  outline and normal text; failures keep the error outline with normal text.
- Sign-in, sign-out and the destination live on the plugin's Settings page. Sign-in runs the Azure command-line
  tool's interactive browser login as a panel job; that tool keeps the tokens. The panel stores no credential.
- The publisher contract gains an optional `account` capability (status, sign in, sign out) that any publisher may
  declare; publishers without it are unchanged.
- The publisher contract gains optional setup hooks (`setupStatus`, `setup`), mirroring the packager setup contract.
  A plugin with a missing prerequisite shows the existing Install button and Prerequisite chip on its Settings page;
  Install runs as a background job with the shared progress dialog and is confirmed by re-checking, never by exit code.
  The Azure plugin uses it to install the Azure command-line tool through the system package manager.
- Plugin config gains a `choice` field whose options the plugin supplies at runtime, optionally depending on another
  field. The Azure plugin uses it for Subscription and Storage account.
- The Publisher dropdown's existing status marks gain one use: a warning mark on a destination that needs attention
  (signed out, incomplete, or deployed but unreachable).

The approved screens are in `ui-proposal.html` next to this file: the plugin Settings page, the Publisher entry, the
not-configured and failure blocks, and the unchanged published state.

Decisions taken with the maintainer:
- Hosting is the Storage account static website, not a whole-site deployment service or a running web server.
- Sign-in goes through the Azure command-line tool in this change. A built-in sign-in can replace it later behind
  the same `account` capability without changing the UI.
- One storage account per workspace. The plugin picks an existing account and may switch on its website hosting; it
  never creates a subscription, resource group or storage account.
- The maintainer explicitly approved this named public integration in `embedded/plugins/`, as
  `docs/confidentiality.md` requires for a concrete integration. The engine stays generic: it reaches the plugin
  only through the publisher contract and the two neutral additions above.

## Capabilities

### New Capabilities

- `publisher-accounts`: the optional publisher account contract, the optional publisher setup prerequisite, how a signed-out publisher appears on the Publish
  tab and in Settings, and plugin-supplied choice fields in plugin config.
- `azure-publisher`: the bundled Azure publisher: enabling, sign-in, destination, publication layout, versioned
  releases, conflict protection, verification and failure recovery.

### Modified Capabilities

None.

## Impact

- `packages/control-panel/src/publishers.ts`, plugin settings/config handling and `server.ts` routes; `ui/pages/app.js`,
  the settings UI and `design-system.css` (warning variant of the publication result block), with a Design gallery
  case.
- New `embedded/plugins/publisher-azure/` with its tests in the embedded test lane. No npm dependency is added.
- `docs/publisher-plugins.md`, `docs/embedded-extensions.md`, a plugin README and `README.md`.
- No change for existing publishers, manifests or published sites. Everything the plugin publishes is public, like
  the existing production destination.
- Not included: viewer login protection, custom domain or content delivery setup, creating Azure resources, moving
  existing publications, launcher listing from the new site, and unattended publishing without a signed-in person.
