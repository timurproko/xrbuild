## 1. Component installs hold only the plugin packages and their dependencies

- [ ] 1.1 Let the snapshot install take the packages to install and add `--filter=<name>...` for each to the frozen offline install from a complete store; an incomplete or damaged store or a failed filtered install renews the store and installs everything, as today.
- [ ] 1.2 Pass the plugin packages from `runEmbeddedWorkspace` in `units` scope only, with tests in `component-scope.test.ts`: the second rebuild installs filtered and plugin services still load; a mismatching app manifest fails the install; `whole` scope installs everything.
- [ ] 1.3 Import every bundled plugin service module of the real core from a filtered generation and record the result in `design.md`.

## 2. A component rebuild computes its plan and inputs once

- [ ] 2.1 Let `runEmbeddedWorkspace` take a plan and inputs; `setupEmbeddedServices` passes its own, other callers compute them as today, with a test that a change after planning still fails the copy check.

## 3. The output check rechecks the inputs once

- [ ] 3.1 Take the output fingerprints before the single whole-fingerprint recheck and drop the second component input computation, with a test that an input change during the build still fails the rebuild.

## 4. Measured and documented

- [ ] 4.1 Run the rebuild benchmark, all five cases, before and after in one session, record the medians in `design.md`, and update `docs/development.md` where it describes the component install.
