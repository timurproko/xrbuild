## Context

The scout inventory found the remaining shipped names: plugin DLL filenames, their PE module names and four C ABI
exports; and inside the host exe, process object names (`Local\XRBuildHost`, `XRBuildHands-v1-`, pipe
`xrb-hands-`), window class `XRBuildHost`, env var `XRB_HAND_LEASE_TICKET`, page messages `xrb-shell-*`,
`%LOCALAPPDATA%\XRBuild\xrb-host.log`, `/PDBALTPATH:xrb-host.pdb` and older-SDK aliases. `mesh-supervisor.exe`
is already clean. The host loader already accepts `app_*.dll` with `app_*` exports (`native/host/src/plugins.cpp`).

## Goals / Non-Goals

Goals: no build-tool name in a shipped host or core-built plugin binary; no broken machine or package between the
core and private pull requests; the leak gate never loosened. Non-goals: renaming source-only identifiers (`Xrb*`
types, `XRB_*` macros, manifest file names such as `xrb-plugin.json`) that never reach a package.

## Decisions

- **Keep the existing `app_` convention**, not `<id>.dll`. A prefix keeps the loader from opening a plugin folder's
  other vendor libraries, whose DllMain would run. Source export already uses it.
- **Two steps for the fallback.** This change makes every core-built plugin `app_*` and keeps `xrb_*` loading, so
  the private plugins can follow in their own pull request. A follow-up removes the fallback and the plugin DLL
  exception once a real Station build passes the strict gate.
- **Shared process names change together.** The host, acquisition/provider-session helpers, panel (lease ticket env)
  and test driver (window class) move in this one change, so no mixed old/new set ships.
- **Per-app data folder in packages.** A packaged host derives its folder from the app's package identity; the dev
  panel's `XRBuild` folder is unchanged, so existing logs and cache stay where people find them.
- **Older-SDK aliases stay as exact reviewed names for now.** The development panel runs the same portable host that
  packages use, so a development-only switch would remove them from Run too. The gate passes only those exact strings in
  the host image, and the follow-up removes them with the `xrb_` plugin fallback.
- **Forced, ordinary rebuild.** The host runtime version and `REVIEWED_PREREQUISITE_PRODUCER` change, and the
  prerequisites artifact key becomes `app-host.exe`; an old receipt reads as "host changed: Rebuild".
- **Gate checked before it is tightened.** Real Desktop packages are built and scanned with the host exception
  removed; any finding (for example a build path inside a DLL) is fixed at its source, never excepted.

## Risks / Trade-offs

- Private plugins still ship `xrb_*` until their pull request merges: reported as deprecated in job output, not
  hidden. → Follow-up removes the fallback.
- Renaming the CMake target changes MSBuild intermediate paths (`host-build.ts` tlog lookup) → updated together.
- Apps bundled with a pre-neutral SDK lose aliases in packages → current SDK already uses `__APP_*`/`x-app-mesh-*`.
