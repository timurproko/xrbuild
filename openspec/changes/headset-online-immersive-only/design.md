# Design

## Context and boundary

Plan only. Inspected PR #182 `fix/fixes-stream` at `4b62793d74a6558a20b673abba317456f048fa3d` (panel fields, presets and browser tests) and PR #191 `refactor/run-parameter-declaration` at `a5e64595fd87be2c6b1d7ded6a6fa466f3e4e6e7` (planning artifacts; not implemented). Wait for explicit instruction after both land, then merge main first and reconcile finalized specs without dropping scenarios.

Main's working Online TWA uses the packaging-library generator: browser-helper `LauncherActivity` opens the published HTTPS page in the headset browser's WebXR tab in its own task, with `?app-xr=enter`. The stopped PR #190 report records the device evidence. Do not import its commits or revive Start in, Framed, localhost content, service/permission prompts or a diagnostic app. No replacement launcher is needed.

Goals: one working launcher and the post-#191 declaration registry, with source archive, signing and signed-APK readback intact. Non-goals: Desktop/Browser/Station, recorder, publishing UX redesign and new Run parameters. Ports 5192–5195 stay untouched.

## Decisions

### 1. Fixed target: delete, do not hide

Declare Headset published-only in package metadata, separate from Run declarations; other packagers retain selectable Embed. Apply that policy in the Build toolbar, `ui/package-embed.js` and `src/package-embed.ts`. Omit embed from Headset's portable/legacy packager input and internal mobile-build options, rather than forwarding a selectable boolean fixed to false.

Ignore legacy `plugins.headset.embed` and any preset projection without read-time writes or errors; explicit saves omit only that obsolete choice. Remove Headset UI/persistence/projection paths, retaining other platforms' handlers.

Under `embedded/plugins/platform-headset/packager/`, delete `src/embedded-webview.mjs` and its test; remove its branch from `mobile-build.mjs`, local-origin/built-assets selection from `packager.mjs`, dual-template warmup from `install.mjs` and embedded-version readiness from `toolchain.mjs`. Leave old installed caches alone. Preserve Online generator arguments, helper launcher, signing and checked source assets; no executable built `app/` payload enters the APK. Replace mixed-mode tests with Online-only assertions, retaining source/signature/hidden-asset coverage.

### 2. Current publication required

Use existing inline help/detail styling, normal text action and disabled-Build tooltip, not a new pattern. **Go to Publish** selects this app's existing Publish surface/destination; it starts nothing.

| State | Build > Headset |
| --- | --- |
| Never published (no live selected route) | Disabled; “Publish this app before building for Headset.” + **Go to Publish**. |
| Published, current | No publication warning; ordinary Build/Setup and existing tool/signing/job gates. |
| Published but changed since | Disabled; “App changed since publishing. Publish again before building for Headset.” + **Go to Publish**. |

Checking/unavailable/failed status retains existing pending/unavailable presentation and Publish recovery, never a false current result. Headset requires HTTPS; no auto-publication or caller-provided URL.

`packagePublication` currently checks only status/deployed slug, not freshness. Add local receipts bound to project, publisher, publication ID, route and confirmed live release ID/digest (or legacy published revision/time), written only after successful Publish and live verification. Compare canonical app source/dependency/runtime input fingerprints plus normalized effective Headset Run values and resolved mappings; exclude package identity/version, old embed and editor state. Reuse inventory/fingerprint producers, not mtimes or a whole-manifest comparison. Missing evidence, changed release/route, pending or failed publication cannot certify currentness. Recheck server-side before staging/signing and before committing output; preserve earlier packages on a race. Reads never migrate receipts or project settings.

### 3. Keep declared Run settings working remotely

Reuse #191's effective declaration/preset bindings: Input Hands/Controllers, models Off/Realistic/Simple ray, Hand ray, presets/Custom/reset/chips and conditional LEFT/RIGHT stay unchanged. No copied whitelist, renderer branch or content/startup parameter.

Online runs remote bytes: stamping only the unused local tree loses settings. Publish must resolve the same Headset preset/Custom snapshot as Build; forward its existing selection reference if needed and validate it server-side. Assert `publicationApp` stamps those values/mappings in the page actually passed to the publisher, and package admission compares that snapshot. A different preset requires republishing. Keep #182's Publish surface without a lower settings card and keep the launch URL unchanged apart from existing XR entry.

## Verification and migration

Three outcome groups, in PR/tasks order: fixed target/removal; publication guard; preserved declared Run propagation. Each includes its tests/docs. Remove obsolete Headset local-execution promises from README.md, docs/packager-setup.md, public Headset README/DEVELOPMENT and active specs; retain source archive guarantees and other platforms' Embed. Reconcile #182's “existing Embedded controls” sentence to non-Headset controls after merging prerequisites. Historical archives stay historical.

Focused implementation checks (publication-specific test files are planned):

- `node --test packages/control-panel/test/package-embed.test.ts packages/control-panel/test/headset-publication.test.ts`
- `XRB_TEST_BROWSER="C:/Program Files/Google/Chrome/Application/chrome.exe" node --test packages/control-panel/test/headset-publication-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts` — isolated port 0 servers; states/action/reload, no read writes, stale requests, presets and mappings.
- Headset's isolated public integration fixture: selected `headset.test.mjs`, `install.test.mjs`, `core-pipeline.test.ts`, `apk-assets.test.mjs` and `launch-contract.test.mjs`, not the whole embedded lane.
- Existing Online evidence: `node --test embedded/plugins/platform-headset/packager/test/launch-contract.test.mjs` and `node --test --test-name-pattern="start address" packages/runtime/test/runtime-webxr.test.ts`. Extend generation coverage to compare the actual generated HTTPS launch manifest/helper activity and own-task behavior with merged main's Online output, not merely mocked packager success.
- Pinned OpenSpec validation and delivery body preflight; no full local suite.

Risks: false freshness → bind receipts to confirmed deployment and normalized input snapshot; lost remote settings → publisher-page stamping assertions; launcher regression → preserve generator and compare with Online baseline. Rollback code without deleting settings, caches, receipts or signing identity. Synthetic tests do not certify device XR.

**Final person-only step, after implementation and automated checks:** use the normal UI Kit app with Hands enabled, Publish, Build for Headset, install the APK and open it on the headset. It must open straight in immersive XR with hands. No diagnostic app and no adb requirement beyond APK installation. Record this result at the very end.
