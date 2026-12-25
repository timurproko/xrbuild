## 1. Headset Run values carry controller bindings

- [x] 1.1 Accept optional whole `controllers` bindings in Headset Run values, checked as a schema's bindings, and refuse them on Browser and Desktop.
- [x] 1.2 Stamp the admitted Headset Run bindings on Publish, Build and Export, named after the applied preset or Custom, and keep the app's own mapping when none are saved.
- [x] 1.3 Cover the value's refusals and the stamped mapping's bindings and name in tests.

## 2. One preset menu for the Headset block

- [x] 2.1 Remove the Controller schemas menu from the controller sections and save binding edits to the app's Headset Run working copy.
- [x] 2.2 Draw the saved Run bindings, or the app's own mapping when none are saved, and redraw them when a Run preset is applied or reset.
- [x] 2.3 Remove the schema-choice save path and its styles.
- [x] 2.4 Cover the edit, save, reset, apply and reload journey through the one menu in the browser tests, and update `docs/controller-mappings.md` and `README.md`.

## 3. Saved schemas stay available

- [x] 3.1 Copy the workspace's controller schemas once into Headset Run presets on panel start, skipping apps' own Custom mappings and bindings a preset already carries, and record that the copy ran.
- [x] 3.2 Cover the copy, its skips, the record and a workspace without a store in tests.
