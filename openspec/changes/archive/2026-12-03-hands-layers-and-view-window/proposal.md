# Proposal

## Why

Testing Hands on the development panel showed rough edges: the corrective skeleton failed to load, MANO refused to run from a snapshot inside the checkout, the two layer kinds had separate pickers, the provider skeleton faded out under correction, and fullscreen on a second display needed a click every time. Small panel feedback issues (progress text, toast stacking, spinning icons, faint checkboxes) made the rest harder to read.

## What Changes

- Hands' Mesh tab becomes **Layers** (layered icon) with one Add layer picker: a Filters group (Corrective skeleton, the renamed Experimental refiner), a separator, then a Hand mesh group (MANO, SOMA). With no layer added it says "No layers yet." and leaves no empty space.
- With a corrective layer on, Display lists the provider's skeleton and Corrective skeleton as two rows. The provider skeleton keeps the preset look instead of fading; the corrected skeleton keeps every preset setting and only takes its own colour (default yellow), chosen in its card and remembered per browser.
- The 3D view starts with Grid and Axes off, says "View disabled." when no layer is shown, fits the window when the browser resizes, and can open on another display: a right-click menu picks the display and can show only the 3D view in its own window there. A menu item adds or removes this site in Chrome's automatic-fullscreen policy, refreshing policy at once, with a toast button that opens Chrome's policy page.
- Panel feedback: progress shows after a dialog title as (42%) or (2/5); toasts stay above scrollbars and the status bar; icons separate busy, spinning and disabled states so preset refresh no longer spins; unchecked checkboxes have a clearer outline.
- Development: the isolated panel keeps its snapshot outside the Git checkout by default so plugins that refuse in-repository runtimes (MANO) run, and the SDK serves every module the corrective skeleton loads lazily.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: Layers tab and shared picker, empty state, Display rows and colours, viewport defaults, view on another display.
- `hand-postprocessing`: the core correction module is named Corrective skeleton.
- `control-panel`: development snapshot location; progress, toast and icon-state conventions.

## Impact

Control panel UI (`packages/control-panel/ui`), the panel server's SDK closure and Chrome policy endpoints, the development launcher, and the correction module's label in the runtime. No saved preset format changes; the corrective colour is a browser preference.
