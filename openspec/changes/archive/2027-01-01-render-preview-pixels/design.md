## Context

The existing preview shrinks its eye and draws a frame above 100% Render scale, although the headset keeps the same view. The approved room-only prototype instead shows pixel density in an inset and the coarseness of Foveation at the selected scale.

## Goals / Non-Goals

Keep one eye fixed in a 16:9 canvas, draw a flat plain room and retain live settings and comparison behavior. Do not alter the Pointer preview, saved values, defaults or runtime rendering.

## Decisions

Use the prototype's independent Canvas 2D room drawing. Draw Foveation tiles from copies at scale times one half, one quarter and one eighth detail, clearing each tile and rounding its edges to device pixels. Draw the violet ball edge in a circular pixel inset with four samples unless Anti-aliasing is Off. Use the existing responsive settings layout and field components.

## Risks / Trade-offs

The preview enlarges blocks and pixels so they can be seen; it illustrates rather than reproduces a particular headset's framebuffer. Browser coverage and comparisons to the approved prototype check the new view.
