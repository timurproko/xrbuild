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
- [x] 3.3 Share Hands' right-panel resizing behavior with Debug, fill the available desktop height, preserve independent saved widths, support pointer, keyboard and reset, and cover height, resizing, reload and narrow layout in browser tests.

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
- [x] 6.5 Add centered drag grips, exact insertion-edge lines instead of outlines, keyboard movement and cancellation cleanup; cover persistence in multi-column and single-column browser layouts.
- [x] 6.6 Render a bounded animated scene with genuinely varying draw calls/triangles and reused GPU resources; test real WebGL counters without devices or project writes.
- [x] 6.7 Close owned hidden windows gracefully before the existing taskkill fallback; cover a hidden-window regression fixture and repeated native Start/Stop without forced exit or warnings.
