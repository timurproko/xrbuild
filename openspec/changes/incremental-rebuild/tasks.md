## 1. Apps and services are reused when their own inputs are unchanged

- [ ] 1.1 Compute an input set per managed app from its own files, its transitive workspace dependencies, the vendored runtime, its recipe, the lockfile and consumed build settings, falling back to the whole-tree fingerprint with a logged reason when a dependency cannot be resolved.
- [ ] 1.2 Give the activated services their own input set from the plugin packages and their dependencies, and build only those recipes and prerequisites.
- [ ] 1.3 Use the app input set for working-copy refresh and effective output freshness, keeping ownership, generation publication and user-edit merge rules.
- [ ] 1.4 Register the entries and input sets through the shared preparation list and receipt format, with tests for no edit, an app-only edit, a shared UI kit edit, a compiled-in setting, a launch-only setting, and failed or modified output.

## 2. Native preparation builds only the units that changed

- [ ] 2.1 Compute an input set per native unit (host, each plugin, each declared contribution) from source bytes and membership, generator and compiler identity, configuration, SDK headers, core pins and the unit's dependency pins.
- [ ] 2.2 Record and check an output fingerprint for plugin builds, treating missing, changed, failed, cancelled and foreign state as not ready.
- [ ] 2.3 Let `rebuildHost` build a selected set of units, pass the units that are not ready from Rebuild, Run preparation and Update, and keep the explicit host build command forced.
- [ ] 2.4 Build a contribution with undeclared inputs whenever its plugin is selected and log the reason.
- [ ] 2.5 Add tests for an unchanged Rebuild, a timestamp-only change, a plugin-only change, a host-only change, an SDK header change and each not-ready state, and update `docs/development.md`.
