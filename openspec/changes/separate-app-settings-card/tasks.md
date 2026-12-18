# Tasks

## 1. App controls stay visible below Settings across Run, Publish and Build

- [x] 1.1 Render Settings and App as sibling cards in the lower form. Check app, library and controller browser tests for independent visibility, empty state, saves, validation, live edits and locks.
- [x] 1.2 Remove App and its divider from tab creation. Update settings tab and section-order browser tests to cover keyboard endpoints, fallback from saved App, reload, drag order and expanded mode.
- [x] 1.3 Update affected platform and preset tests to exercise input changes without an App tab. Run the affected control-panel cases with browser support via `pnpm test:focus` and check that changing workflow surfaces retains Run ownership.
- [x] 1.4 Update the README and panel usage docs. Compare them with compact and expanded views in a disposable panel using the browser tool, checking both cards on Run, Publish and Build.
