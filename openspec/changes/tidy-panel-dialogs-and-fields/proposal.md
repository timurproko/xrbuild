# Proposal

## Why

The dialog shown while a Debug test runs could be dragged, but nothing showed it, and its header, question and answers
ran together on one background. The page behind it stayed bright and usable, and the Cases list's drawn scrollbar was
painted across it. Elsewhere, the Apps search lacked the line every other search shows and its placeholder was cut off,
a dropdown alone on its row filled only half of it, the headset's state showed twice in Debug Tests, and the Pointer
preview's hand was drawn larger than the controller.

## What Changes

- The running test dialog gets the Debug widgets' six-dot drag handle on a darker header band that moves it, with the
  question and the answers set apart below.
- While a test runs the page below the header is dimmed and takes no clicks; the header's Stop, capture and status stay
  usable. The dialog sits above the page's drawn scrollbars.
- Debug Tests shows the headset's state once, in Prerequisites, where it refreshes the USB connection as the removed
  badge beside the Platform tabs did. The Runtime badge there goes.
- One search bar with the tab strip's line serves Cases, Apps and the Design section; Apps reads Search projects.
- A dropdown alone on the last row of a two-column field grid fills the row.
- The Pointer preview's hand is about a fifth smaller, so its palm matches the controller's head.

## Capabilities

### Modified Capabilities

- `debug-module`: the running test dialog, the dimmed page and where the headset's state shows.
- `control-panel`: the search line inside React-drawn areas and the width of a lone dropdown.
- `headset-pointer`: the size of the preview's hand.

## Impact

The design system's floating dialog hook, its stylesheet and scrollbar enhancer, a new shared `DragHandle` component
that the Debug widgets use too, the shared search bar, the Debug Tests workspace and run dialog, the headset status
badge, the Pointer preview, the Design library pages, and their browser tests.
