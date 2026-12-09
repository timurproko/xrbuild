## Context

`getHostInfo()` returns `globalThis.__APP_HOST__`, which only the native host sets. The runtime and apps use a
non-null result as "running in the native host": `Runtime` builds a `HostChannel` from `channel.url`, skips WebXR
detection, and `rendererOptions()` and the display size follow the host. A page or bootstrap supplying a partial
`__APP_HOST__` only to carry a version would therefore turn a plain browser page into a broken hosted page.

Publication already stages a fresh copy of the build for every publish (`publicationApp` in the panel, through
`stagePackagerInputs`), and already stamps bounded metadata into that copy's `index.html` (the hand policy bootstrap).
Versioned publishers retain the exact bytes they were given per release and serve those bytes on activation.

## Goals / Non-Goals

**Goals:** a published page reports its own release version; activating an older release reports that release's
version; one rule for every versioned publisher; hosted, panel Run and package behaviour unchanged.

**Non-Goals:** versions for legacy (unversioned) publishers; changing `getHostInfo()`; changing a package's or a Run's
version source.

## Decisions

- **New `getAppVersion()` instead of `getHostInfo()?.appVersion`.** No existing app-facing call can carry the
  version without claiming to be hosted, so the smallest sound addition is one function: host present → the host's
  `appVersion` (validated by `isAppVersion`, never a page fallback, so hosted behaviour is exactly as before); no host
  → the content of `<meta name="app-version">`, validated the same way. Apps switch their one call to it; it also works
  before `Runtime` exists (a loading sheet).
- **A `<meta>` tag, not an inline script global.** It needs no script, cannot change page behaviour, and is readable
  by the time module scripts run. The name is neutral (`app-version`), per the naming rules.
- **Stamp in the staging copy, not in the build.** The build receipt and reuse stay untouched; the stamp lands in the
  bytes handed to `releases.publish`, so the publisher's retained snapshot carries it and activation needs no change.
  Any `app-version` meta the source already had is replaced, so the published value is always the release's.

- **Implementation details (decided during implementation).** The tag goes first in `<head>` (after the doctype when
  the page has no `<head>`, else at the very start); every earlier `app-version` meta is removed with its line, while
  similar names (`app-version-note`) stay. Only a validated three-part release version is ever written, so no escaping
  is needed. The Azure publisher needs no change: a test hands it the panel's staged copies on its in-memory storage and
  checks that the retained release pages and an activation of the older release carry their own version.

## Risks / Trade-offs

- Apps already calling `getHostInfo()?.appVersion` must switch to `getAppVersion()` to see the published version;
  inside the host both give the same answer.
- Releases published before this change carry no stamp and report no version, as today.
