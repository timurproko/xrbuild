## Why

An app can show its version from the host info (`getHostInfo()?.appVersion`), but only inside the native host: a
package and a panel Run carry it, while a published page opened from its public address in a plain browser does not.
Host info cannot carry it there: `getHostInfo()` returning anything makes the runtime treat the page as hosted (it
builds the host channel, skips WebXR detection and takes the host's eye size and display).

## What Changes

- Publication stamps the release version into the published copy of the app's `index.html` as
  `<meta name="app-version" content="…">`. The stamp is written into the per-publish staging copy, so each retained
  release carries its own version and activating an older release serves that release's version. Every publisher with
  versioned releases gets it, because all of them receive the same staged copy. A legacy publisher has no version and
  gets no stamp.
- The runtime adds one export, `getAppVersion()`: inside the native host it returns the host's `appVersion`
  (unchanged rule); otherwise the page's stamped version. An invalid or missing value gives `undefined`.
- `getHostInfo()` and the hosted behaviour are unchanged; a package and a panel Run are unchanged.

## Capabilities

### New Capabilities

### Modified Capabilities

- `app-runtime`: an app can read its published release version on a published page.

## Impact

- `packages/runtime/src/host.ts` (new `getAppVersion`), `packages/runtime/src/index.ts` (export),
  `packages/runtime/README.md` (one line), `packages/runtime/test/app-runtime.test.ts` (tests). A workspace that
  vendors the runtime refreshes exactly these source files afterwards (`host.ts`, `index.ts`).
- `packages/control-panel/src/publication.ts` (stamp helper), `packages/control-panel/src/panel.ts`
  (`publicationApp` stamps the version), control-panel tests, `docs/publisher-plugins.md`.
