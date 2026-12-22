## Context

The presenter stretches the whole page, two eyes of the page's eye width side by side, over the window's client area with a linear filter. Where the client area is narrower than the page, which is a 3D display with a 3840-pixel eye and a 3840-pixel window, every pair of page pixels in a row becomes one screen pixel. The page draws through three.js into a canvas that is as wide as the page.

## Goals / Non-Goals

**Goals:** Let an app draw only the pixels that survive the host's squeeze, keep every CSS-sized contract, and carry the choice like the other Render fields.

**Non-goals:** Shrink the host page itself, which would stretch HTML overlays. Change the Quality presets, which stay as they are. Add smoothing to replace what the squeeze gave a full-width draw.

## Decisions

- **The host says the shown width.** `eye.shownWidth` in the host info and a fourth `u16` in every view message give one eye's width as the window shows it: half the client width in 3D, the whole width in 2D, never above the page's eye width. Hosts from before this change omit it and runs on them show Full only.
- **Panel is a share of the page's eye width.** The renderer computes `shown / page` and draws each eye at that share, so a mono view whose page width differs from the host's still draws proportionally. Full, an unknown width and a width that is not smaller than the page draw the whole width.
- **The canvas keeps its CSS box.** `setSize(..., false)` sizes the buffer; the style carries the page's CSS width and height, and `image-rendering: pixelated` enlarges the buffer by nearest sampling. The host's linear 2:1 squeeze then returns each drawn pixel exactly. Pointer mapping, `viewSize()` and overlays read CSS sizes and do not move.
- **Passes work from the drawing size.** Viewports, scissors, the eye passes, Upscale's scene size and ambient occlusion take the drawn width times Render scale. `sceneSize`, the page performance report and the Debug renderer topic follow.
- **The report carries the shown width.** The run's rendering report gains `eyeWidth: { page, shown }` beside the Upscale report. The panel shows both choices before a run, because the display is unknown, and during a run only where `shown` is below `page`.
- **Eye width stays out of the presets.** Low, Medium and High do not set it, like Upscale.

## Risks / Trade-offs

- Edges lose the smoothing the squeeze gave a full-width draw; the person can choose MSAA 2x.
- At a Render scale other than 100%, the buffer is not a whole-number fraction of the squeezed width, so the result is close to but not exactly the drawn pixels.
- Browsers without nearest sampling for canvases draw a smoothed enlargement, which still looks right and costs nothing extra.
