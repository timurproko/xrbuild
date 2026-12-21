## Why

The Update failure dialog sizes Close and Retry to their labels, even though Updating already has a useful minimum for Cancel. Runtime and Application settings share their folding behavior, but only Runtime reveals its tabs as it collapses.

## What Changes

- Make the existing Cancel minimum the default for standard text-labeled panel actions, including Close and Retry.
- Keep icon-only, compact and specialized controls at their existing sizes, and keep longer action labels readable.
- Describe the shared rule and its exceptions in the panel design system.
- Share Runtime’s existing tab reveal with Application without duplicating the animation or changing either card’s stored settings.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Establish a shared minimum width for standard action buttons and use one tab reveal for both settings cards.

## Impact

- Panel design-system styles, action-row layout, shared React folding behavior, and design documentation.
- Chrome validation in an isolated panel and the Design gallery.
- No change to action behavior, labels, or packaged application UI.
