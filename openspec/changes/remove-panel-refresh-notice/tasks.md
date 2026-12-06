## 1. Development file changes use the existing Restart while stylesheet updates remain live

- [x] 1.1 Remove the file-change toast, Refresh action, automatic reload and their exclusive tracking/status code.
- [x] 1.2 Preserve shared asset-change events and stylesheet replacement, including load failure fallback.
- [x] 1.3 Remove obsolete notice tests and add no-toast/no-automatic-reload coverage for idle and busy pages.
- [x] 1.4 Update development documentation and the control-panel requirement delta.
- [x] 1.5 Reuse the status-bar Restart for assets a stylesheet swap cannot cover, preserving pending document state across polls and normal work blockers.
- [x] 1.6 Cover priority, early events, failed/unmatched CSS, and clearing after the existing explicit Restart loads fresh HTML and scripts.

## 2. Fresh developer launches use the normal integrations in an isolated snapshot

- [x] 2.1 Reuse the existing snapshot launcher with automatic main-workspace source discovery and explicit source configuration for independent checkouts.
- [x] 2.2 Route fresh repository-mode server and shortcut launches to the same snapshot identity without writable source fallback or child recursion.
- [x] 2.3 Cover source preservation, precedence, snapshot copying/reuse, restart leases and shortcut bootstrap compatibility with targeted checks.
- [x] 2.4 Switch the live panel, verify the installed plugin catalog and unchanged source inventory, and document the launch policy and intentional differences.

## 3. Hands and Debug tabs share their existing panel glyph identities

- [x] 3.1 Add shell favicons through the existing SVG emoji identity helper, using each page's existing panel glyph.
- [x] 3.2 Cover glyph matching and light/dark/system updates, verify the live pages and list other missing favicons without changing them.

## 4. Explicit Restart waits for real preparation and shows readable recovery

- [x] 4.1 Confirm the first-copy timeout and clamped recovery text from logs and code.
- [x] 4.2 Follow responsive preparation progress beyond the old timeout, bound unavailable-server requests, and show real failures without clipping.
- [x] 4.3 Cover slow preparation, unavailable and explicit failures, fresh-document handoff and unchanged snapshot payloads across Restart.

## 5. Preparation headings use Preparing workspace

- [x] 5.1 Update startup and shared restart headings, documentation and requirement wording.
- [x] 5.2 Update and run focused preparation/restart browser assertions.

## 6. Rebuild recovers dead ownership and stays separate from Restart

- [x] 6.1 Establish the interrupted Rebuild, lock ownership/timing and preflight/summary causes from code and live state.
- [x] 6.2 Recover proven-dead host locks while protecting live, changed and unsafe owners; run native work in parent-bound IPC workers with shutdown cleanup.
- [x] 6.3 Omit transient snapshot locks/state, refuse conflicting shutdown/admission and suppress restarting responses during Rebuild preflight.
- [x] 6.4 Cover recovery, cancellation, admission races, snapshot omissions and fully readable real failures with targeted tests.
- [x] 6.5 Run one live Rebuild to its terminal result, retain the log and report any separate compiler/dependency failure without unbounded follow-up.

## 7. Preparing workspace completes a fresh usable snapshot with shared build-style progress

- [x] 7.1 Run the existing readiness recipe in an isolated startup worker before serving the copied workspace, without a second copier or installer.
- [x] 7.2 Report five real preparation phases through the existing build-title formatter with a named step below, including in Restart progress.
- [x] 7.3 Cover structured phases, missing component readiness, reuse/restart and failure behavior with targeted checks.
- [x] 7.4 Verify one brand-new throwaway snapshot in the browser has all installed plugins/projects and current host/components without a manual step, then stop it and retain evidence.

## 8. Apps and Hands share identical idle header-rate widgets

- [x] 8.1 Establish the differing placeholder/markup and equal baseline shared CSS from computed browser values.
- [x] 8.2 Mount one shared rate widget and idle formatter on both pages, keeping live semantics and shared styles unchanged.
- [x] 8.3 Compare computed sizes, spacing, fonts and placeholder text exactly, survey other page headers and update focused idle assertions.

## 9. Development subprocesses and replacement servers stay console-free on Windows

- [x] 9.1 Hide the launcher's serving/replacement child while preserving inherited output, and audit worker/silent-restart subprocess paths.
- [x] 9.2 Cover hidden spawn options and normal snapshot/restart output with targeted tests, including hidden test-owned Node children.
- [x] 9.3 Replace the old live wrapper safely, verify its old console window closes, and confirm a status-bar Restart creates no visible console window.

## 10. Isolated snapshots preserve saved embedded project settings

- [x] 10.1 Compare the normal scoped working manifest and unchanged app-settings rules with the dev inputs/platforms and private plugin declarations, without operating the normal panel.
- [x] 10.2 Copy only validated current embedded working projects through the existing copier on first copy/explicit refresh; rebind isolated ownership/output paths and preserve source baselines while omitting caches, leases and other checkouts' state.
- [x] 10.3 Cover independent settings, scoped selection, reuse/backup refresh, invalid state and normal baseline-aware source updates; document the refresh policy and unchanged settings visibility conditions.
- [x] 10.4 Refresh the live snapshot with a retained backup, verify Desktop/Station/Headset and plugin/mesh settings parity, and retain read-only source evidence.

## 11. Failed artifact plans identify unlisted verified input paths

- [x] 11.1 Inspect real staged host/config bytes, current and normal host receipts, identical adapter code and non-blocking compatibility warnings without operating the normal panel.
- [x] 11.2 Retain the original artifact-plan error with bounded missing inventory names and exact staging paths, without aliases, input mutation or weaker verification.
- [x] 11.3 Cover direct/own/inventory membership lookups, bounds, unsafe/protocol names, unchanged unrelated errors and Desktop/Headset packaging paths with targeted tests.
- [x] 11.4 Verify the improved live failure and successful Desktop package for the same project, report Headset prerequisites and hand off the private adapter correction without editing it.

## 12. Debug Overlay switch answers only its pill

- [x] 12.1 Measure the Overlay field's enclosing label against the 40 × 24 px switch and confirm the label caused row-wide clicks and hover.
- [x] 12.2 Render the Overlay field as a non-label group so only the switch answers the pointer, keeping its geometry, accessible name and keyboard behaviour; leave other switch consumers, whose labels are sized to their own text, unchanged.
- [x] 12.3 Cover hover and clicks on the title and the empty row with real pointer events, failing on the previous markup and passing after the change.

## 13. Restart and open pages follow an external preparation

- [x] 13.1 Trace "The panel is still being prepared" to the preparing page refusing POST /api/restart with 405, which the browser reported as Restart failed.
- [x] 13.2 Answer changes during preparation as 503 with `preparing: true`; have Restart and a network failure follow the preparation, accepting the first panel that answers after the preparer as the fresh one.
- [x] 13.3 Let an open page follow a preparation by itself when its event stream drops or its status poll finds no panel, keeping failure dialogs for real failures.
- [x] 13.4 Reproduce the exact sequence in the browser (open page, external preparation, Restart clicked; and an untouched open page) with a real panel and preparer on one port, failing before and passing after.

## 14. Branch test failures are corrected to the intended behaviour

- [x] 14.1 Establish origins on the session base 721e3a2: the Apps rename outline assertion already fails there; the status-bar Rebuild-then-Restart case passes there and first fails at the interrupted-rebuild recovery commit.
- [x] 14.2 Align the rename assertion with the existing one-ring focus requirement and remove the overridden name-editor outline rule.
- [x] 14.3 Let the asynchronous restart that follows closing a finished Rebuild settle and close before the next status-bar case, since maintenance deliberately does not start while a restart is followed.
- [x] 14.4 End a failed restart as soon as its Close button is pressed, so maintenance clicked next is not ignored before the dialog's asynchronous close event; check for a preparation only when Restart got no answer at all, reporting a panel's own refusal unchanged.
- [x] 14.5 Run the wider control-panel unit and browser set covering this session's areas and record every remaining failure against the base.

## 15. Progress titles count real steps

- [x] 15.1 Make the shared progress label show only the current step of a real total, (X/Y), never an elapsed time or a percentage.
- [x] 15.2 Let a setup plan declare its steps; core logs each newly reached declared step, never backwards or past the total, and the install dialog shows it with the step named below.
- [x] 15.3 Count the packaged prerequisite stages (checking, converting, validating) and drop percentages from package, rebuild and setup dialog titles, keeping them in the log.
- [x] 15.4 Re-audit the pinned packaged prerequisite resources after the session's reviewed internal selector and bundle changes.
- [x] 15.5 Identify the black box seen during the install as another browser's picture-in-picture window, outside the panel.

## 16. A failed SOMA Station build explains itself

- [x] 16.1 Establish that a failed Station build of a new app version finished its archive and was refused at exclusive publication by the kept previous version of the same title-only name.
- [x] 16.2 Report that refusal with the package and folder it names, that it was kept, and what to do, instead of EEXIST; cover it in the publication tests.

## 17. Long package builds report their progress

- [x] 17.1 Keep the package pipeline stage and the current progress on the job, so the dialog title keeps its (X/4) through the whole target stage regardless of recent lines or the line limit.
- [x] 17.2 Name the current activity with its count in the package dialog subtitle, including the packager's archive entries in the target stage, sending progress to pages at most once a second without losing the latest.
- [x] 17.3 Report the mesh runtime inventory, payload hashing, staging copy and its checks, the delivery scan and fingerprint, and the staged tree checks with one rate-limited line modelled on the archive line and a closing line; state the closure totals before copying.
- [x] 17.4 Log how long each named check of the stage took, or after how long it failed.
- [x] 17.5 Trim job lines oldest ordinary line first, on the server and in pages, so the plan, warnings, measurements and the final error survive long per-file output.

## 18. Each package version gets its own folder

- [x] 18.1 Establish why an earlier title-only package stopped the next version: the same-version check passed, and only the shared file name collided at publication; the earlier package was listed under its own channel only.
- [x] 18.2 Publish each build into builds/<channel>/<version>/, refusing a version that is not a safe dotted-number segment before any job, and leave no empty version folder after a failed build.
- [x] 18.3 List packages from version folders and the earlier flat layout without moving any, count both for the same-version refusal, list an unreadable package with a note, and delete by channel, version folder and name, removing an emptied version folder.
- [x] 18.4 Confirm read-only that no installed packager assumes the flat channel folder; keep the source export, which is not a versioned package, where it is.

## 19. Package progress logs one line per whole percent

- [x] 19.1 Log core's running progress each time the whole percent of the bytes (of the files without a bytes total) goes up, as an integer, every 10 seconds when no total is known, keeping the first and closing lines.
- [x] 19.2 Keep only the latest of consecutive per-entry `[n/N]` packager lines of each whole percent in the target stage, dropping the blank lines after them, on the server and in pages, while the subtitle follows every line.
- [x] 19.3 Keep one line, in core's progress and in collapsed packager entries, when none was written or kept for 10 seconds while the pass still advances, with the interval injectable for tests.
