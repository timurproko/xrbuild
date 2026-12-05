## 1. Check declared dependencies before resolving

- [x] 1.1 List the declared dependencies projected by payload entries of the plugins an app uses.
- [x] 1.2 Check each against its pins before resolution and refuse a missing one without a declared preparation, naming dependency, plugin and next step, with tests.

## 2. Prepare them through the plugin

- [x] 2.1 Add the `delivery-dependency-setup` export contract and call it in the package job for a missing or mismatched dependency, one preparation per dependency at a time.
- [x] 2.2 Re-check the prepared dependency against its pins and fail on the first mismatching file, with tests using a fixture plugin.
- [x] 2.3 Document the export in the plugin docs next to the runtime-generation preparation.
