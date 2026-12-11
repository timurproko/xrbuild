# Tasks

## 1. Controller schemas use only the Settings header preset menu

- [x] 1.1 Move the controller preset slot immediately before the Settings collapse chevron, preserve the hidden app-choice save input, and cover header order, schema persistence and no controller control for host apps in the controller browser regression.
- [x] 1.2 Remove the content Schema dropdown, Duplicate button and built-in read-only instructional text; use the existing preset context-menu Duplicate action and cover protected built-ins, editable copies and user schema selection in the browser regression.
- [x] 1.3 Keep the header menu lifecycle correct across redraws and project switches, leave it accessible when collapsed, and lock it while running; verify collapse isolation, saved bindings and existing concurrent-save coverage with targeted controller tests.
- [x] 1.4 Update docs/controller-mappings.md to describe header selection and context-menu duplication, and check its instructions against the browser-tested controls.
- [x] 1.5 Run the targeted controller tests, public-build fixture, Embedded public boundaries lane, prerequisite-producer pin test and tools/module-boundaries; record exact results and inspect the change on the isolated port-5193 panel without starting devices.

## 2. Controller presets open instantly from the section cache

- [x] 2.1 Seed the shared menu synchronously from the loaded schema cache and cover a first click while the refresh request is held; verify cached rows appear without loading text.
- [x] 2.2 Document the cached-menu behaviour and inspect it on port 5193; run the controller regression and the stream's required boundary/pin/build checks, recording any baseline failure.
