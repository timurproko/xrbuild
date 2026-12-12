# Proposal

## Why

Headset apps need immersive XR and hand input; the local framed shell does not provide them. Keep the working published-page launcher and remove the misleading Embedded choice instead of adding another launch mode.

## What Changes

- **BREAKING:** Headset packages are always Online and Immersive. Remove Headset Embedded UI, persistence/projection and packager inputs, local WebView implementation and its setup/cache requirements; ignore old stored values without errors or writes on read.
- Require a current published HTTPS app before Headset Build, with short existing-style guidance linking to Publish for missing or outdated publication.
- Retain the declared Headset Run fields, presets and LEFT/RIGHT mapping tabs delivered by PRs #182 and #191, including propagation to the published app consumed by the package. Add no Run option.
- Keep the existing Online launcher, signing, source inventory and signed-APK verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: exclude Headset from selectable Embed, require current publication and fixed immersive online launch, and preserve declared Run settings through that delivery.

## Impact

Panel package admission/status and publication snapshot bookkeeping; shared packager metadata/input types; public Headset packager, tool setup, focused tests and documentation. No Desktop/Browser/Station behavior changes, recorder work or publishing-workflow redesign.

Plan only. Implementation waits for explicit instruction after PRs #182 and #191 land on main, then first merges main. Inspected prerequisite heads and verification details are in design.md.
