# Tasks

## 1. Native publish functions

- [ ] 1.1 Append `publish_debug` and `debug_watched` to the host structure, raise the interface minor version and document the size check; test that a plugin built against the earlier header still loads.
- [ ] 1.2 Scope plugin topics to `plugin.<id>.`, copy values on any thread, drop undeclared topics and enforce rate and size limits; cover each case in host tests.

## 2. Manifest declarations

- [ ] 2.1 Parse and validate `debugTopics` in the plugin manifest, warn on invalid entries and pass selected plugins' declarations to the host config and package configuration; test valid, invalid and absent entries.
- [ ] 2.2 List plugin cards in the Debug library under the plugin's title with unavailable reasons for disabled, unselected and silent plugins; test the library state logic.

## 3. App topics

- [ ] 3.1 Expose `xrb.debug.declare` and `xrb.debug.publish` for the app namespace with validation errors; test accepted and rejected topics.
- [ ] 3.2 Group app topics under the app's name in the library and keep preset cards unavailable for other apps; test the grouping.

## 4. Sample topic and documentation

- [ ] 4.1 Declare and publish a sample metrics topic from the synthetic hand provider; test the end-to-end path without hardware.
- [ ] 4.2 Document plugin and app publishing in the embedded extension contract and the SDK guide.
