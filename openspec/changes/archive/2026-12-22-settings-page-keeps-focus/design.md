## Context

`renderGlobalSettings` draws the Settings page's content by replacing `#settings-content` with new markup. It runs when the page opens and again whenever the plugin inventory is read: after plugin discovery settles, after a `plugins-changed` or `projects-changed` event, after a plugin's choice options load, and after a publisher job ends. Replacing the markup removes the focused control, so the browser moves focus to the page body.

The app's Settings and App cards already read the focused control before their redraw and focus it again afterwards, using `fieldFocusSelector` to find the same control in the new markup.

## Goals / Non-Goals

**Goals:** After any Settings page redraw, the control that had keyboard focus in the page's content has it again, with a text field's caret or selection.

**Non-goals:** Keep focus on a Settings sidebar row through a redraw, change what the page draws, or change the Plugins page.

## Decisions

- Share the focus read and focus return between the app's cards and the Settings page as two helpers, `focusIn(root)` and `giveFocusBack(root, focused)`, so both keep the same rules for carets, number fields and controls without an id or name.
- Look for the control again inside the same `[data-settings-module]` section. In the All view several plugins' cards share one page, and their fields can share names; a selector scoped to the module cannot move focus to another plugin's field.
- Give focus back synchronously at the end of the redraw, so no later task observes focus on the body.

## Risks / Trade-offs

- A control added afterwards by a field enhancement, such as a number stepper button, is not there yet when focus is given back, so it does not get focus again. The Theme button and form fields are part of the drawn markup.

## Validation

A browser test chooses a Theme, then has the panel send `plugins-changed`, which makes the Settings page read the inventory and draw again. It waits until the Theme button it held has been replaced and checks that keyboard focus is on the new Theme button. Without the change the test fails with focus on the page body. The existing Theme test, which failed in hosted Chrome when discovery settled between a Theme choice and its focus check, passes in hosted CI and in ten local rounds.
