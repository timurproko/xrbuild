# Design

## Context

See proposal.md for motivation. The app uses static Debug card markup, a dynamically generated dropdown inside Develop controls, browser-local per-app preferences, and the embedded Debug module's card client. None currently hides the whole card. Render updates also arrive with live status events.

## Goals / Non-Goals

**Goals:** Keep one stable header selector and a persistent card for supported apps when Debug is available, with explicit off states and no accidental cross-app subscription. Hide the entire Debug block while unavailable.

**Non-Goals:** No native or overlay changes, no new profile format, no change to disabled-plugin discovery or unsupported headset debug capabilities.

## Decisions

- Move the existing selector into a right-aligned header slot instead of introducing another setting. Preserve the preference key and existing resolution helper.
- Update selector markup only when its app/options/value change. Frequent status renders must not close an open dropdown or accumulate change listeners. Use opt-in shared compact/longest-option sizing, reserve arrow space and center the label without selection-dependent width changes. Balance the app header-to-widget spacing with bottom padding. Hide switch focus rings only for pointer input; preserve keyboard focus.
- Keep the outer card for supported apps with available Debug, even with None. Hide the entire Debug block while loading, unavailable or unsupported; keep independent run warnings and errors visible without the Debug heading. Keep only the accessible dropdown in the header, without a tooltip, Open Debug link or visible Profile label. Deleted-profile fallback remains explicit in the selected option caption. The app menu still opens the Debug page.
- Use the selected app for both the header and cards; connect only if its id matches the managed running app. Dispose cards and disconnect when None/unavailable.
- Remove source-group subtitles and repeated idle run-state notes from the shared widget renderer, not topic declarations or source-reason helpers, so library grouping and diagnostics remain intact.
- Give both page containers the shared card library's responsive grid class. Use the same 300px minimum widget width, clamped to available space, gap token and preset order. Stretch cards to each row's height while keeping contents top-aligned. Remove the Machine footer without removing its metrics. Keep overlay positioning independent and the Debug page's editing controls intact.
- Combine Presets, Library and Overlay into one sticky right-hand card with shared design-system tabs and indicator, three-way keyboard navigation and independently scrolling content. Match Hands' 1000px narrow-screen stacking threshold. Hide idle page status rather than reserving an empty row.
- Resolve the dependency-free Debug component through an explicit checked-source resolver mode, independent of installed service receipts. Keep the default resolver mode and all installed-runtime safety checks unchanged; source mode still checks selected owners, declared aliases and containment. Browser assets are read from current sources on each request. Executable Node changes may require a panel restart, not a build.
- Frame the board with shared card styling but no repeated Debug heading or running-status line. Use lowercase lifecycle badges in the header after restart, rebuild and update slots. Hide disabled-plugin Library topics and empty groups, preserve saved board entries and refresh metadata on plugin events or focus; keep other actionable reasons. Add a centered shared Run button with exact Start/Stop tooltips that controls only a dedicated background diagnostic session, never the Apps selection. Use a managed runner with a reserved diagnostic identity, a hidden input-free native mode and a small animated three.js scene using existing SDK frame/renderer publishers. Cycle real rendered meshes while reusing bounded GPU resources rather than simulating counters. Graceful shutdown posts WM_CLOSE to the tracked PID's windows, including hidden presenters, before the existing timeout/force fallback. The host supplies real machine/session/system topics. Refuse conflicts, preserve ordinary apps and user state, and keep any native-only preparation separate from unrelated service setup.
- Extract Hands' right-panel splitter into a neutral shared helper, preserving Hands' existing key/property and using an independent Debug key/property. Keep pointer, keyboard, bounds, reset and narrow-screen behavior consistent. Fit the sidebar to its active content, with a viewport-height cap and internal scrolling. Render board remove controls with standard shared icon dimensions, targets and hover styling, inset near the corner without tooltips. Add centered six-dot drag grips, full filled destination-slot previews and keyboard reordering. Align the grip's top inset and height with the corner close button. Hide target contents without changing geometry during a drag; only dropping commits its slot position. Keep shared Run controls filled and bordered when idle, with distinct hover/focus and unchanged dimensions.
- Fit all workspace sidebars and Hands/Debug panels to content without changing their resize keys. Use shared compact dropdown flags, stable option sizing and end-aligned popups in Apps and Design; center the app Debug header with even whitespace. Keep Design maintenance before its right-hand picker, use balanced circled glyphs and solid add-action borders. Missing-provider validation uses a deduplicated toast; launches remain rejected and unexpected errors keep their detailed dialog.
- Stack Machine meters vertically as CPU, GPU, RAM and VRAM with distinct theme-aware identity colors shared by fills and history traces; retain numeric warning tones. Give Frame matching labeled fps/frame-time columns with one-decimal values, bottom-align its data-fitted graph with Machine's graph and preserve balanced padding. Center only unconstrained flat sparklines and share Renderer row columns so graph widths match.
- Fit Machine's normalized percentage history to its recorded range so traces occupy the full graph height; retain absolute meter scales and unchanged samples. Hands uses the shared outlined-sliders icon for Presets, puts selection checks on the right and shortens the empty Mesh note to No plugins installed., without changing actions or persistence.
- Replace the app's Default/None dropdown entries with the same ordered named presets as the editor, with the first preset serving as the implicit default and no default suffix. Use a design-system switch to store the compatible None choice while off, with an independent remembered-profile key so re-enabling restores the selection. Keep actual default-following preferences implicit, retain deleted-choice fallback, use shared dropdown styling on both pages and show only Debug is off. while disabled.
- Retain existing launch and package resolution. Explicit header or toolbar choices change only the same authenticated managed run's overlay, preserving visibility and run-local presentation overrides; offline packages and unrelated snapshots stay independent.

## Risks / Trade-offs

- [Live status replaces focused controls] → Render the dropdown only when its markup changes and bind its listener outside the Develop card lifecycle.
- [Another app's data leaks into the selected app card] → Gate the channel connection by matching project ids and cover selection switching in browser tests.
- [Permanent card implies debug is active with None] → Explicit off copy and no topic connection or mounted cards.

## Migration Plan

No storage migration. Existing per-app values continue to work. Reverting the UI changes restores the old placement without changing saved data.
