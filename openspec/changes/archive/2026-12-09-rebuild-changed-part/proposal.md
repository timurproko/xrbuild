## Why

One fingerprint (`embeddedInputs`) covers the whole `embedded/` tree, five core package source trees and 19 single
files, among them the panel's own build code. One changed line in any plugin or app therefore makes all
application components stale, locks Publish and Build for every app, marks every embedded app's cached web build
and working copy outdated, and makes Rebuild copy, install and build every package. In one development worktree
this happened six times in a day.

The service runtime that Rebuild prepares is read only for plugin modules (publishers, packagers, tools). Embedded
apps are built separately, per app, under `build/projects/`. So an app change needs no component rebuild at all,
and a plugin change needs no app rebuild.

## What Changes

- Split the one fingerprint into a shared part and one fingerprint per workspace package, each including the
  packages it depends on.
- Application components depend on the shared part and the plugin packages only, and the component rebuild builds
  only those. An app change no longer asks for Rebuild, locks nothing and needs no restart.
- An embedded app's cached web build and working copy depend on that app's own fingerprint. A change to another
  app or to a plugin leaves them current.
- A recipe version number replaces the hashes of the panel's own build source files; a guard test fails when one
  of those files changes without a decision about the number.
- Anything that belongs to no package invalidates everything, as today. One setting restores the single
  fingerprint; the split is active in the development panel first.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: what makes application components and an embedded app's build stale.

## Impact

- `packages/control-panel/src`: `embedded-inputs.ts`, `embedded-workspace.ts`, `service-artifacts.ts`,
  `project-build.ts`, `embedded-project-state.ts`, `embedded-source-refresh.ts`, `panel.ts`.
- Receipts written before this change hold the single fingerprint: the first check afterwards reports them stale
  once, and a normal rebuild replaces them. No receipt format changes.
- Builds on `rebuild-benchmark` and `rebuild-skip-current`. Hot reload of plugin services is a later change.
