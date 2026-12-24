# Tasks

**Released for implementation: PR #182 and PR #191 are on main and merged into this branch. #191 delivered the Run declaration foundation; the page code still uses its earlier Run fields (a parallel change migrates it), so UI edits here stay local to the Build options and publication guard. This PR delivers checkpoints 1 and 2; checkpoint 3 (Run presets and mappings reaching the published page) and the device acceptance follow in a separate pull request: see design.md “What this PR delivered / what remains”.**

First command from the existing task checkout:

```bash
cd C:/Users/tprokopiev/.treehouse/xrbuild-cbafe8/11/xrbuild && delivery update && git status --short --branch && git fetch origin main
```

Follow design.md **Start here** for dependency/ancestor checks and the main merge, named code seams, common test environment and exact C1–C3 commands. New `headset-publication.ts` and its two tests below are planned files; #182/#191 test names must be reconciled with their merged code. Unqualified `src/`, `ui/` and `test/` paths below are relative to `packages/control-panel/`; “owner” means `embedded/plugins/platform-headset/packager/`. No task depends on an external report or discussion.

## 1. Headset packages only the existing Online immersive launcher

- [x] 1.1 Add/validate published-only package policy in `packages/control-panel/src/packagers.ts` and expose it via `src/server.ts`/`src/panel.ts` plugin/project descriptions; set it in `embedded/plugins/platform-headset/packager/src/packager.mjs`. Extend `packages/control-panel/test/packagers.test.ts` to assert discovery policy and unchanged default policy for undeclared targets; if public API declarations/exports change, update `packages/plugin-api/` owning types/inventory and run C1's surface/browser/inventory fixtures. Document metadata in `docs/packager-setup.md` (C1).
- [x] 1.2 Remove Headset Embedded toolbar and write/projection paths in `packages/control-panel/ui/pages/app.js`, `ui/shared/models/package-embed.js` and merged Run bindings/preset projection, preserving non-Headset handlers. Extend `test/package-embed.test.ts`, `test/package-embed-browser.test.ts` and `test/package-embed-busy-browser.test.ts`: old string true/false/absent values neither error nor rewrite on read, explicit saves omit only the obsolete choice, no Headset field/chip/modal choice remains and non-Headset busy/save behavior stays intact (C1).
- [x] 1.3 Make published-only admission resolve as online in `packages/control-panel/src/package-embed.ts`, `src/build-pipeline.ts` and `src/package-staging.ts`, and omit embed from its `TargetBuildOptions`/legacy target input without altering other platforms. Extend `test/packagers.test.ts` and `test/package-embed.test.ts` to inspect the actual target boundary and catch any resurrected true default (C1).
- [x] 1.4 Delete owner `packager/src/embedded-webview.mjs` and `test/embedded-webview.test.mjs`; simplify `src/packager.mjs`/`src/mobile-build.mjs` to only the existing HTTPS generator with source assets but no executable app assets. Update owner `test/headset.test.mjs`, `test/core-pipeline.test.ts` and `test/apk-assets.test.mjs` to retain hidden/underscore/hash-import source bytes, exact signed-APK readback and prior-key/output preservation (C1).
- [x] 1.5 Remove dual-template warmup and embedded-version readiness from owner `packager/src/install.mjs`/`src/toolchain.mjs`; update `test/install.test.mjs` and setup assertions in `test/headset.test.mjs` to require only Online caches, preserve old unknown config/cache files and start no device (C1).
- [x] 1.6 Extend owner `test/launch-contract.test.mjs` with generated Online manifest/helper launcher/own-task expectations against merged-main Online output, without new launcher code; retain runtime `wantsAutoEnter` assertions in `packages/runtime/test/runtime-webxr.test.ts`. Run C1, record any optional generation lane not available, and remove obsolete Headset local-execution promises from `README.md`, `docs/packager-setup.md`, Headset `README.md`/`DEVELOPMENT.md` and this active delta while retaining source archive guarantees.

## 2. Headset Build requires a live publication

Simplified after review: the input-fingerprint freshness check (receipts, status route) was removed because it had four blocking defects and an Online package opens whatever is live; Build has two states. A warning when the published page is older than the local source is deferred to the later publishing-workflow work.

- [x] 2.1 Refuse Headset Build without a live HTTPS publication at server admission (`src/panel.ts` `packageBuild` via `src/package-embed.ts` `packagePublication`) and allow it with one; `test/packagers.test.ts` covers refused and allowed builds, and the refusal never rewrites the project (C2).
- [x] 2.2 Show “Publish this app before building for Headset.” on the disabled Build with an existing-style help line and Go to Publish in `ui/pages/app.js` `packageAction`, from the status the Publish tab already shows (`ui/shared/models/package-embed.js` `packagePublicationReady`). `test/headset-publication-browser.test.ts` covers the line, tooltip, styles, navigation without a job or dialog, refusal of a direct request and Build proceeding after Publish; `test/package-embed-browser.test.ts` keeps Desktop/Station Embed behavior (C2).
- [x] 2.3 Document the two states and the deferred staleness warning in `docs/packager-setup.md`; remove the freshness code, receipts, status route and their tests.
