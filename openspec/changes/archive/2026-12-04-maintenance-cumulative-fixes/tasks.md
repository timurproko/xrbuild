# Tasks

These groups match the draft PR's Implementation outcomes in order.

## 1. Update checks untracked collisions for incoming paths only

- [x] 1.1 Limit the untracked listing to incoming paths and non-folder parents, in bounded command lines, keeping every existing refusal; tests cover unrelated ignored trees, file-versus-folder and case collisions and batching.
- [x] 1.2 Stop accumulating unstreamed raw Git output through the line splitter while keeping failure messages and streamed callers; tests cover both.

## 2. Status bar shows only the highest-priority maintenance action

- [x] 2.1 Replace the Restart-only hiding rule with Update, Rebuild, Restart priority in `status-bar.js`, keeping reasons, blockers and page-forced states.
- [x] 2.2 Show the next lower needed action beside Update while the most recent Update job failed; unit tests cover both rules.
- [x] 2.3 Update the status bar browser test for the priority states, including a failed and a running Update and nothing needed.
- [x] 2.4 Describe the single visible action in the README.

## 3. Startup dialog shows footer text only when startup failed

- [x] 3.1 Remove the setup-continuation hint from the startup page markup and script, keeping the failure guidance.
- [x] 3.2 Extend the bootstrap browser test to assert the hint is absent while startup is running.

## 4. A platform choice stays selected while its save is pending

- [x] 4.1 Overlay the pending (or newest queued) platform choice on reloaded project data until the save completes or fails.
- [x] 4.2 Add a browser test holding the manifest write across reloads, a newer click and a refused save.

## 5. The status bar shows its top line

- [x] 5.1 End the page's bottom fade above the status bar's border and assert it in the status bar browser test.

## 6. The app Hands preset shows no unavailability sentence under it

- [x] 6.1 Remove the hint and its helper from the app Hands preset field, keeping the status pill, with a guard test.

## 7. Hands receives its data when reads are slow

- [x] 7.1 Never start a Hands poll while a read is in flight, so a read slower than the poll interval is still applied.
- [x] 7.2 Add a browser test with slow reads, and bring the sidebar tabs test up to date with the current Hands tabs.

## 8. Segmented choices show the dropdown hover

- [x] 8.1 Give unselected segmented buttons the dropdown hover fill and border instead of the accent tint.
- [x] 8.2 Extend the hover browser test to compare a segmented choice with a dropdown and keep the pressed look.

## 9. The host Rebuild links its prerequisite test program

- [x] 9.1 Link `ws2_32` into `mesh-prerequisite-tests`, which compiles the address check in `prerequisite_contract.cpp`.

## 10. Embed stays usable while a platform choice saves

- [x] 10.1 Keep the Embed toggle enabled during a platform save, show the choice made, and write it after that save.
- [x] 10.2 Update the Embed browser test: the toggle is not disabled and its write waits for the platform request.

## 11. Hands tabs make room for the preset action

- [x] 11.1 Re-measure the Hands tab bar when a tab action is added or changes size, so tabs become icons when needed.
- [x] 11.2 Add a browser test that adds and fills a tab action after mount.

## 12. Dev snapshots keep installed packages whole

- [x] 12.1 Keep `build` and `builds` folders that sit inside `node_modules` when copying a dev snapshot, with a test.
