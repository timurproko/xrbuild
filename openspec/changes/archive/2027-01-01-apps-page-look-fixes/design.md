## Context

With the console drawer closed the document scrolls, and the overlay scrollbar of the page started below the sticky
header plus the workspace's top padding and ended the bottom padding above the status bar. With the drawer open,
`console-layout.css` makes the workspace (`body > .ds-workspace-layout`, or Hands' under `#hands-app`) the scroller, and
its bar was measured as an ordinary scroll region: the workspace's box, clipped by the header and the drawer.

The App card draws its sections from `model.app`: `own` (the app's settings, the first titled App) and `libraries` (each
library the app consumes, titled by the library's label or app name). A library app that consumes itself, as UI Kit does,
got its own library as a library section.

When the drawer leaves too little height for the Apps list to stay pinned, `sidebar-footer-fit.ts` marks it
`data-project-footer-inline` and the list drops its own scrolling. Its section headings (`position: sticky; top: 0` in the
design system) then stuck to the workspace's top edge, below the header, with cards scrolling under them.

The header's render rate is a shared `Stat` whose `data-tooltip` the tooltip enhancer shows and links as the widget's
description while it is open; the widget's text, its value and fps, is what a screen reader reads as its content.

## Decisions

- One rule for the main scroll area: the page's bar and the workspace's bar while the drawer is open both start the
  `--ds-workspace-block-start` token below the header and end `--ds-workspace-block-end` above the bottom chrome. The
  workspace is recognised by the same selector `console-layout.css` uses.
- A library is the app's own when its catalog key (the library id) is the selected project's key. The model marks it
  `own`; the card titles it App. Its section keeps the library's section key, so a remembered open tab still opens it.
- When the app also has its own settings, the library's settings follow the app's own inside the first section (App),
  and no second App tab is drawn. A remembered tab of the library's old section falls back to the first tab, which is App.
- Not built: when both the app's own settings and its own library have small tabs, the App tab would need one strip or
  two; no app has this, so it is left undecided.
- A colour parameter belongs to a dropdown when it is declared right after that single choice and its `when` names only
  that choice. The model moves it onto the dropdown (`color`), and the card passes a `ColorSwatch` as the field's `after`,
  as Pointer does, with the spoken name `Choose <label>`. A colour error shows as the field's error and lights a small
  tab's dot like any other.
- `.field-with-status` holding a swatch uses `minmax(0, 1fr) max-content`, so the dropdown shrinks by the swatch and its
  gap (16px, the same as Pointer's) and the swatch never leaves the field at narrow widths.
- While the Apps list is inline, its section headings are `position: static`, so they scroll with their cards. The design
  system's sticky rule stays for every list that scrolls itself, the pinned Apps list included.
- The render rate's tooltip is Rendering. Hands keeps the frame time or No frames yet on the second line, as the
  hand-tracking rate keeps its state on its own second line. No aria-label is added: the value and fps stay its text, and
  the tooltip stays its description.

- The capture button and its menu read each kind's icon from one table (`CAPTURE_ICONS` in `recordings.tsx`), so a further
  kind gives its icon in one line there. The menu's rows lay out icon then name with the dropdown icon's 10px gap; the
  icon is drawn in `currentColor`, so it takes the row's accent or disabled look.
- The Archived badge in the search results is the `Badge` default, neutral. The card's tags each carry their tone in the
  model (`archived` neutral, `icon changed` warn) instead of the card drawing every tag amber. The neutral badge's fill
  is the row's own grey, so on an Apps list row a neutral label takes `--ds-surface-raised`, as the Output list's rows
  already do; on the raised card it keeps the neutral fill, the Archive tab count's look. The Publishing and Queued
  chips on the same row are neutral too and gain the same pill.
- The viewer header keeps its own layout, which already takes the main header's measured height, inset and brand line,
  and takes the main header's background token. It does not take `.ds-app-bar`, whose sticky place, minimum width, flex
  row and fade are the page's. The main header's line is covered by the fade that starts on it, so it shows the page
  there; the viewer leaves that row transparent over its own page-coloured background, which gives the same look.
- The name and platform sit in one `.ds-brand` element, the name bold and the platform the page menu's grey medium word
  after a space and its inline padding, with the browser's normal letter spacing as the page menu's button has, so the
  pair sets like XR Build Apps. It is one inline row, so a platform that does not fit wraps out of view as before.
- The header's buttons keep their size and place and draw their icons at `--ds-header-control-icon-size` in
  `--ds-text-secondary`, the grey of the main header's idle icons. The run buttons' accent is not taken: it marks Start.

## Risks

- A library whose colour is declared away from its dropdown, or depends on more than one sibling, keeps its labelled
  field. That is the existing look and stays correct.
- The Apps list heading rule applies only while the list is inline, so every list that scrolls itself keeps sticky
  headings.
