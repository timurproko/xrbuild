# Design

## Context

The page keeps its state in `ui/pages/app.js` and draws the Settings and App cards with React. Every redraw from the page's state publishes a new epoch, and the form is keyed by it, so all of its controls are made again; uncontrolled inputs take their value from `defaultValue` that way. A field the person is typing into is protected: its first input marks the form dirty, and a redraw that is not forced waits until the edit ends. A field that has focus but no typed key yet had no protection, and the startup plugin read's redraw lands in exactly that window.

## Goals / Non-Goals

Keep the focused control, and a text field's caret or selection, through any redraw of the cards for the same app and platform. No change to when the cards redraw, to the dirty-form deferral, or to the workflow card above them.

## Decisions

- Before the redraw, `renderDetail` reads the focused control inside `#component-settings` as the selector `fieldFocusSelector` already builds for rebuilt forms, plus the form's app-and-platform scope and the field's selection. After React has drawn the new card (synchronously), it focuses the same control and restores the selection.
- Focus moves back only when the scope matches, so another app or platform with the same field names never receives it.
- A number field reports no caret. Restoring focus alone would put the caret after its value, so a typed key would append to it; the value is selected instead, as keyboard focus selects it.
- Deferring every redraw while a field has focus was rejected: the cards would stay stale for as long as a field kept focus, including a Run lock or an outside change. Skipping the remount was rejected too: uncontrolled inputs would keep old values, and the page wires its slider listeners per redraw.

## Risks / Trade-offs

A person who clicked to place the caret inside a number field and is caught by a redraw gets the whole value selected instead. A forced redraw now also keeps focus, for example on the next field after Tab commits a text field; before, focus dropped to the page.
