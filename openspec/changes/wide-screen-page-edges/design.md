# Design

## Context

With the drawer closed the document scrolls, so the page scrollbar sits at the window edge whatever the content width. With the drawer open, the workspace element becomes the scroll container so the page and the drawer scroll independently. That element is also the width-capped, centred grid, so on a window wider than the cap the scroll container, and the overlay scrollbar drawn at its right edge, ended at the content's edge.

A sticky sidebar's offset counts from inside its scroll container's padding. With the drawer open the workspace already pads its top by the block-start gap, and the sidebar's sticky offset added that gap again, so the sidebar rested one gap below the content.

The status bar's page fade ended exactly on the top edge of the bar's one-pixel border. At a fractional display scale that edge falls inside a device pixel, so the device row it shares is only partly covered by the fade and partly by the border, and content under the bar shows through that row.

## Goals / Non-Goals

Keep the capped, centred content width and the side spacing on wide windows, put the scrollbar at the window edge with the drawer open, start the sidebar level with the content and remove the sliver along the status bar line. Changing the cap, the drawer, the Calibration page's own capped layout or the gallery and Hands layouts is not part of this change.

## Decisions

- With the drawer open the workspace grid drops its maximum width and pads its sides by the shared content inset, the same value the status bar and drawer already use for their gutters. Content width and position stay as they were; only the scroll container grows to the window's width.
- The sidebar resize handle is positioned from the grid's side padding, so its left edge moves from the narrow-window gutter to the same content inset.
- With the drawer open the sidebar's sticky offset is zero, because the scroller's own top padding already holds the gap; its height cap keeps subtracting that gap once.
- The fade above the status bar ends on the border's bottom edge instead of its top edge and paints its last pixel in the line colour. Fade and line then share no partly covered row, and the line looks the same.

## Risks / Trade-offs

- The resize handle's maximum sidebar width is 40% of the grid's width, which now includes the side padding on wide windows with the drawer open → the sidebar can be dragged wider there than before; the content column still keeps its minimum width.
- Other sticky elements inside the drawer-open workspace, such as Settings headings, keep their offsets → they are outside this change.

## Migration Plan

No saved data or settings change. Reverting restores the previous layout.
