## Context

The shared panel and Hands view draw common controls but use different page widths. Fullscreen Hands floats a panel over its view, and the Runtime card swaps its stacked heading for a tab row when folded.

## Decisions

- Measure the fullscreen collision against the Display card's fixed corner, not its shifted position, so resizing cannot make the card oscillate. A short or hidden panel leaves the card in the corner.
- Read intermediate layer samples only for the Hands preview. The final skeleton remains the input to apps, gestures, recordings and meshes. Saved Joint axes visibility survives the move; axes visualize Constraints only when it is the last enabled layer.
- Apply layout rules through the shared controls. Keep the drawer aligned with the workspace while the status bar uses the page inset. Keep Runtime's label fixed and skip the reveal when reduced motion is enabled.
- Treat a default publisher as presentation until an explicit selection or Publish. Preserve a genuinely unavailable display value after settings and inventory have arrived.
- Remove timeline-specific drawer wiring, not the diagnostic run option, state or download route. Refresh the exact-byte stylesheet pins without changing admission checks.
