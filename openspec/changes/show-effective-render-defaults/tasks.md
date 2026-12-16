# Tasks

## 1. Effective Render values, complete presets, and reset

- [ ] 1.1 Resolve declared app defaults and scoped runtime baselines, with focused tests for legacy authored options, unknown fields, and stale or other-project reports.
- [ ] 1.2 Introduce sparse preset intent and per-field overrides; cover preset replacement, inherited-value clearing, explicit Auto, runtime and delivery projection, reset, and idle versus live persistence in targeted tests.
- [ ] 1.3 Wire ordinary field selections, matching Quality or read-only Custom, and Reset rendering through the shared pickers; document the presets and capture a disposable-panel regression and before/after screenshots covering Medium, Custom, unknown values, and reset.

## 2. Run summary and complete workspace presets

- [ ] 2.1 Replace the lower preset picker and chips with a wrapped, labelled Run summary table, leaving management only on the top Run card; cover the rows and controls in a focused browser regression and disposable-panel before/after proof.
- [ ] 2.2 Save and restore supported settings across Run, Mouse, Hands, Debug, Render and UI Kit without touching App settings; test all six groups, applicable Run platform restoration, clean inheritance, and legacy missing values keeping the app's current values.
- [ ] 2.3 Match across saved presets and show Custom only when none match; cover save, change, reload, delete and applied/failed preset behavior in targeted tests and document the new scope, matching and migration rules.
