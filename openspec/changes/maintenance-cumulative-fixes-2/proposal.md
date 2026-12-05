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

## What Changes

- The development Preparing page shows one short sentence per stage; warnings and details stay in the terminal.
- Dropdown lists and popovers attach to the modal dialog holding their control, so they show above it.
- A progress dialog's subtitle is one line cut with an ellipsis; the full text stays its tooltip and in the log.
- One press on Build always answers: Build disables and the build dialog opens at once, also while the packager is
  checked again or a title was just typed; the build waits for those.
- Installing a plugin's dependencies after the panel loaded it asks for a restart, so its packager loads.
- The development snapshot mirrors every prepared runtime generation of the regular user root on every launch,
  rebinding only receipt sources, so Run and Build find and verify the same runtimes as a regular launch.

## Impact

- `tools/dev-panel/preparing.mjs`, `tools/dev-panel/ui/preparing.html` and the Preparing tests.
- `packages/control-panel/ui/design-system.js`, `design-system.css` and their tests.
- `packages/control-panel/ui/app.js` and a new Build press browser test.
- `packages/control-panel/src/plugin-discovery.ts` and a new discovery dependency test.
- `packages/control-panel/src/dev-workspace.ts`, its test and `docs/development.md`.
- `control-panel` spec: the development workspace launch and reuse requirements, and new requirements for the fixes.
