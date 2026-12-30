## 1. App and package identity

- [x] 1.1 Add persisted Domain and a Windows path hint to App General using existing controls; retire the shared-folder control without deleting its configuration.
- [x] 1.2 Freeze checked domain and stable package ID in new Desktop and station packages; retain legacy package configuration behavior.

## 2. Windows host and capture

- [x] 2.1 Resolve Windows known folders and implement safe, owned destinations, reserved Host identity, panel overrides and same-root reuse without cross-root migration for new contracts.
- [x] 2.2 Preserve legacy behavior, update the standalone rig-check log path and capture fresh installed logs for both new layouts.

## 3. Verification

- [x] 3.1 Cover persistence, serialization, unsafe and foreign paths, legacy compatibility, host overrides and installed log attribution.
  - Hosted file and native tests cover the contracts and adverse cases; the real-package proof exercised standalone, legacy, assigned and unassigned storage and fresh capture.
- [ ] 3.2 Review the committed change independently, run required checks and record live proof.
  - Code review and scoped hosted proof are complete; the proof review and required pull request checks remain pending.
- [ ] 3.3 Queue a disposable cold then warm hardware check through Debug Tests after CI and the Debug Tests build; leave the existing hardware baseline untouched.
  - The disposable check is queued behind Debug Tests; required pull request checks have not yet passed.
