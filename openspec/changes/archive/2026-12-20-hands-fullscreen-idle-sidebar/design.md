## Context

The Hands workspace (view, splitter and side panel) is the fullscreen element. An idle timer in the page shell sets `data-idle` on the view after 2.5 seconds without input; CSS fades the toolbar, run control and Display card over 0.3 seconds. The side panel is a later sibling of the view, so it was outside both the input listeners and the fade rules.

## Decisions

- The idle timer listens on the whole workspace, so input over the side panel or a menu attached to the fullscreen element wakes it.
- The side panel fades through a sibling rule on the view's `data-idle`, with the same 0.3 second opacity transition. It takes no pointer input while faded, so clicks reach the view.
- The timer waits while the pointer rests on a control or the panel, while a text-entry field in the workspace has focus, or while a menu, list or picker is open. A checkbox, switch or slider that keeps focus after a click does not hold the panel.
- Fading changes only opacity; the panel's open state and the sidebar button are unchanged.

## Risks

A text field that keeps focus after editing holds the panel until focus leaves it, for example on a click in the view.
