## Context

The overlay is a fixed shadow-root layer above the WebGL canvas. Its widget cards have `pointer-events: none`, so the mouse keeps reaching the canvas over them, and the app's cursor (`MouseCursor`) keeps being drawn in the scene, below the overlay. The toolbar change for displays whose mouse spans the panel already draws the close control's DOM cursor above the toolbar, from the toolbar's own pointer events. Widgets have no pointer events of their own.

## Goals / Non-Goals

**Goals:** While the overlay is shown, the cursor over a widget card is visible above it in 2D, in side-by-side 3D and on a woven 3D display, and input still passes through to the app.

**Non-goals:** Make widgets interactive; change the toolbar's mechanics; draw a cursor over the toolbar in 2D or in side-by-side 3D, where the toolbar takes the mouse off the canvas; mirror the scene cursor's click pulse or ring animation.

## Decisions

- The runtime decides each frame, after the scene cursor's update, so the drawn cursor follows its visibility, idle hiding and style. It keeps the real mouse's last window position over the canvas from the events it already observes, and forgets it on leave or when a hand-derived pointer arrives.
- The overlay mount answers `covers(boxes)`: whether a widget card (cut off by its sheet), the toolbar or the toolbar's copy, or an open list in it, overlaps one of the cursor drawing's boxes in each eye. Testing the drawing's box, not only the tip, also catches the arrow's body lying over a card while its tip is still outside.
- The close control's DOM cursor drawing computes those boxes and draws in them, sized from one eye's view of the panel. The runtime passes the canvas box, which in 2D covers the window with the panel's aspect, so the drawn cursor has the scene cursor's size there too.
- The mouse's panel point follows the existing ray mapping: on a display whose mouse spans the panel the window point, in raw side-by-side input the point in the eye half under the mouse, scaled to the panel. The cursor is drawn at that eye-local place in both eyes, at screen depth like the overlay.
- While the mouse is over the working toolbar on a display whose mouse spans the panel, the toolbar's pointer events keep placing the cursor; the frame update leaves it alone.

## Risks / Trade-offs

- Crossing a card edge in 3D moves the cursor from the scene surface's depth to screen depth, as over the toolbar.
- The drawn ring is always at its hover size, and no style pulses on click, so a ring style can change size at a card edge.
- Each frame with the overlay shown and the cursor visible reads the canvas and overlay parts' boxes.

## Validation

A browser test runs the real runtime with a stand-in host in a 1920 x 1080 window, for a woven 3D display, a side-by-side 3D view whose mouse stays in one eye and 2D with the arrow style, and opens the overlay with Ctrl+D. With real mouse input it checks that the scene cursor hides and one cursor per eye is drawn above the overlay at the mouse's place in that eye, with its tip just above a card and over the card's middle; that a click over the card reaches the app; that on the woven display the drawn cursor hides with the resting arrow; and that the scene draws the cursor again away from the cards. The test fails on the code before this change, where the scene cursor stays behind the card.
