# Tasks

Plan only. Implementation is blocked until explicitly requested after PRs #182 and #191 land; then merge main first and reconcile prerequisite specs. No implementation box is complete.

## 1. Headset packages only the existing Online immersive launcher

- [ ] 1.1 Remove Headset Embedded UI, preset/settings projection and target/mobile-build inputs through package policy metadata; test old enabled/disabled/absent settings are ignored without read writes or errors and other platforms keep Embed.
- [ ] 1.2 Delete the WebView implementation/test, local-content selection and embedded-only toolchain warmup/readiness; adapt focused packager/install/assets tests while retaining checked source archive, signing and signed-APK readback.
- [ ] 1.3 Pin the existing HTTPS generator/helper launcher, own-task and XR-entry behavior against merged main's Online output; run launch-contract and focused runtime auto-entry tests, and remove obsolete Headset packaging promises from README/docs and active delta text.

## 2. Headset Build explains and enforces publication freshness

- [ ] 2.1 Record successful verified publication snapshots and compare normalized app/dependency/runtime inputs, effective Headset values and mappings against the live identity; focused tests cover absent evidence, changed inputs, changed release/route, pending/failure and no read-time writes.
- [ ] 2.2 Show exactly the three publication states and existing-style Go to Publish action from design.md; browser tests cover text, disabled Build, navigation and existing unavailable/checking presentation without new UI patterns.
- [ ] 2.3 Enforce matching current HTTPS publication server-side before staging/signing and recheck before output publication; direct/stale-request tests preserve previous artifacts, and docs explain publish/republish without automatic deployment.

## 3. Declared Headset Run presets and mappings reach the launched page

- [ ] 3.1 Reuse the merged declaration/preset binding in Publish and Build so the page passed to the publisher carries selected Input, models, Hand ray and mappings; publisher-page/package assertions cover Custom and saved presets without new fields or URL overrides.
- [ ] 3.2 Retain post-prerequisite field order/defaults, Off-first models, conditional ray/model fields, LEFT/RIGHT tabs, chips, reset, persistence and optimistic rollback; run the focused Headset preset browser tests and document that changed effective settings require republishing.
- [ ] 3.3 Complete focused cross-boundary checks listed in design.md and pinned change/body validation; record actual results and remaining device acceptance without running the full local suite.

## Final person-only device acceptance

After implementation and automated verification, use the normal UI Kit app with Hands enabled: Publish, Build for Headset, install its APK and open it. It must open straight in immersive XR with hands. No diagnostic app and no adb requirement beyond installation. Record this at the very end; it is not a plan-phase claim or a prerequisite for writing code-completion ticks.
