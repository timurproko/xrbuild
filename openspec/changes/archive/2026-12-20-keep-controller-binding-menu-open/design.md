## Context

The first binding write creates or updates the app's Custom schema, then saves that schema's id as the app's choice. The saved project catalogue can replace the settings form after the person has opened a binding menu for a different controller input. The existing dropdown implementation can reattach to another form field with the same identity and settings scope, but controller binding fields have neither an id nor a name.

## Goals / Non-Goals

- Keep the menu anchored to the same hand and input as the controller form redraws, with usable options and keyboard focus.
- Keep both binding edits and the selected Custom schema after reload.
- Do not change preset management, serialization, controller applicability or how an ordinary scroll dismisses a menu.

## Decisions

Give each assignable controller dropdown's backing field a stable identity derived from the app and slot. Use the existing form scope to reject a different app or platform; use an id rather than a form field name so the value does not enter manifest form submissions. Draw the new fields without resetting the floating list; let its existing position update find the replacement. If the form replacement scrolls the page before that update, keep the menu only if its replacement anchor is already present. Restore focused options without scrolling the surrounding page.

Extend the real Chrome journey to hold only the schema-choice response, open the second binding menu, release the response and observe the saved-catalogue redraw before making the second choice. Check the real write response and reload. The regression must fail against the old panel code.

## Risks / Trade-offs

The dropdown must never attach to a matching slot in another app or remain usable after the existing lock disables it. The field identity and existing scope and disabled checks keep that boundary without delaying the redraw or maintaining separate menu state.
