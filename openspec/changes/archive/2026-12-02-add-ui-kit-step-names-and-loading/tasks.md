# Tasks

## 1. Apps Input lists Hands only on platforms where it runs

- [x] 1.1 Leave Hands out of the Input options, summary and hint where it cannot run, keep a saved `hand` on save, and centre the dropdown busy spinner; cover with the Apps Hands browser tests.

## 2. UI Kit stepped sliders name their steps and dialogs show loading progress

- [x] 2.1 Add Slider `labels` and Dialog `closable`, `progress`, `setProgress` and `setText`; cover with UI Kit control, theme and lifetime tests.
- [x] 2.2 Show step names above or below the track, centre the touch ring on the nearest step dot, move the thumb on a track tap without grabbing it, and fill the dialog bar from its left edge or spin while progress is unknown; cover with UI Kit control tests.

## 3. The UI Kit scene's bottom-left stepper can be replaced in place

- [x] 3.1 Add the `stepper` prop to the UI Kit scene and export its type; cover with the UI Kit layout test.
- [x] 3.2 Rebuild the stepper when it is replaced and reveal the controls by flying them in; cover with the UI Kit layout test.

## 4. Panel dialogs, run status, rates and saved settings behave reliably

- [x] 4.1 Dialogs close and confirm again; Delete project stays busy until the project leaves the list; cover with dialog browser tests.
- [x] 4.2 Stopping reads yellow, header fps and Hz wait for a steady run, and saved settings lock and unlock with the run with rejected saves naming the setting; cover with run header and settings tests.

## 5. Rebuild refreshes an app completely and recovers leftover locks

- [x] 5.1 Rebuild reinstalls dependencies and clears the dev server dependency cache, and leftover component rebuild and embedded locks are recovered with one-line advice for others; cover with rebuild and lock tests.

## 6. Restart, Rebuild and Update live in a status bar on every page

- [x] 6.1 Add the status bar with needed-only, disabled-while-blocked items, Restart hidden while Rebuild is needed and a restart after a successful Rebuild; remove them from the menu and header; cover with status bar browser tests.

## 7. Jobs, Logs and Debug open in one console drawer on every page

- [x] 7.1 Add the console drawer with inverted filter chips, panel-kept Hands lines, the running app's Debug, an Overlay app setting and no Hands settings on Headset; remove the Apps activity column and the Hands Log tab; cover with console, activity log and Hands page tests.
- [x] 7.2 Order chips by meaning (job life then failures; App, Hands, Jobs, Panel then levels), file the app's dev server lines under App, give an open drawer page scroll room for content under it and a visible shadow; cover with console tests.

## 8. The Build tab shows the saved package title and explains mesh packaging limits

- [x] 8.1 Show the saved package title and fail a mesh layer whose plugin declares no package files with a one-line reason; cover with build and mesh package tests.

## 9. Every page shares one edge, scrollbar and field rule

- [x] 9.1 Pages end their bottom padding above the status bar, page and panel scrollbars stay in their content area behind the header and drawer, scrolled edges fade only while content is hidden there, checkboxes take the field fill and hover border, switches the same hover border, and colour pickers the field fill ring; cover with page spacing, console and design system tests.

## 10. Headset setup's toolchain settings stay out of Settings

- [x] 10.1 Add a config-only `hidden` flag for plugin settings, mark the Headset toolchain fields hidden and point setup messages at Headset setup; cover with plugin settings and Headset packager tests.
