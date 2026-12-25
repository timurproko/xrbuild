# Maintenance cumulative fixes 2

## Why

Testing in the development panel did not behave like a regular launch. Its preparation page repeated raw launcher
lines, including warnings, and it copied only declared hand-processing runtimes that passed a check at copy time, so
prepared tracker payloads (and stale hand runtimes) were missing and Build failed there while the same files existed
for a regular launch.

Several panel controls also misbehaved: a dropdown inside a modal dialog (Add layer in the Apps page's Hands dialog)
opened behind the dialog; Build needed a second press after editing the package title or while its packager was
checked again; a failed job's subtitle took
two lines; and a platform whose packager failed for a missing dependency disappeared from Build with no way back but
a manual restart nobody asked for.

Build also refused hand-tracking apps on every machine where nobody had run a plugin's preparation script by hand:
a runtime the package needs (the tracker's model runtime) must exist as a checked generation in the user root, and
nothing in the panel ever made one, even though every input was on the machine.

## What Changes

- The development Preparing page shows one short sentence per stage; warnings and details stay in the terminal.
- Dropdown lists and popovers attach to the modal dialog holding their control, so they show above it.
- A progress dialog's subtitle is one line cut with an ellipsis; the full text stays its tooltip and in the log.
- One press on Build always answers: Build disables and the build dialog opens at once, also while the packager is
  checked again or a title was just typed; the build waits for those.
- Installing a plugin's dependencies after the panel loaded it asks for a restart, so its packager loads.
- The development snapshot mirrors every prepared runtime generation of the regular user root on every launch,
  rebinding only receipt sources, so Run and Build find and verify the same runtimes as a regular launch.
- Build prepares a runtime the package needs that is missing or outdated, by running the preparation its plugin
  exports (`delivery-runtime-setup`) in the Build job, then checks the result. Plugins without one stay blocked.
- The final package check no longer treats build-configuration and output folder names (Release, x64, dist) as
  author fingerprints, which refused every reviewed supplier library that names its own build folders.
- Opening a folder or file from the panel no longer waits for the plugin discovery scan that other writes start with,
  and its icon says Opening at once, as the copy icon says Copied.
- A package row shows its file name and size, without repeating the app title, and a package that was just built
  slides into the list.
- A Desktop package names its host after the package ID (`Demo App.exe`), as a Station package does, and its configuration `app.json`, instead of the tool's names; the host
  reads `app.json`, falling back to `xrb-app.json` for older packages, and the Station packager writes `app.json` too.
- Desktop archives are named after the package title and version (`<title>-<version>.zip`), Station archives after the
  title alone (`<title>.zip`); a list row shows the version after a file name that does not carry it.
- A focused text field or an open dropdown keeps one accent ring while hovered, without a second outline.
- A deleted package slides out of the list, the reverse of a new one sliding in, and a row shows its delete icon only on hover.
- A package version set by hand is built as set, also below an earlier build that was deleted, and the next version
  counts on from it; only a version still in the package list is refused, with the next free version offered. A typed
  version is saved for its platform, so a redraw never puts the stored one back.
- While Publish and Build are locked until a rebuild, the status bar shows Rebuild, so closing the toast keeps it at hand;
  when plugin code changed, Rebuild finishes and restarts the panel by itself instead of failing with Restart needed.
- The chosen platform segment and a checked toggle pill such as Embedded answer hover with the selected app's hover fill.
- The Build Embed toggle reads Embedded.
- Job logs show every line, follow only at their end, and offer an arrow back to the latest output when scrolled up.
- Embedded shows a spinner while it saves and takes one press at a time; a job log opens at its latest output.
- Build offers Fullscreen per platform: a choice on Desktop, always on (shown checked and disabled) on Station.
- A Station package ID follows the package title, so the station manager files the app under that title.
- An unpublished app's disabled Build explains itself in a tooltip.
- Every copy-block log shows all its lines; Install for prerequisites starts at once, keeping the plan lines in the log.

## Impact

- `tools/dev-panel/preparing.mjs`, `tools/dev-panel/ui/preparing.html` and the Preparing tests.
- `packages/control-panel/ui/design-system/design-system.js`, `design-system.css` and their tests.
- `packages/control-panel/ui/pages/app.js` and a new Build press browser test.
- `packages/control-panel/src/plugin-discovery.ts` and a new discovery dependency test.
- `packages/control-panel/src/dev-workspace.ts`, its test and `docs/development.md`.
- `packages/control-panel/src/delivery-runtime-setup.ts` (new), `package-staging.ts`, `delivery-prerequisites.ts`,
  `panel.ts`, a new test and `docs/delivery-prerequisites.md`. The tracker plugin's preparation itself ships in the workspace repository.
- `packages/desktop-package`, `native/host/src/main.cpp`, `host-runner.ts`, package tests and docs, for the package names.
- `control-panel` spec: the development workspace launch and reuse requirements, and new requirements for the fixes.
