# Proposal

**Shared storage contract: `headset.startMode: "immersive" | "framed"`, absent = `"immersive"`.** In a saved run preset this is `presets[].headset.startMode` in `config/run/presets.json`; Custom run values use `app.json` → `headset.startMode`, and a custom build request uses `run.headset.startMode`. The selected preset is authoritative for Build. No `xr.startMode`, App Settings field, or independent Build setting is proposed.

**Approved capability implementation: do not wait for PR #182.** Honor Custom `app.json` → `headset.startMode` on the current main build path now, add the forward-compatible preset backend contract, and leave the Run field and Run/Build summary tags to that UI owner. Device acceptance remains open pending the owner's check.

## Why

The existing headset packager selects an entire Android shell from Embedded, conflating content location with presentation. A Headset run preset must independently choose how the app starts while Embedded independently chooses whether the app content is bundled or published.

## What Changes

- Extend Headset run values and the manifest's existing `headset` object with optional validated `startMode`; preserve older preset/input records, default to Immersive, and freeze the selected preset's resolved mode into portable package metadata.
- Refactor packaging into a content-source layer selected by Embedded and one browser-shell/launch layer selected by start mode. All four combinations are required; Embedded + Immersive is not refused or silently converted to online or framed.
- Recommend an APK-local loopback asset service for bundled content and the canonical published HTTPS route for online content, both opened through the same mode-aware browser launcher. Restore the actual immersive browser-helper route, not just manifest labels.
- Keep Framed a windowed start without automatic XR entry. Immersive requests entry through the existing WebXR machinery; do not confuse this policy with AR versus VR session type.
- Check generated APK binary manifests/resources and launch routing for all four combinations, test local serving and lifecycle with synthetic content, and document the exact owner-operated cold-launch validation needed before device compatibility is claimed.
- Leave all field/tag UI work to PR #182's owner, and leave signing and ownership modules unchanged.

## Feasibility and approval boundary

The browser launcher plus loopback service is the recommended engineering route, not a claim of completed headset validation. Public documentation supports immersive browser-backed apps, loopback browsing and potentially trustworthy loopback origins separately. It does **not** explicitly certify immersive PWA activation or trust verification for an APK-local HTTP origin. The public browser helper accepts a launch URI and selects its immersive activity; acceptance by the installed browser still needs the single cold-launch check described in design.md.

The owner approved route B as a capability-validation implementation and explicitly accepted setup-time acquisition of the public helper under its SDK license. Deliver a self-contained synthetic diagnostic app and a task-local development panel on port 5195 for the owner's check, without waiting for PR #182 or accessing a device. If the check fails, report its exact cause and revise the plan; do not replace the four-combination requirement with refusal or a silent fallback.

## Capabilities

### New Capabilities

None; extend the existing packaging and runtime capabilities.

### Modified Capabilities

- `platform-targets`: selected Headset run-preset startup policy and orthogonal content-source/shell composition with all four combinations supported.
- `app-runtime`: launch-owned automatic XR startup, including session-grant handling and preservation of explicit entry in Framed.

## Impact

- Core: Headset manifest/run-preset validation and application, package request resolution, portable packaging types and staging; no UI implementation.
- Public integration: headset project generation, browser-helper toolchain capability, bundled content service, source inclusion and matrix tests.
- Runtime: neutral launch-policy parsing and automatic entry, independent of input selection and rendering session kind.
- Documentation: root README, packaging contract, runtime README and headset integration README; targeted tests and strict planning validation only.
- Dependencies: explicitly provision the reviewed mode-capable public helper/toolchain under the existing consent-based setup path; never use ambient tools, implicit downloads, personal APK contents or production signing identities as fixtures.
