# Proposal

## Why

The app's Debug card can disappear when debugging is off, and its profile selector is separated from the card in Develop controls. Keep the card available and put profile selection in its header so it is discoverable on every app workflow tab.

## What Changes

- Keep the selected app's Debug card visible while stopped, running, or set to None when Debug is available. Hide the entire block when unavailable or unsupported, instead of showing an unavailable explanation.
- Move the existing per-app preset dropdown into the right side of the Debug header without a tooltip, visible Profile label or Open Debug link.
- Remove repeated group subtitles and no-app-running notes from widgets while preserving library grouping and actionable diagnostics.
- Share the Debug page's responsive widget grid and preset ordering with the app's Debug card, adapting columns to available width.
- Preserve saved choices, first-preset/deleted-preset fallback and launch/package selection; explicit header or toolbar choices may change only the same managed running overlay, while packages and unrelated runs stay independent.
- Combine Debug's Presets, Library and Overlay into one right sidebar with shared tabs. Show lowercase lifecycle status only in the header after maintenance indicators, without repeated board titles or running text.
- Load the self-contained Debug module from checked source without requiring installed application-component rebuilds, while retaining installed-runtime checks for other modules.

- Give Debug a framed widget area, a quiet repeatable-widget palette, a centered dedicated background-session Play/Stop control and a resizable right sidebar matching Hands.
- Match app/editor preset lists and add an app Debug enable switch that disables profile selection and shows only Debug is off. while retaining the previous profile.
- Use shared close-icon sizing, pointer-versus-keyboard switch focus, stable longest-option profile sizing and balanced header spacing. Hide disabled-plugin Library entries without altering saved cards, and show centered drag grips with filled destination-slot previews and persistent idle Run-button chrome.
- Stack Machine meters vertically as CPU, GPU, RAM and VRAM with matching distinct bar/trace colors and full-height observed-range histories; use stable one-decimal Frame readouts, bottom-aligned graphs, centered flat sparklines and equal Renderer graph widths.
- Match Hands preset controls to standard dropdowns with right-aligned checks, the shared gear icon and concise Mesh empty-state copy; align widget grips with their close buttons.
- Fit all workspace sidebars to content, center the app Debug header, reuse a documented compact dropdown in Apps and Design, align popup edges, keep Design maintenance beside the title, balance circled icons and use solid add-action borders. Missing-provider validation uses a toast without allowing launch.
- Render a small varied diagnostic scene with real counters and reused GPU resources; close hidden hosts gracefully instead of reaching the force-stop timeout.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Persistent app-page Debug card, aligned widget charts, slot-based editing and header profile selection.
- `hands-module`: Consistent preset gear/check placement, concise Mesh empty state and content-fit side panels.
- `control-panel`: Content-fit sidebars, reusable compact dropdowns, aligned header actions and provider-validation toasts.

## Impact

Control-panel markup, browser rendering, shared controls, managed host shutdown, focused tests and Debug documentation. Native host argument/provider selection adds an explicitly hidden input-free mode. No new dependency or preset storage migration.
