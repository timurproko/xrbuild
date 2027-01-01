# Design

## Reuse the stackable workspace on Design

Add the existing `ds-workspace-grid--stackable` modifier to the Design layout and wrap its page in the existing `ds-workspace-flow`, as Settings and Plugins do, so the shared breakpoint, sidebar insets, list height and narrow card insets apply. No Design-only rule is added. The Design layout test compares Design with Apps at every width again, 390 px included; it reads the page scrollbar track from the header's bottom edge because at 390 px the Apps header wraps its run controls onto a second row and the Design header has none.

## Size stacked rows to their content

With the console drawer open, the workspace is a fixed-height scroller. The sidebar clips its overflow, so as a grid item its automatic minimum height is zero; when the content is taller than the scroller there is no free space, the first auto row keeps its zero base size and the content row starts right after it, behind the sidebar. With the drawer closed the grid height is indefinite and rows already take their content's height. Setting `grid-auto-rows: max-content` on the stacked grid gives both cases the closed-drawer layout and keeps the sidebar's own height cap. The rule sits in the shared stackable media query, so Apps, Settings, Plugins, Debug Tests and Design all get it.

## Cover the visible behavior

Add a browser test that opens the drawer at 420 px on each stackable page and checks that the sidebar ends above the content.
