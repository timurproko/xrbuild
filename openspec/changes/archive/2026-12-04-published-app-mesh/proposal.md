# Proposal

## Why

Embed-off Hand packages already contain their tracker and CPU mesh, but the native host starts and admits mesh only for local content. Enable the package's selected published app without giving foreign pages, frames or other apps on its origin access to the local hand module.

## What Changes

- Freeze canonical published HTTPS URL, exact origin, app identity and document route in the same checked portable configuration as provider/profile/mesh settings at Build; retain final artifact hash reconciliation.
- Admit only the owning host's selected app in its own top-frame document. Issue ephemeral host/page/route/consumer-epoch capabilities after admission, retire them on navigation, redirects, context loss and shutdown, and refuse cross-frame access and credential replay.
- Exchange the existing bounded final-pose and optional-geometry protocol through a document-authenticated native page bridge for published content. Exercise actual CEF HTTPS-to-loopback and local-network policy without security exemptions; never introduce wildcard CORS, browser-wide mesh access or security-flag workarounds.
- Keep tracker, DLLs, models and CPU mesh local in both Embed modes. Published content still requires network; unavailable mesh never blocks app startup, skeleton acquisition or interaction.
- Preserve embedded apps, panel-managed mesh, no-Hand apps, mesh None/off, existing finite startup/watchdog/cleanup bounds and prerequisite consent behavior. Use neutral user-visible bridge/status/error text and retain output leak gates.

## Capabilities

### New Capabilities

None; extend the existing package and hand contracts.

### Modified Capabilities

- `build-pipeline`: freeze and preserve a canonical published-app admission identity alongside the hand snapshot.
- `hand-postprocessing`: distinguish ordinary publication from host-admitted published content, with document-scoped authentication, revocation and bounded transport.

## Impact

Primary areas: control-panel publication/package snapshot and staging, Desktop config preservation tests, native host startup and CEF renderer/browser bridge, packaged mesh admission, runtime mesh transport negotiation and focused native/browser fixtures. No provider ABI, hand algorithm, dependency upgrade, private integration, model provisioning or standalone browser mesh access is proposed.

Concurrent prerequisite PR 119 overlaps native startup, CEF client, packaged mesh source/header and native test wiring. Keep new admission/transport helpers separate, make only necessary shared-file integration edits, preserve its prerequisite factory and consent fences, and report exact overlaps. This is C2c only, not a rewrite of native prerequisites or the package pipeline.
