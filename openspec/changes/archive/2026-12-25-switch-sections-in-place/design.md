## Context

Apps, Plugins and Settings are three regions of one document (`ui/pages/index.html`), and `showPage` already switches them in 20 to 120 ms. The product menu still linked them as separate addresses, so each click was a full page load.

## Decision

The product-menu click handler takes over a plain primary-button click on the Apps, Plugins or Settings link while one of those three is shown. It sets the address with `history.pushState` and calls `showPage`. A `popstate` listener reads the address with `requestedNavigation` and shows the section it names. Clicks with a modifier key or a non-primary button, and links to any other page, keep their default behavior.

## Risks

- The address is pushed before `showPage` runs, because the Settings page reads its `module` filter from the address while drawing.
- A section's own state (selected app or plugin) persists across switches, as it already did for in-place calls of `showPage`.
