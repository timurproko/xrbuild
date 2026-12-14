# Tasks

One task group per fix item and PR outcome, in order; later fixes append new groups.

## 1. Duplicate: the panel duplicates a live app into a new project in its section, with a fresh identity and no build output

- [x] 1.1 Add a duplicate module that walks the source with the contained, link-free traversal and the shared exclusion list, including signing identities.
- [x] 1.2 Rewrite the copy's identity: manifest name, `package.json` name, platform package title, ID, version and packaging history, and publication.
- [x] 1.3 Reserve `projects/<section>/<folder>/`, write the manifest last and remove the reserved folder on failure, never replacing an existing destination.
- [x] 1.4 Add `POST /api/projects/<id>/duplicate` with the idle, writable-path and editable-project checks and its 400/409 answers.
- [x] 1.5 Cover workspace and embedded sources, sections, exclusions, identities, name conflicts and busy refusals in server tests.
- [x] 1.6 Keep authored files with a Duplicate-only skip rule, drop a build-backed app's declared output, reset identity without packager metadata and make re-derived IDs unique.

## 2. Duplicate: the project row menu offers Duplicate with the New project name dialog

- [x] 2.1 Add `Duplicate` to the row menu, hidden for archived projects and broken manifests.
- [x] 2.2 Ask for the name with the New project field, hint, validation and conflict message, then select the new project.
- [x] 2.3 Cover the menu visibility and the dialog request in UI tests.

## 3. Item 2: a new or duplicated project shows progress while it is created and its detail and run controls render at once

- [x] 3.1 Render the created project from the create answer (list, section, selection, detail, run header) and reload in the background.
- [x] 3.2 Show a spinner and progress label on the dialog button while New project or Duplicate runs.
- [x] 3.3 Cover the immediate render, background reload and button progress in UI tests.

## 4. Item 3: the Run view's 2D/3D switch is labelled Camera, with 2D and 3D shown on its two sides

- [x] 4.1 Add side labels to the shared switch (`switchWithSides`, styles, mirrored variant) and document them with a gallery example.
- [x] 4.2 Accept `onLabel` and `sides` on switch declarations and use `onLabel` for the on chip.
- [x] 4.3 Declare Desktop and Browser's switch as Camera with 2D left and 3D right, and render declared sides with the component.
- [x] 4.4 Cover the component, validation, declarations and chips in tests and update the developer docs.

## 5. Item 4: right and middle mouse buttons reach apps as input events, and no context menu opens over a running app

- [x] 5.1 Suppress the context menu on the app document for the runtime's lifetime.
- [x] 5.2 Press and release interaction targets with the primary button only, including chorded releases.
- [x] 5.3 Report named button presses and releases through `runtime.onMouseButton`, chords included, and export the types.
- [x] 5.4 Document mouse buttons in the runtime README and cover them in runtime tests.
- [x] 5.5 Press targets on a chorded left press, report buttons released off the canvas, and report a real mouse only.

## 6. Item 5: switch side labels are smaller, regular-weight and muted text that never changes with the switch state

- [x] 6.1 Restyle side labels as subordinate text and document it, with 3D and disabled gallery examples.
- [x] 6.2 Keep the standard switch look in every state when mirrored, and pin both styles in tests.

## 7. Item 6: apps choose their own rendering quality (anti-aliasing and render scale), applied per eye in every non-headset run

- [x] 7.1 Add the shared rendering model (choices, validation, resolution, launch parameters, page stamp) to the runtime.
- [x] 7.2 Apply the settings per eye (multisampled target, FXAA/SMAA pass, render scale) and report `runtime.rendering`.
- [x] 7.3 Validate `rendering` in the manifest and show Settings > Render with design-system dropdowns.
- [x] 7.4 Carry the choice to browser, native, dev and built runs and stamp packages, publications and the preview page.
- [x] 7.5 Document the settings and cover the model, passes routing, panel and wiring in tests.

## 8. Item 7: Rebuild brings the current runtime into workspace apps

- [x] 8.1 Find an app's core copies and classify them as current, unedited (record or core history) or edited.
- [x] 8.2 Refresh unedited copies by writing a new folder and swapping it in, record what was written, and log it.
- [x] 8.3 Refresh before every workspace app Rebuild; refuse edited copies and add Replace with core runtime.
- [x] 8.4 Document it and cover refresh, refusal, replace, hard links and library copies in tests.

## 9. Item 9: Render settings apply live while the app runs

- [x] 9.1 Serve the saved Render settings to the run (`/api/app-rendering`) and save them during a run.
- [x] 9.2 Keep the Render dropdowns editable during a run and save each change at once.
- [x] 9.3 Re-apply render scale and rebuild each eye's passes live in the runtime; expose `setRendering`/`onRenderingChange`.
- [x] 9.4 Rename the Rendering tab to Render; document live changes and cover route, watcher and wiring in tests.

## 10. Item 8: hands are drawn over the scene in every eye and pass

- [x] 10.1 Enable depth writes before the hands' depth clear so it works after any app material.
- [x] 10.2 Add `handsOverScene` / `handsObject.overScene` for apps that want scene occlusion.
- [x] 10.3 Document the layer and cover the masked-depth clear and the opt-out in tests.
- [x] 10.4 Reserve the last drawing layer for tracked hands after UI and headset overlays, and verify ordering and fresh depth for both eyes.

## 11. Item 10: a standard instruction bar, content card and gesture icons in the UI Kit

- [x] 11.1 Add `GuideBar` with icon slot, tracked verb and sentence, detail sheet, Next, progress fill and animations.
- [x] 11.2 Add `GlassCard`, the gesture icons and Label tracking/uppercase; export them with React wrappers.
- [x] 11.3 Keep the Board and Dialog glass's background colour under their tint.
- [x] 11.4 Show both in the UI Kit showcase (with and without progress), document them and cover them in tests.

## 12. Item 11: Rebuild always brings the latest core into the app

- [x] 12.1 Refresh every differing core copy on Rebuild; move an edited copy to a timestamped backup and log files and backup.
- [x] 12.2 Remove Replace with core runtime from the row menu, the client and the server route.
- [x] 12.3 Leave backups out of installs, Copy, Duplicate, embedded inputs and packages.
- [x] 12.4 Update docs and OpenSpec, and cover backup, log, exclusions and the menu in tests.
- [x] 12.5 Read first-format core-copy records and persist the pending install before swapping any copy (review 5).
- [x] 12.6 Live Off on a multisampled context draws through an unsampled target; unset live fields keep app defaults.
- [x] 12.7 Release GuideBar fill resources exactly once and advance the showcase's Clear progress at 60 fps.
- [x] 12.8 Redraw GuideBar as a slim bright frosted pill that hides what is behind it, with Lucide gesture icons.
- [x] 12.9 Draw GlassCard on the Board's surface in the kit's type; record the design rules in the UI Kit docs.

## 13. Item 12: Rebuild and Rebuild all bring out-of-date workspace apps up to date

- [x] 13.1 After the host steps, run each out-of-date workspace app's Rebuild, skip current ones and summarise failures.
- [x] 13.2 Report apps that need Rebuild from the host status, show them in the status bar's indicator and dialog.
- [x] 13.3 Update docs and OpenSpec, and cover the apps step, the indicator and the dialog in tests.

## 14. Kit text always in the kit font, and a visible guide bar progress channel

- [x] 14.1 Ask the page for the theme's family and redraw labels, and wrap card and bar text again, once its face arrives.
- [x] 14.2 Strengthen the guide bar's progress track and channel so they read on the light pill.
- [x] 14.3 Document it and cover the redraw in tests.

## 15. Item 13: frostier glass panels with a frost strength option

- [x] 15.1 Make the panel glass blur fully (ior 1.5) with smoother, stronger default frost and a touch more tint.
- [x] 15.2 Add `frost` to Board, Dialog and GlassCard and `setDefaultFrost` for the kit default; export the levels.
- [x] 15.3 Document it and cover the levels, the default and theme changes in tests.

## 16. Item 14: the guide bar on the Board's glass, one-sentence form and a designed progress meter

- [x] 16.1 Draw the guide bar on the Board's frosted glass with the kit's round Next and chevron Buttons, an optional eyebrow and a width that fits its content.
- [x] 16.2 Give progress a designed meter (edge capsule by default, ring and wash styles) with a sheen, a glowing head and a finish state that shows a check and emits `complete`.
- [x] 16.3 Let the bar own and release its hidden base labels exactly once, and document the redrawn bar in the UI Kit README.
- [x] 16.4 Cover the glass parity, kit Buttons, one-sentence form, finish, styles and lifetime in tests.

## 17. Item 15: an app assets/ folder

- [x] 17.1 Add `assetUrl()` to the runtime and `appAssets()` (`@app/runtime/vite`) serving `assets/` in dev and shipping it as `dist/assets/`.
- [x] 17.2 Build the template and the UI Kit showcase with `appAssets()`; the panel ships `assets/` for older Vite configs; packages accept the usual audio types and name an unsupported file.
- [x] 17.3 Document the convention and cover the URL, the plugin, the dev server, the panel copy and Duplicate in tests.

## 18. Item 16: an animated gesture hand from the app's model

- [x] 18.1 Add `GestureHand`: lazy meshopt glTF loading from the app's URL, clip lookup per gesture, repeat or back-and-forth loops with holds, crossfades, a holographic lens-clipped material and a fit to the lens.
- [x] 18.2 Show it in the GuideBar's icon slot for content with a `gesture`, with the line icon as the fallback, and give the UI Kit showcase gestures and an optional model in its assets/.
- [x] 18.3 Document it and cover loops, loading, fit, crossfade and the fallback in tests with a primitive placeholder rig.

## 19. Items 17 to 19: centred meter, the stereo text finding and guide bar polish

- [x] 19.1 Centre the guide bar's edge meter with equal margins, clear of the buttons.
- [x] 19.2 Show that the condensed text in Ascendis captures is side-by-side packing, with an app copy and stretched-eye screenshots.
- [x] 19.3 Give the bar a light frosted tone in glass themes, smaller text, a raised meter, a refined fill without glow and a silent completion by default.
- [x] 19.4 Turn the gesture hand to the user's view, fit it over the whole clip, smooth its loop and wrist, and restyle its lens as a glass inset.
- [x] 19.5 Document it and cover the tone, silence, orientation, lens and continuous loop in tests.
- [x] 19.6 Match the welcome Board and centre smaller type and a rounded meter in one column, with layout tests and matched stereo comparisons.
- [x] 19.7 Present an upright hand in a shallow glass well with a line fallback and check skinned pose continuity at turns and gesture changes.
- [x] 19.8 Hold a fully visible check before exit and notification; document both APIs and test early hides, reset, replay and disposal.
- [x] 19.9 Keep the showcase at full through the hold and fade; check replay, the showcase build, module boundaries and dark and bright stereo views.
- [x] 19.10 Crossfade the hand to a generated rounded check in its glass well with the same material; preserve line fallback and hold.
- [x] 19.11 Draw the guide over scene depth by default with an opt-out, matching Board frost on each eye's finished scene; check stereo overlap and material parity.
- [x] 19.12 Centre the type and a half-width capsule horizontally and vertically on the whole bar, widening both ends equally to clear the hand and buttons.
- [x] 19.13 Preserve each eye's viewport and scissor through nested overlay captures; exercise two guides with an ArrayCamera on both a render target and the canvas.

## 20. Item 20: the Camera switch names its state on the right

- [x] 20.1 Add a design-system switch with one live state label on its right and use it for Camera (3d on, 2d off).
- [x] 20.2 Document it in DESIGN-SYSTEM.md and the gallery and cover the component, the declaration and Camera in tests.

## 21. Item 21: the status bar's Rebuild clears when a rebuild ends

- [x] 21.1 Mark the out-of-date app list stale when a rebuild, app rebuild or update ends and read it fresh on the next host status.
- [x] 21.2 Re-read the host status on the page and in the status bar when an app rebuild ends, with a browser test.

## 22. Item 22: an optional close X for apps

- [x] 22.1 Add the close X to the runtime from the launcher return control, shown only in a fullscreen native host, closing through the host.
- [x] 22.2 Add Debug > Close button per app, saved in the app, passed to runs and stamped into packages, with docs and tests.

## 23. Item 23: Restart is one continuous transition

- [x] 23.1 Keep Restarting up through the reload and hand it to the reloaded page until that page is ready, with no Loading in between.
- [x] 23.2 Cover the handoff with a browser test.

## 24. Review 9: package identities, the close X in online packages and a stale Rebuild read

- [x] 24.1 Reserve the package ID a build would derive from an app's title, not only stored IDs, when a duplicate derives its own.
- [x] 24.2 Clear a duplicate's retained ID for an unselected platform with no packager or history, keeping that section's other settings.
- [x] 24.3 Carry the Close button choice in the address a Desktop package with Embed off opens, and in its frozen configuration.
- [x] 24.4 Save Close button off as an explicit false, so it overrides an app whose code turns the X on.
- [x] 24.5 Make every reader that arrives while an old read finishes wait for the fresh Rebuild list.

## 25. Item 24: Perspective camera and a Jobs count that matches the Logs dot

- [x] 25.1 Show the Jobs count as a small accent number with no badge, sized and centred like the Logs dot.
- [x] 25.2 Rename Camera to Perspective camera as a plain switch on in 3D, and withdraw the state label component.
- [x] 25.3 Cover both with a browser test and re-pin the setup resources.

## 26. Item 25: Rebuild hides while it runs, and a closed session keeps the default bar

- [x] 26.1 Hide the status bar's Rebuild while a Rebuild, Rebuild all or app Rebuild is queued or running, and show it again only if the read after it ends still needs it.
- [x] 26.2 Keep the default status bar (More alone, actions unavailable) when the session closes, with no Session closed item.
- [x] 26.3 Cover both with browser tests.

## 27. Item 26: one gap around the project list

- [x] 27.1 Give the project sidebar one gap, the card's inline inset, from the tab line to the first item, at both sides and below the last item, in Active and Archive (checked by screenshot; visual, so no test).

## 28. Item 27: live run controls never flick back

- [x] 28.1 Hold the Perspective camera value from the click (before its render) until the run reports it, a refusal or five seconds.
- [x] 28.2 Show a live UI Kit setting at once during a run and revert it once only if the app refuses it.
- [x] 28.3 Cover the switch, Render scale and Anti-aliasing with a browser test that samples every frame.

## 29. Item 29: Dev server follows shared core sources without Rebuild

- [ ] 29.1 Resolve declared runtime, UI Kit and component library imports to the panel checkout for workspace Vite dev runs, without changing app files or copies.
- [ ] 29.2 Preserve the app configuration and shared dependencies, watch the linked sources per server and reload on edits in browser and native runs.
- [ ] 29.3 Filter only live-linked copy differences from Rebuild status during the run, preserving explicit Rebuild and all other reasons.
- [ ] 29.4 Document the one-time panel Restart and Dev server switch. Cover Windows paths, older copies, transitive imports, reload, independent runs, cleanup, status and off-mode isolation in scratch logic tests.

## 30. Item 28: a desktop window starts with its app icon

- [x] 30.1 Load the app's icons before the native host creates its window and register them on the window class, so the taskbar button never shows a blank placeholder.
- [x] 30.2 Cover the launch arguments that carry the icon (own, generated default, built-in) with a logic test.
