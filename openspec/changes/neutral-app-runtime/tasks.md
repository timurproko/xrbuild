# Tasks

## 1. The runtime is one neutral standalone package

- [x] 1.1 Create `@app/runtime` from the SDK, React bindings and UI kit with neutral exports and subpath entries.
- [x] 1.2 Give the host bridge global, storage keys and log prefixes neutral names, with the host providing both bridge names.
- [x] 1.3 Cover the public entries and browser emulation with unit tests.

## 2. Core consumes the runtime through deprecated aliases

- [x] 2.1 Turn the previous packages into deprecated re-exports used only by core.

## 3. Apps use a neutral project file and Vite config

- [x] 3.1 Read `app.json` and the previous project file in discovery, preferring `app.json`.
- [x] 3.2 Resolve the runtime as a dependency in the app Vite config without the core path variable.

## 4. Template, embedded and workspace apps are migrated

- [x] 4.1 Migrate the app template and embedded projects.
- [x] 4.2 Add an explicit migration action for workspace apps with its diff in the job log; cover it with a fixture test.
