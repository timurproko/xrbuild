# Tasks

## 1. Top-level advanced settings list

- [x] 1.1 The plugin manifest accepts a top-level `advancedSettings` list of runtime setting keys and folds each listed setting as `advanced: true` does.
- [x] 1.2 A list that is not distinct string keys, or names no runtime setting (a panel setting included), refuses the manifest with the key named.
- [x] 1.3 Tests cover the list and its refusals and, in a browser, a listed field folding beside a flagged one; `PLUGIN-MANAGER.md` documents the list.
