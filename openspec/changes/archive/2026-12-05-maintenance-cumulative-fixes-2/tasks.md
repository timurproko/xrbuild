# Tasks

These groups match the draft PR's Implementation outcomes in order.

## 1. The Preparing page shows one short sentence per stage

- [x] 1.1 Map launcher lines that start a stage to fixed sentences and keep other lines, warnings included, in the terminal only.
- [x] 1.2 Update the Preparing unit and browser tests for the sentences, a warning and the reuse stage.

## 2. Dropdown lists show above the modal dialog holding them

- [x] 2.1 Attach floating lists and popovers to the nearest modal dialog before the fullscreen element and the body.
- [x] 2.2 Add a unit test for the dialog, page and fullscreen cases.

## 3. A progress dialog's subtitle is one line

- [x] 3.1 Clamp the progress dialog subtitle to one line, keeping two lines on loading cards and four for Update results.
- [x] 3.2 Add a stylesheet test for the three clamps.
- [x] 3.3 Re-audit the packaged prerequisite stylesheet built from the design system (only internal class selectors were added).

## 4. Build answers the first press

- [x] 4.1 Defer the settings redraw while a pointer is pressed until after its click, and wait for pending settings writes before requesting the package.
- [x] 4.2 Add a browser test with a typed title and one real press on Build.
- [x] 4.3 Disable Build and open its dialog on the press, keep a packager last known ready pressable while it is checked again, and let the build wait for that check and any platform save.
- [x] 4.4 Add a browser test pressing Build while the packager status is held.
- [x] 4.5 Explain an unpublished app's disabled Build in its tooltip instead of an error line, with a browser test.

## 5. Installing a plugin's dependencies asks for a restart

- [x] 5.1 Record each plugin package's installed direct dependencies in the discovery snapshot and its code entries.
- [x] 5.2 Add discovery and panel tests for a packager whose dependency is installed after loading.

## 6. The development snapshot mirrors every prepared runtime generation

- [x] 6.1 Mirror prepared generations of the regular user root at preparation and on reuse, rebinding only receipt sources and replacing changed generations.
- [x] 6.2 Add a snapshot test for a delivery runtime, skipped caches, a generation without a receipt, re-preparation and unchanged reuse.
- [x] 6.3 Describe the mirror in the development guide.

## 7. Build prepares a missing runtime through its plugin

- [x] 7.1 Before staging and source export, prepare each selected runtime generation that is missing or fails its check through the owning plugin's `delivery-runtime-setup` export, then check it again.
- [x] 7.2 Add tests for preparing once, skipping a prepared or unselected runtime, a plugin without a preparation and a preparation that leaves nothing usable.
- [x] 7.3 Document the export for plugin authors.

## 8. The package check and folder opening stop refusing and waiting needlessly

- [x] 8.1 Treat build-configuration and output folder names as generic in the author-root backstop, with a test on supplier-style paths.
- [x] 8.2 Skip the plugin discovery scan for requests that only open a folder or file, with a test that other writes still scan.
- [x] 8.3 Show an Opening status pill left of every open-folder icon at the press, held about three seconds through redraws, with a browser test, and re-audit the packaged stylesheet.

## 9. Package rows show the file once and new builds slide in

- [x] 9.1 Show each package as one plain (not bold) line of file name and size, animate only packages that arrive after the list first showed, resume that animation across redraws, and re-audit the packaged stylesheet.
- [x] 9.2 Add a browser test for the row text, the arrival animation and a redraw that does not replay it.
- [x] 9.3 Slide a deleted package out in reverse, kept out of sight until the list drops it, with the browser test extended.
- [x] 9.4 Show a row's delete icon only while the row is hovered or focused (always without hover), with the browser test extended.
- [x] 9.5 Watch the builds folder while the panel serves pages so a package removed or added outside the panel updates the list, a row that goes any way sliding out, with a watch test and the browser test extended.
- [x] 9.6 List the builds under the Build button so a new or deleted build never moves it, with the browser test extended.
- [x] 9.7 Watch the builds folder without creating it, so serving pages writes nothing in the workspace, with the watch test updated.

## 10. Packages carry the app's names, not the tool's

- [x] 10.1 Name the Desktop package's host after its package ID, as Station does, and its configuration app.json, with package.json and README.txt naming that program.
- [x] 10.2 Make the host read app.json beside it, falling back to xrb-app.json for older packages, and recognise both in running-host detection.
- [x] 10.3 Update package tests, fixtures and docs to the new names.
- [x] 10.4 Name the Desktop archive after the package title and version (<title>-<version>.zip) and the Station archive after the title alone (<title>.zip), with tests where title and ID differ.
- [x] 10.5 Show a package's version after its file name in the list when the name does not carry it, with a browser test.
- [x] 10.6 Let a packager's package ID follow the package title at every build, which Station's does, with panel and Station tests.
- [x] 10.7 Offer Fullscreen on Build, saved per platform and shown checked and fixed where the packager declares fullscreen (Station), freezing it into the package, with panel and browser tests.

## 11. A focused field shows one ring

- [x] 11.1 Give a focused text field the dropdown's single accent ring, keep an open or focused dropdown's ring while hovered, re-audit the packaged stylesheet, and add a browser test.

## 12. A package version set by hand is kept

- [x] 12.1 Refuse only a version that a package still in the list carries, offering the next free version, so a version set by hand is built and the next counts from it, with a panel test that another platform keeps its own version.
- [x] 12.2 Save a version set by hand for its platform on Enter or blur (and from Patch, Minor or Major), so no redraw puts the stored version back, refusing a malformed one, with a browser test.
- [x] 12.3 Keep a just-set value on every copy of the project the page holds while it saves, so no redraw shows the earlier one, save the version on Enter, and show a spinner on the version field while a save takes time, with a browser test.

## 13. Rebuild stays at hand and the chosen platform answers hover

- [x] 13.1 Report pending plugin services as needing a rebuild on the host route and show Rebuild in the status bar whenever Publish and Build are locked, so closing the toast keeps it, with a browser test.
- [x] 13.2 Give the chosen platform segment the selected app's hover fill, with a browser test.
- [x] 13.3 Let Rebuild finish and ask for a restart when plugin code changed since the panel started, so its dialog restarts the panel by itself instead of failing with Restart needed, with panel tests.
- [x] 13.4 Label the Build Embed toggle Embedded.
- [x] 13.5 Give a checked toggle pill such as Embedded the selected app's hover fill, re-audit the packaged stylesheet, and extend the browser test.
- [x] 13.6 Show a spinner on Embedded while its choice saves and take no further press until it is saved, with a browser test.

## 14. Job logs show every line and jump back to the latest

- [x] 14.1 Show every line in the package, Rebuild and Update progress dialogs and the console's job logs, follow new output only at the end, and offer an arrow that jumps back to the latest output when scrolled up, with browser tests.
- [x] 14.2 Remember whether a log follows its output so a log filled while hidden opens at its latest line, with a browser test.
- [x] 14.3 Show every line in every copy-block log, including setup dialogs and opened Jobs cards, with browser tests.
- [x] 14.4 Start a prerequisite install at once from Install when its plan needs no file, keeping the plan lines in the log, with a browser test.
