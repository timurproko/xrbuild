# Proposal

## Why

The shared prerequisite dialog and native runtime exist, but real packages still refuse first-run admission, Desktop-native export rejects the declaration, and targets are not enrolled. Complete that integration so optional local data can be installed once per Windows user and reused across packaged apps without blocking skeleton interaction.

## What Changes

- Admit only reviewed native host/supervisor artifacts with exact shared-resource identity; enroll Desktop and the checked station-style target contract, retaining refusal for unsupported or unverifiable paths.
- Preserve the declared converter, prerequisite metadata and local dialog in both Embed modes and Desktop-native source exports, including final installed-path/hash reconciliation. Embed selects app content only; the hand module stays local.
- Add strict native acceptance of the optional helpLink contract introduced by PR 123 and a trusted no-target bridge operation opening only its immutable declared HTTPS URL in the system browser.
- **BREAKING** for the packaged adapter only: no Cancel action; Install stays in its existing position and is disabled during work. X/Escape or app exit cancel owned conversion safely, suppress late mesh attachment and leave the store recoverable. This supersedes part two's hide-without-cancel rule; panel authoring remains unchanged.
- Exercise a real built neutral package for missing/valid/tampered stores, cross-app reuse, local picking and close/exit recovery, with no user-facing build-tool branding or extra licence/notice messages.
- Consume PR 123's merged layout/adapters without redesign and PR 122's merged published-page admission without reimplementing its native path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: supported delivery and export enrollment, immutable native help opening, adapter-specific running/close behavior and real-package acceptance across app-content modes.

## Impact

Native prerequisite contract/dialog/lifecycle modules and their tests; prerequisite capability/resource admission; Desktop packager and native-source staging; common target/artifact reconciliation; focused real-package fixtures and CI enrollment; prerequisite documentation. Shared view/packaged-adapter changes wait for PR 123 to merge, and published mesh admission remains owned by PR 122. No private source, product names, archive/model bytes, provisioning receipts or user-data digests enter this public change. Actual private target adoption and destination hardware/account certification remain separately measured integration work, not claims inferred from neutral fixtures.
