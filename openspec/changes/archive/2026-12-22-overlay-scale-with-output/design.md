## Context

The overlay draws its toolbar and widget sheet with a CSS scale transform from the Size choice (Small 0.75, Medium 1, Large 1.25). The native host renders pages off screen at device scale 1, and a page is as high as the display's eye: 2160 window pixels on a 4K panel, in 2D and in 3D. The overlay therefore drew at the same pixel size on every display.

## Goals / Non-Goals

**Goals:** The overlay covers the same share of the screen on a 4K output as on a 1080p one, with Size still choosing smaller or larger, and the woven-display toolbar and the cursor above the widgets keep working.

**Non-goals:** Change the Debug page, saved presets or the close button; read the physical size of the screen; shrink the overlay on outputs lower than 1080 pixels.

## Decisions

- The draw scale is the Size factor times the output's height over 1080, at least 1. The output's height is the overlay's own height in window pixels, which is the page's and each eye's height, and it is read again whenever the page resizes, for example on a switch between 2D and 3D.
- Height, not width, decides: a 3D page is two eyes wide but one eye high, and a display whose mouse spans the panel stretches each eye only across.
- The column count already divides the eye width by the same scale, so a 4K output shows as many cards per row as a 1080p one.
- The toolbar's small gaps to the page edge stay fixed in pixels; everything inside the toolbar and the sheet scales.
- Below 1080 pixels the overlay keeps its 1080 size, because a smaller window would shrink its text below a readable size.

## Risks / Trade-offs

- A desktop run in a window lower than 1080 pixels on a high-density monitor still draws at the 1080 size, which can look small there; the page cannot see the monitor's density because the host reports device scale 1.
- Outputs between 1080 and 2160 pixels high scale by a fraction, such as 1.33 at 1440.

## Validation

A browser test runs the real runtime with a stand-in host and the Performance preset. In 2D it compares a 3840 x 2160 window with a 1920 x 1080 one: the toolbar's size and centre and each card's place and size are twice as large, and choosing Large makes the toolbar 2.5 times its 1080 size. On a woven 4K page (7680 x 2160, two 3840-wide eyes) both eyes show the toolbar and cards at twice their 1080 size, a click where both eyes show Size opens its list and Small applies, and the cursor over a card is drawn above it in each eye. The test fails on the code before this change, where the 4K toolbar keeps its 1080 width.
