# Tasks

## 1. Manifest declarations and runtime API

- [x] 1.1 Add the shared app-settings contract, validation and value codec; wire them into manifest checks. Focused tests cover defaults, all three control types, bounds, unsafe and duplicate IDs, invalid stored values, and missing or empty declarations.
- [x] 1.2 Reuse the managed read transport in the runtime and expose synchronous get and per-setting subscription with disposal. Focused tests cover precedence, safe launch and stamp round trips, change-only delivery, invalid and repeated snapshots, unsubscribe, stopped polling and unchanged Render behavior.
- [x] 1.3 Document the declaration, bounds and opt-in runtime example in `docs/development.md` with a neutral fixture-style example using the same API as the tests.

## 2. Generic App tab and managed edits

- [ ] 2.1 Mount App as one generated Settings section using existing controls and tab behavior. Use stable library tab IDs and disambiguate labels on collision. Browser tests cover all three types, defaults, switching apps, missing and empty declarations, compact and expanded views, a library named App, Headset without Render, and locked bundled controls.
- [ ] 2.2 Route typed edits through idle manifest saves and the shared temporary runtime settings path; reuse field-scoped optimistic updates, hydration and conflict handling. HTTP and browser tests cover persistence, write refusal, rapid independent edits, reload, Stop and no mutations to Render, unrelated settings or the installed project.
- [ ] 2.3 Carry saved values through built and dev managed launches on Browser and Desktop. Reuse scoped reads for live updates; exercise the runtime subscription against the real panel fixture and check preview/native run identity, missing and stale scopes, and late writes after Stop.

## 3. Embedded builds and publication

- [ ] 3.1 Pass the saved effective snapshot through the checked app staging path for embedded packages and publications. Test actual staged HTML and runtime consumption, no token or source mutation, and no overhead when nothing is declared.
- [ ] 3.2 Keep saved changes off published addresses until re-publishing. Update the existing help and developer guide for online packages and Headset; focused staging/publication and browser tests check old versus new release values, no URL override, and conditional guidance.
