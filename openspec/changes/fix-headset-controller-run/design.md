## Context

The model loader resolves assets relative to the page. Headset Run has no staged model directory, and the controller dot is oriented along the controller ray rather than the eye.

## Decisions

Stage the verified vendored package once per controller-enabled headset run in a temporary directory after the run is reserved. The built preview route and the dev Vite middleware serve that directory at the page base. Pass its location to the prewarmed worker only on activation. Stop and failed or cancelled starts remove the run-owned directory. A missing asset returns a failure rather than Vite's HTML fallback.

Orient the cursor at render time for the eye currently being drawn, with depth testing and writing disabled. Clear overlay depth as the desktop cursor does and retain the existing radius and colours.

## Risks

Cancellation can overlap staging; staging checks the run identity before publishing the directory and removes it if cancelled. Quest validation follows the separately approved post-merge check.
