# Design

## The grid was never too wide

In a 390 px window Desktop Render's two-column grid measured 402 px inside a 440 px card: it fits its card. The card was
440 px because the Apps workspace keeps the compact sidebar (270 px) beside a content column of at least 440 px, so the
page stays 758 px wide and scrolls sideways under 758 px. Changing the grid would not stop that scroll, so the grid stays
as it is and the workspace stacks instead.

## Stack from the width at which the page stops fitting

The design system already had `ds-workspace-grid--stackable`, used by Debug Tests at 620 px and below. Apps takes the
same class, and the class now stacks below 758 px, the workspace's minimum width under 1200 px (the compact sidebar,
the detail minimum, one gap and both sides' inline space). A media query cannot read those tokens, so the width is
written by hand beside a note naming them. Above 1200 px the gap and inline space grow, but so does the window, so the
minimum is never reached there. Between 621 and 757 px the header keeps its centred run control and its ordinary
inline space; the tighter 8 px header spacing stays at 620 px and below.

Settings and Plugins share the Apps page's markup but draw other views, which are not stackable workspaces; they still
scroll sideways below 758 px, and their header keeps the page's minimum width there so it spans the scrolled page.

## Run control in a narrow header

The run control is centred by absolute positioning. In a 420 px window that covers the brand on Hands and Debug, and on
a page that scrolls sideways it sits past the window's edge. At 620 px and below, a wrapping header's run control joins
the flow directly after the brand (both take `order: -1`, so the brand still comes first whatever the page's markup
order), and what no longer fits wraps onto the next line. The status keeps its reserved width for every caption, so the
counter, Recording and Saving take the same place.

## Card padding

The stacked workspace gave 12 px padding only to cards that are direct children of a card stack. The Apps tabbed card
sits one level deeper and kept 18 px, out of line with the cards around it. A card nested deeper in the content now
narrows only its inline padding to 12 px; its block padding stays the page's, since the tabbed card's tabs are placed
against its own top padding.
