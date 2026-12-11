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

## 3. Left and right controllers are ordinary Settings sections

- [x] 3.1 Render one shared map per hand under sibling Left controller and Right controller headings; verify the existing Settings tabs discover both and no dark title band remains.
- [x] 3.2 Keep redraws, bindings, leader lines and the shared preset icon working across both sections and compact tab switches; cover this in the controller browser regression and document the shared map's single-hand options.
- [ ] 3.3 Review and pin the changed shared stylesheet bytes, run targeted controller/settings and required boundary/build checks, and inspect stacked and compact modes on port 5193.

## 4. Controller settings have data at their first render

- [x] 4.1 Load/cache schemas and rendering dependencies alongside projects, before Settings renders; cover delayed initial schema reads and the absence of an interim controller-loading section in the browser regression.
- [ ] 4.2 Document cold-start and failure behaviour, inspect first-render content and the preset icon on port 5193, and run targeted and required stream checks with exact results.

## 5. Controller rows group inputs of the same colour

- [x] 5.1 Order callouts by thumbstick, face, system, trigger and grip groups while preserving slot anchors; assert both hands' exact row order in the controller browser regression.
- [ ] 5.2 Update the controller-map documentation, inspect grouped rows on port 5193 and run the targeted and required stream checks, recording their exact results.
