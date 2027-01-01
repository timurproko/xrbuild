# Design

## Reuse the workspace and its breakpoint

Use the existing design-system workspace grid and stacking modifier on both views, following Apps and Debug Tests. Details use the existing workspace flow where needed for the shared narrow card insets. Keep the sidebar first in reading order and hide the splitter in the stacked layout. Do not invent a separate header or breakpoint.

## Separate the preference from the width the window can show

Today the splitter clamps a restored or dragged width to a fraction of the grid's measured width. That grid can already be larger than the window. The calculation also does not reserve the detail minimum, gap and inline padding, and nothing reapplies it when the viewport changes.

Use the available width independently of the overflowing grid. Reserve the existing detail minimum, gap and inline padding before applying the sidebar limit, and keep the existing compact minimum and maximum policy where they fit. Keep the user's preference in its current storage key. Only an explicit drag, keyboard resize or reset changes the preference; a viewport resize only changes the rendered width and its separator value. The sidebar is full width while stacked and resumes its fitted width when side-by-side. The shared splitter on Settings and Plugins must not reintroduce sideways scrolling above the breakpoint.

## Cover the visible behavior

Extend the existing narrow-window browser suite. Check Settings and Plugins on both sides of the breakpoint with their real lists and details. In Apps, drag the separator to 400 px in a wide window, narrow the same page to 800 px and near the 758 px boundary, and return to the wide window. Check scroll width, the visible sidebar and restoration without a reload. Check the Hands and Debug run control and status against the brand, viewport and neighboring widgets at 420 px. Leave the existing Apps run status and Desktop Render checks in place.
