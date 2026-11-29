# Tasks

## 1. Persistent Debug card with header profile selection

- [x] 1.1 Move the per-app profile dropdown into a stable right-aligned Debug header without a tooltip, visible Profile label or Open Debug link, remove its Develop placement and cover selection persistence, fallback and workflow-tab visibility in focused browser tests.
- [x] 1.2 Keep supported apps' Debug cards visible while stopped or off, hide unavailable or unsupported Debug without hiding run warnings, disconnect other app runs and cover visibility, recovery and live connection ownership in focused tests.
- [x] 1.3 Remove repeated group subtitles and idle no-app-running notes from shared widgets while preserving library grouping and actionable diagnostics; cover all core and plugin cards in card tests and update docs/debug.md.
- [x] 1.4 Share a responsive widget grid between app and Debug pages, preserve preset order and read-only app cards, and compare columns, gaps and row grouping at wide, medium and narrow widths in browser tests.
- [x] 1.5 Hide the Debug page's idle run-status row and combine Presets, Library and Overlay into a right sidebar with shared design-system tabs; cover responsive placement, keyboard navigation, indicators and saved edits in browser tests.

## 2. Debug without application-component rebuilds

- [x] 2.1 Resolve the self-contained Debug module from checked current owner sources independently of installed service state, preserving default installed resolution and containment checks for other modules.
- [x] 2.2 Cover missing, stale, failed, malformed and locked service caches with Debug API/source tests and retain strict rejection for ordinary installed modules; document the independent source-only contract.

## 3. Debug workspace controls and consistent framing

- [x] 3.1 Remove idle library notices, frame the board like the app, and use standard-size corner-aligned shared close icons without tooltips; cover quiet library, framing and removal controls in browser tests.
- [x] 3.2 Add a centered header Play/Stop control using managed job lifecycle and cover disabled, starting, running, stopping and failed actions in focused tests; group 5 defines its dedicated background-session semantics.
- [x] 3.3 Share Hands' right-panel resizing behavior with Debug, fit the active content within the available desktop height, preserve independent saved widths, support pointer, keyboard and reset, and cover height, resizing, reload and narrow layout in browser tests.

## 4. App Debug enable switch and matching profiles

- [x] 4.1 Replace the app dropdown's Default/None entries with the same named preset list as Debug, add a left-hand design-system enable switch and disable the dropdown while off; cover list parity and disabled behavior in browser tests.
- [x] 4.2 Preserve legacy None preferences and remembered per-app profiles across off/on, show exactly Debug is off., retain launch/package None semantics and test reload, app switching, fallback and stopped/running states.
- [x] 4.3 Stretch widgets to equal heights within each row and remove the Machine explanatory footer; cover row geometry and retained meters in focused tests.

## 5. Dedicated background diagnostic session

- [x] 5.1 Add an input-free hidden host mode and a dedicated background renderer using the existing SDK debug publishers; cover argument parsing and forced device-free provider selection in native tests.
- [x] 5.2 Add explicit background-session status/start/stop endpoints using the managed runner, core-only host preparation, conflict checks and cleanup; cover that no selected or user app is launched or modified.
- [x] 5.3 Replace selected-app header actions with dedicated session actions and exact Start/Stop tooltips; test lifecycle and conflict UI, document behavior and smoke-test real native metrics when the toolchain permits.

## 6. Consistent controls and quieter workspace

- [x] 6.1 Match close icon and hover dimensions to shared icon buttons; suppress pointer-only switch focus rings while preserving keyboard focus.
- [x] 6.2 Omit disabled-plugin topics and empty groups from Library, refresh metadata after plugin changes and preserve saved board entries.
- [x] 6.3 Remove the board's repeated Debug heading and running-status text, add a header lifecycle badge and keep lowercase lifecycle labels after restart/rebuild/update on Apps, Hands and Debug.
- [x] 6.4 Size the app profile dropdown to its longest option, center its text, balance title/widget spacing, keep the switch stable across selections and constrain oversized menus to the viewport.
- [x] 6.5 Add centered drag grips aligned to the close button's top inset and full highlighted destination slots instead of lines or outlines, keeping the grid steady until drop; cover keyboard movement, cancellation and persistence in multi-column and single-column layouts.
- [x] 6.6 Render a bounded animated scene with genuinely varying draw calls/triangles and reused GPU resources; test real WebGL counters without devices or project writes.
- [x] 6.7 Close owned hidden windows gracefully before the existing taskkill fallback; cover a hidden-window regression fixture and repeated native Start/Stop without forced exit or warnings.
- [x] 6.8 Give shared Start/Stop controls persistent idle background/borders and distinct hover styling without changing size, disabled state or keyboard focus; cover Apps, Hands and Debug.
- [x] 6.9 Stack Machine meters vertically as CPU, GPU, RAM and VRAM, match distinct theme-aware meter/history colors, preserve numeric severity warnings and fit normalized histories to the full graph height without changing absolute meter scales.
- [x] 6.10 Center unconstrained flat sparklines without changing explicit scales or gaps, and share Renderer row columns for equal graph widths.
- [x] 6.11 Give Frame matching labeled one-decimal fps/frame-time readouts and fixed FPS precision in averages/lows; bottom-align Frame/Machine histories with matching graph height and balanced padding, preserving threshold colors and real samples.
- [x] 6.12 Match Hands preset controls to shared UI conventions with the approved outlined-sliders icon using the standard trailing header inset, right-aligned selected checks and the exact No plugins installed. Mesh empty state, preserving all preset actions and persistence.
- [x] 6.13 Report missing Hands provider launch validation through a deduplicated non-blocking toast with an Open Hands action, preserving rejected launches and detailed dialogs for unexpected errors.
- [x] 6.14 Fit Apps, Plugins, Settings, Design, Hands and Debug sidebars to their content with viewport caps and scrolling; preserve sticky positioning, resizing and independent widths.
- [x] 6.15 Center the app Debug title, switch and dropdown with balanced spacing; expose compact dropdowns as reusable shared flags with gallery states, documentation and right-edge popup alignment, including the Design case picker.
- [x] 6.16 Keep Design maintenance badges beside the title, match circled icon rings with balanced inner glyphs and use solid shared add-action borders at rest and on hover/focus.
- [x] 6.17 Put app Settings immediately after Develop and separate subsequent component groups with the shared Settings divider, preserving stored surface keys and autosave behavior.
- [x] 6.18 Use regular field-label typography and consistent top spacing in Library, place Performance before Capture, and omit synthetic hand widgets without rewriting saved presets.
- [x] 6.19 Match shared add-action hover to ordinary sidebar item surfaces, neutral borders and foreground text while retaining keyboard focus.
- [x] 6.20 Keep unknown measurements as dimmed meters/graphs and dashes with no inline startup, unavailable or source-warning text; preserve reasons in Library and accessibility metadata without layout jumps.

## 7. Shared icon-triggered preset menus

- [x] 7.1 Extract reusable preset menu interaction and styling; use the approved outlined-sliders icon, right-edge checks, keyboard navigation, inline names and context actions.
- [x] 7.2 Adapt Hands without changing Default protection, import, revision checks, editor drains or reset safety.
- [x] 7.3 Replace Debug's Presets form/tab with the same header icon menu beside Library and Overlay; preserve selection, rename/add/duplicate/delete, default assignment, reset and conflict handling.
- [x] 7.4 Cover shared menu behavior and saved settings in browser tests, and update gallery/documentation/specs and acceptance outcomes.

## 8. Explicit per-app Debug settings

- [x] 8.1 Keep Debug preset and enable switch only in the permanent card header; remove duplicate app Settings controls without changing component edits or saved choices.
- [x] 8.2 Default fresh preferences to Off, retain explicit legacy choices and remembered profiles, and pass none or the selected preset to launch/package requests; section 14 scopes explicit live changes while packages remain independent.
- [x] 8.3 Cover Off defaults, absence of duplicate Settings controls, persistence and launch payloads with browser tests and matching docs/specs.

## 9. Unified shared range components

- [x] 9.1 Provide native range enhancement and automatic dynamic installation with shared track/thumb/hover/focus geometry, preserving bounds, keyboard, disabled and change behavior.
- [x] 9.2 Reuse plain, filled and hue variants throughout the UI, with consistent line height and a softer fill distinct from the thumb; show gallery variants and document the component.
- [x] 9.3 Cover programmatic updates, disabled/bounded ranges, shared geometry and hover/focus in browser/unit checks.

## 10. Capture preview controls

- [x] 10.1 Rename the Library tab to Widgets without changing saved selections or internal identifiers.
- [x] 10.2 Show a black camera preview tile with mode label and centered neutral No stream placeholder, retaining geometry and clearing stale pixels on disconnect.
- [x] 10.3 Provide separate camera and IR/RGB selectors using actual published stream identities; never substitute another device or mode for missing data.
- [x] 10.4 Cover multi-camera/mode selection, empty and disconnected states in targeted unit/browser checks and documentation.

## Deferred private-provider integration (outside this core delivery)

Stereo Panel capture telemetry remains unimplemented: its separately owned private provider declares no debug topics or publisher. That provider must add real measurements and its own source-availability tests in a separate managed change before core can display them. This pull request includes no private provider code, hardware activation or fabricated fallback telemetry.

## 12. Independent configurable widget instances

- [x] 12.1 Replace palette checkboxes with draggable, keyboard-addable items; allow repeated topics with independent stable instance IDs, order, deletion and configuration, preserving legacy presets.
- [x] 12.2 Configure Camera and IR/RGB in a Debug-only gear dropdown before close, persist each instance's choices, and render configured output without controls in app Debug cards and frozen overlays.
- [x] 12.3 Use Camera singular, aligned palette grips/labels, shared section-heading typography and Hands-matched spacing; use shared empty-note styling with Drag widgets here. and No widgets added. copy.
- [x] 12.4 Reconcile docs/specs and cover repeated drag/drop, saved distinct configurations, snapshot/packaging compatibility and preserved source filtering.

## 13. Snapped widget widths (one or two grid blocks)

- [x] 13.1 Add a Debug-only corner resize control that snaps between One block and Two blocks, with keyboard activation, pointer cancellation and no arbitrary pixel sizes.
- [x] 13.2 Persist width per instance without dropping camera settings, preserving legacy presets, repeated widgets, order, duplication and frozen snapshots; apply the same width in read-only app cards and overlays.
- [x] 13.3 Cover pointer/keyboard resizing, persistence, narrow/wide layouts and configuration compatibility with focused browser/unit tests and matching docs/specs.

## 14. Explicit live overlay preset selection

- [x] 14.1 Make an explicit app-header preset change update that same app's current running overlay without relaunching or retargeting another app; support Off and preserve packaged/offline snapshots.
- [x] 14.2 Keep instance configuration, binary widths and selected camera modes consistent between the app card and selected live overlay, with lifecycle/disposal safeguards and focused coverage.
- [x] 14.3 Update launch-snapshot requirements/docs to distinguish explicit live selection from unrelated preset edits and offline behavior.

## 15. Shared overlay defaults and live controls

- [x] 15.1 Use shared overlay defaults across presets, replace screen Fill placement with Center (preserving legacy preferences), and add linked percentage stepper/slider for precise opacity on Debug.
- [x] 15.2 Expose position, size and opacity controls for an enabled overlay during a run, scoped to that run without rewriting shared defaults or packaged snapshots.
- [x] 15.3 Move shortcut configuration from Settings to Debug Overlay with a reusable click-to-record button, readable keys, cancellation and inline validation instead of an editable text field/native validity popup; retain saved shortcuts and revision protection.
- [x] 15.4 Cover global defaults, live options, center placement, precision, shortcut capture and compatibility, and reconcile docs/specs.

## 16. Settings save-state and shared stepper consistency

- [x] 16.1 Show a right-aligned Not saved label for explicit-save configuration cards only while values differ from saved values; preserve unrelated group drafts and clear the label on reversion or successful save.
- [x] 16.2 Replace filled stepper triangles with open dropdown-matched chevrons and neutral foreground hover colors; render shortcuts as Ctrl+D rather than Ctrl+KeyD without changing stored key codes.
- [x] 16.3 Reconcile UI docs/specs and cover unsaved state, stepper visual consistency and readable shortcut display.

## 17. Ordered presets and consistent inline names

- [x] 17.1 Remove default suffixes and default context actions; drag presets to reorder in the shared Hands/Debug menu, with first position defining the default and safe revisioned persistence.
- [x] 17.2 Share the same inline name editor between presets and Apps, retaining the label font size at regular weight with matching Apply/Cancel controls and stable layout.
- [x] 17.3 Cover ordering, first-item fallback, migration, selection preservation, cancellation and rename typography; update relevant documentation/specs.

## 18. Reliable runtime overlay controls

- [x] 18.1 Isolate overlay widgets from app styles and replace native popup selects with DOM-rendered, keyboard-accessible dropdowns compatible with the offscreen host.
- [x] 18.2 Expose preset selection in the overlay toolbar through the current managed run's authenticated read bridge, without changing defaults, packages or other runs.
- [x] 18.3 Cover hostile app canvas styles, dropdown pointer/keyboard behavior, chart containment, presets, stereo rebuilding and disposal.

## 19. Shared runtime presentation and two-axis placement

- [x] 19.1 Reuse portable design-system slider, stepper and dropdown primitives for the overlay; make pointer drags continuous and scale the toolbar with the widgets.
- [x] 19.2 Separate vertical Top/Center/Bottom from horizontal Left/Center/Right with a divider and independent selection, preserving legacy positions and saved configurations.
- [x] 19.3 Cover slider drag, precise steppers, scaled controls, grouped placement, offline packaging and persistence.

## 20. Availability and preview lifetime

- [x] 20.1 Enabling Debug makes its overlay available but does not display it; shortcut toggles visibility, including availability changes during a managed run.
- [x] 20.2 Stop only the background graph-preview session when leaving or hiding Debug, including pending preparation; never stop ordinary apps.
- [x] 20.3 Cover immediate cancellation, shortcut availability, normal-run protection and section-navigation cleanup.

## 21. Shared delayed page loading

- [x] 21.1 Share the existing Loading presentation across Apps, Plugins, Settings, Hands, Debug, Cameras and Design; suppress it for loads below 400 ms and keep it until critical content and page resources are ready.
- [x] 21.2 Preserve layout measurements and independent background scans, handle overlapping view loads and cleanup, and cover fast/slow/resource-delayed/error paths.

- [x] 21.3 Keep only title and menu visible during pending loads across every core page, restoring other header labels and controls after readiness.

## 22. Sidebar sizing, adaptive tabs and spacing

- [x] 22.1 Share Hands and Debug default sizing independently of stacked layout measurements, clamp sidebar resizing to the compact sidebar width and retain independent saved widths.
- [x] 22.2 Prefer labelled Hands tabs, then gear/3D-axes/eye/hand/console icons, then overflow only if the icons cannot fit; retain accessible names and selection.
- [x] 22.3 Match the Apps sidebar bottom inset to other cards without extra add-action margin.

## 23. Overlay dropdown interaction and stable sizing

- [x] 23.1 Apply real mouse option clicks without closing on internal focus moves; retain keyboard and emulated input behavior.
- [x] 23.2 Size triggers for the longest choices, including combined Position labels and initially discovered presets, without selection-driven toolbar jumps.

## 24. Header control sizing

- [x] 24.1 Share the FPS badge height with square Play/Stop buttons across both states and core tools, preserving labels and focus behavior.

## 25. Shared tab indicators and icon insets

- [x] 25.1 Use a thin 1px underline and one shared indicator across search, standard, activity, compact, icon and legacy tabs; preserve selection animation, re-entry and reduced motion.
- [x] 25.2 Share icon-tab/action geometry and match leading icon inset to the trailing action icon, including overflow; demonstrate and cover component-level variants.

- [x] 25.3 Keep thin icon-tab underlines visible rather than clipped and use bright foreground for active tabs and sidebar choice-list text.

## 26. Shared tab-block height motion

- [x] 26.1 Animate tabbed card/sidebar growth and shrinkage from shared tab handling, reusing Apps height motion without duplicate animation or retained empty heights.
- [x] 26.2 Retarget rapid switches, honor reduced motion and clean up animation state; cover pointer/keyboard changes and actual Hands/Debug blocks.
- [x] 26.3 Suppress transient native/overlay scrollbars during height transitions and restore final scrolling.

## 27. Immediate preset menu feedback

- [x] 27.1 Prime shared preset reads and open cached or cold-loading menus synchronously without disabling read triggers; preserve mutation revisions and dismissal across late responses.
- [x] 27.2 Deduplicate retryable Hands legacy imports and cover slow reads, cached choices, closing and selection races.

## 28. Repeated page navigation readiness

- [x] 28.1 Close Apps event streams on page exit and reconnect cached pages on return, preventing connection-pool starvation of later page resources.
- [x] 28.2 Release readiness waits for detached/replaced images and retain current resource/fast-loading coverage.
