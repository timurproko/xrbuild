# Proposal

## Why

In Hands fullscreen the open side panel floats over the right edge of the view, and the Display card sits in the view's bottom-right corner. When the panel grows to the full height of the screen, for example on a tall tab or with expanded layer cards, it covers the Display card, so its checkboxes cannot be seen or used without hiding the panel.

## What Changes

- In fullscreen, when the open side panel reaches down to the Display card's corner, the card moves to the left of the panel, on the same bottom line and the same gap from the panel as the panel keeps from the screen edge.
- When the panel is shorter, hidden, or fullscreen ends, the card returns to its bottom-right corner.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hands-module`: placement of the Display card beside the side panel in fullscreen.

## Impact

The Hands page shell script and stylesheet comment, the Hands fullscreen browser test and the Hands documentation. No saved data, settings or markup change.
