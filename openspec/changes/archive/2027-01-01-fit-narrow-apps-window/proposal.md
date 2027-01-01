# Proposal

## Why

In a window narrower than the Apps page's list beside an app's cards (758 px under 1200 px), the page kept its full width
and scrolled sideways. In a 420 px window the header's run control, centred on that wider page, sat past the window's
edge, so the run status read "Recor" instead of the red recording counter. In a 390 px window the right column of
Desktop Render's field grid, with its dropdown arrows, sat under the scrollbar. The field grid itself fits its card; the
page's width made it run past the window.

## What Changes

- Apps stacks its list above the app's cards wherever the window is too narrow for both side by side, instead of
  scrolling sideways, as Debug Tests already did at 620 px and below. A stackable workspace now stacks from that width,
  so Debug Tests also stops scrolling sideways between 621 and 757 px.
- The Apps header takes the design system's wrapping header, as Hands and Debug do: in a narrow window it is as wide as
  the window and what no longer fits on its line wraps onto the next.
- In a window 620 px wide or narrower, every wrapping header's run control follows the brand instead of sitting centred,
  so it covers neither the brand nor the controls beside it, and its whole status stays inside the window.
- Cards in a stacked workspace line up: a card nested deeper in the content, such as the Apps tabbed card, narrows its
  inline padding like the others.

## Capabilities

### Modified Capabilities

- `control-panel`: the run control follows the brand in a narrow header; Apps stacks in a narrow window.

## Impact

The design system's stylesheet and its notes, the Apps, Settings and Plugins page markup, the Design section's run
control sample, and a new browser test.
