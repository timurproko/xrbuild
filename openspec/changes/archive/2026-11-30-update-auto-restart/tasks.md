# Tasks

## 1. A successful Update that needs a restart restarts the panel automatically when idle

- [x] 1.1 Add a non-forcing in-place restart that reports a refusal instead of failing when the panel is busy.
- [x] 1.2 After a successful Update with a restart requirement, close the result dialog and run that restart; on refusal, show the result with Restart and Close.
- [x] 1.3 Cover success, busy refusal and failed-Update paths in the rebuild dialog tests.

## 2. A running app shows its status and Stop in every page header

- [x] 2.1 Serve the run state without its log at `GET /api/run/state`.
- [x] 2.2 Add a shared header control that polls it and stops the running app, excluding Debug's background run.
- [x] 2.3 Mount it on every tool page and on Plugins and Settings, replacing the page's idle Start and status while an app runs.
- [x] 2.4 Cover the presentation and mounting in tests.

## 3. Workspace plugin builds stay valid across core checkouts

- [x] 3.1 Record the plugin SDK and pinned-dependency fingerprint in native build receipts and accept a matching receipt from another core checkout.
- [x] 3.2 Skip native receipts for hand-mesh plugins in the plugin catalog.
- [x] 3.3 Skip hand-mesh plugin folders when listing host provider DLL folders.
- [x] 3.4 Cover shared, changed and older receipts and a stale hand-mesh receipt in tests.

## 4. The Hands sidebar and Display box fit and tell the truth

- [x] 4.1 Make shared stacks one column as wide as their container.
- [x] 4.2 Wrap a hand layer's Install and state badge below its title in a narrow sidebar, keeping the switch and remove on the title row.
- [x] 4.3 Place workspace sidebar scrollbars in the sidebar's side padding.
- [x] 4.4 Disable an unready mesh layer's choice in the Hands Display widget.
- [x] 4.5 Keep a running mesh hidden when Display clears it.
- [x] 4.6 Group the Display box into Skeleton (provider name) and Hand mesh (short layer name), each row with a reserved state badge.
- [x] 4.7 Show only the checkboxes and names when the Display box is collapsed, at the sidebar checkbox text size.

## 5. Start/Stop and its status are one run control

- [x] 5.1 Add a shared fixed-width run control pairing the run button with a coloured lifecycle status, sized to its longest caption and centred.
- [x] 5.2 Use it on Apps, Hands, Debug, the running-app header and the fullscreen Hands viewport.
- [x] 5.3 Rename the not started caption to Ready and observation dropped to Dropped, moving names into the hover text.
- [x] 5.4 Drive the Apps list run dot from the header status, updating it in place.
- [x] 5.5 Keep the fps and Hz widgets visible on Apps and Hands while nothing runs.

## 6. Restart shows no spurious errors

- [x] 6.1 Keep the last loaded plugins when a refresh is refused and treat missing plugins as none in platform choices.
- [x] 6.2 Do not report unreachable-panel errors while the page's restart dialog is open.

## 7. Skeleton shininess

- [x] 7.1 Add a bounded shininess to the hand appearance profile and the native host's validation.
- [x] 7.2 Drive skeleton joint and bone roughness from it and give the material a built-in reflection scaled by shininess.
- [x] 7.3 Add Skeleton shininess to the Display tab and cover it in tests.
- [x] 7.4 Show the Display joint, bone and pinch/grab choices as checkboxes.

## 8. Synthetic hands for adjusting visuals

- [x] 8.1 Let the built-in simulated input hold its hands still in an open pose.
- [x] 8.2 Offer it as Synthetic hands in the Hands provider list, starting two still hands.
- [x] 8.3 Start the Hands viewport with the monitor frame and test object hidden.
- [x] 8.4 Author built-in synthetic clips (still, wave, pinch, grab, point and tap, count, circle) in the native provider.
- [x] 8.5 Offer an Animation choice for Synthetic hands that travels with Start and restarts a running session.

## 9. Pause

- [x] 9.1 Add host pause messages (panel to host, retained host to page) and a runtime frame gate that holds animation frames while paused.
- [x] 9.2 Add a run pause route and paused run state, reset by every new or ended run.
- [x] 9.3 Add a pressed Pause button to every run control, freeze the Hands preview while paused and show the paused status.
- [x] 9.4 Hold the Debug cards while a run is paused.

## 10. Hands presets like Debug

- [x] 10.1 List only added Hands presets, keep the base settings first and unlisted, and confirm deletes.
- [x] 10.2 Omit the menu's leading separator when no presets exist yet.
- [x] 10.3 Show a failed adjustment save as a toast.

## 11. Debug defaults and library

- [x] 11.1 Ship the new built-in Debug presets: Performance (frame, renderer, session, machine; overlay bottom at 0.35), Cameras (RGB and IR) and System at full width.
- [x] 11.2 Outline the widget library tiles at rest.
- [x] 11.3 Place a Debug card's switch after its choice, on the right.

## 12. Python package progress

- [x] 12.1 Report byte progress from uv's download cache while plugin Python packages install, below 100% until done.

## 13. Cancel a rebuild

- [x] 13.1 Let a running host rebuild be cancelled: abort its process tree and end the job as cancelled through the failed-build path.
- [x] 13.2 Offer Cancel in the Rebuild dialog while a host rebuild runs.

## 14. Status consistency

- [x] 14.1 Capitalise run captions and the Restart, Rebuild and Update chips.
- [x] 14.2 Keep Hands tracking states out of the run control and show them, and every mesh layer state, in banded Display rows with grey Ready.
- [x] 14.3 Keep the Jobs and Log clear buttons in place, disabled when empty.
