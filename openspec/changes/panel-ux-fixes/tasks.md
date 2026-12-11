# Tasks

## 1. Controller schemas use only the Settings header preset menu

- [ ] 1.1 Move the controller preset slot immediately before the Settings collapse chevron, preserve the hidden app-choice save input, and cover header order, schema persistence and no controller control for host apps in the controller browser regression.
- [ ] 1.2 Remove the content Schema dropdown, Duplicate button and built-in read-only instructional text; use the existing preset context-menu Duplicate action and cover protected built-ins, editable copies and user schema selection in the browser regression.
- [ ] 1.3 Keep the header menu lifecycle correct across redraws and project switches, leave it accessible when collapsed, and lock it while running; verify collapse isolation, saved bindings and existing concurrent-save coverage with targeted controller tests.
- [ ] 1.4 Update docs/controller-mappings.md to describe header selection and context-menu duplication, and check its instructions against the browser-tested controls.
- [ ] 1.5 Run the targeted controller tests, public-build fixture, Embedded public boundaries lane, prerequisite-producer pin test and tools/module-boundaries; record exact results and inspect the change on the isolated port-5193 panel without starting devices.
