## 1. Inputs have a shared fingerprint and one per package

- [x] 1.1 Return `shared` and `units` from `embeddedInputs`, assigning each file to its deepest package and unknown files to shared, with tests for each kind of file and for dependency propagation.
- [x] 1.2 Add `COMPONENT_RECIPE` and the guard test over the panel's build source files.
- [x] 1.3 Add the `XRB_REBUILD_SCOPE` switch with `units` in the development panel and `whole` in user mode, with tests that `whole` reproduces today's fingerprints.

## 2. Application components follow plugin packages only

- [x] 2.1 Compute the component fingerprint from shared and the plugin units, and build only those packages for the service runtime, with tests that an app change leaves components current and a plugin change rebuilds them.
- [x] 2.2 Add the test that no service load or package build opens a file under `projects/` in the service runtime.

## 3. An embedded app's build and working copy follow its own unit

- [x] 3.1 Use the app's unit in `project-build.ts`, with tests: another app or a plugin changed leaves the build current; its dependency changed makes it stale.
- [x] 3.2 Use the app's unit in `embedded-project-state.ts` and the source refresh, with the same tests for working copies.
- [x] 3.3 State the one-time rebuild after upgrading in the job log.

## 4. Incremental results equal a build from zero

- [x] 4.1 Add the equivalence test for the four cases and run it in the public Node CI lane.
- [ ] 4.2 Run the rebuild benchmark before and after, record the cases in `design.md`, and update `docs/development.md`.
