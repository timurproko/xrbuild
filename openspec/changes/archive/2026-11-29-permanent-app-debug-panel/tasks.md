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

- [ ] 3.1 Remove idle no-app-running notes from library checkboxes without dropping actionable diagnostics, frame the widget board like the app's Debug card, and cover quiet library and framing in browser tests.
- [ ] 3.2 Add a centered header Play/Stop control for the app selected on Apps, preserve launch choices and managed job lifecycle, and cover disabled, starting, running, stopping and failed actions in focused tests.
- [ ] 3.3 Share Hands' right-panel resizing behavior with Debug, preserve independent saved widths, support pointer, keyboard and reset, and cover resizing, reload and narrow layout in browser tests.
