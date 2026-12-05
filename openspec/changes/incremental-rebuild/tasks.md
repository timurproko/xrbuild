## 1. Development panel reloads its browser assets

- [ ] 1.1 Watch the panel's browser asset folder only in developer mode and send an `assets-changed` event with the changed paths, with a test that an ordinary launch creates no watcher.
- [ ] 1.2 Add one client module, loaded by every panel page, that swaps a changed stylesheet once the replacement loads and keeps the old one on error.
- [ ] 1.3 Show a refresh notice for changed pages and scripts, and refresh automatically only with no active job, no open dialog and no unsaved input, with browser tests for both paths.
- [ ] 1.4 Describe the development reload in `docs/development.md`.

## 2. Apps and services are reused when their own inputs are unchanged

- [ ] 2.1 Compute an input set per managed app from its own files, its transitive workspace dependencies, the vendored runtime, its recipe, the lockfile and consumed build settings, falling back to the whole-tree fingerprint with a logged reason when a dependency cannot be resolved.
- [ ] 2.2 Give the activated services their own input set from the plugin packages and their dependencies, and build only those recipes and prerequisites.
- [ ] 2.3 Use the app input set for working-copy refresh and effective output freshness, keeping ownership, generation publication and user-edit merge rules.
- [ ] 2.4 Register the entries and input sets through the shared preparation list and receipt format, with tests for no edit, an app-only edit, a shared UI kit edit, a compiled-in setting, a launch-only setting, and failed or modified output.

## 3. Native preparation builds only the units that changed

- [ ] 3.1 Compute an input set per native unit (host, each plugin, each declared contribution) from source bytes and membership, generator and compiler identity, configuration, SDK headers, core pins and the unit's dependency pins.
- [ ] 3.2 Record and check an output fingerprint for plugin builds, treating missing, changed, failed, cancelled and foreign state as not ready.
- [ ] 3.3 Let `rebuildHost` build a selected set of units, pass the units that are not ready from Rebuild, Run preparation and Update, and keep the explicit host build command forced.
- [ ] 3.4 Build a contribution with undeclared inputs whenever its plugin is selected and log the reason.
- [ ] 3.5 Add tests for an unchanged Rebuild, a timestamp-only change, a plugin-only change, a host-only change, an SDK header change and each not-ready state, and update `docs/development.md`.
