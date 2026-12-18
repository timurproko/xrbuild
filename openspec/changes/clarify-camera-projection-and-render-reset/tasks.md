# Tasks

## 1. Camera Projection in General

- [ ] 1.1 Rename the built-in Desktop and Browser field and reuse the Settings grid and `switchWithSides` for one current mode after the switch. Cover both modes, the accessible label, tooltip and unchanged `perspective` storage in declaration, baseline and switch tests. Fix any component defect in the shared helper with regression coverage, not parallel markup.
- [ ] 1.2 Update layout and state assertions in the focused General and preset browser tests, including `browser-run-presets-browser`, `desktop-run-presets-browser`, `run-field-layout-browser`, `run-start-switches-browser`, `status-indicators-browser` and `live-run-controls-browser`. Check alignment under Input, narrow wrapping, immediate changes, reload, preset application and temporary edits through Stop.
- [ ] 1.3 Update `README.md` and `docs/embedded-extensions.md` to match both projection states. Inspect both platforms and column widths with the browser tool on a disposable panel; leave existing panels untouched.
- [ ] 1.4 Rebuild setup resources and compare bytes against the base, including `setup.mjs`, `design-system.css` and `style.css`. Record only reviewed changes in `packages/control-panel/src/prerequisite-resources.ts`. With isolated browser and scratch, run `pnpm test:focus -- packages/control-panel/test/{prerequisite-delivery,prerequisite-foundation,prerequisite-view-browser,setup-file-row-browser,controller-reference,prerequisite-producer,target-machine-paths}.test.ts`.

## 2. Rendering follows the app through Run preset reset

- [ ] 2.1 Remove the Reset rendering button, wrapper, click handler and button-only tests. Keep the four Render controls and individual Clear override actions. Document the broader stopped-only reset in `docs/embedded-extensions.md` and check that no instructions still direct users to the removed button.
- [ ] 2.2 Exercise the real header reset in `render-settings-browser` and run it with `run-preset-wiring-browser` and the relevant preset browser tests. Check that Quality and field overrides disappear alongside another portable choice, app values return after reload without being copied, and named presets and other platforms survive. Cover the running lock, temporary edits and Stop.
- [ ] 2.3 Inspect Render and the header reset in the disposable panel. Run the focused browser checks with isolated profiles and scratch, recheck setup bytes on the final head and regenerate pins and rerun the seven focused resource tests if inputs changed. Stop all disposable instances.
