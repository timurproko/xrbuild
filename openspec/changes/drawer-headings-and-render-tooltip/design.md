## Context

When the drawer leaves too little height for the Apps list to stay pinned, `sidebar-footer-fit.ts` marks it
`data-project-footer-inline` and the list drops its own scrolling. Its section headings (`position: sticky; top: 0` in the
design system) then stuck to the workspace's top edge, below the header, with cards scrolling under them.

The header's render rate is a shared `Stat` whose `data-tooltip` the tooltip enhancer shows and links as the widget's
description while it is open; the widget's text, its value and fps, is what a screen reader reads as its content.

## Decisions

- While the Apps list is inline, its section headings are `position: static`, so they scroll with their cards. The design
  system's sticky rule stays for every list that scrolls itself, the pinned Apps list included.
- The render rate's tooltip is Rendering. Hands keeps the frame time or No frames yet on the second line, as the
  hand-tracking rate keeps its state on its own second line. No aria-label is added: the value and fps stay its text, and
  the tooltip stays its description.

## Risks

- None beyond the look: the heading rule applies only while the list is inline, and the tooltip is plain text.
