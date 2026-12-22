## Context

A host on a woven 3D display reports `pointerSpansPanel`: the mouse's window position maps to the whole panel, while the page draws side-by-side stereo with each eye half showing the full panel. A point an eye shows at eye-local `x` is therefore under the mouse at window `x * 2`. The runtime already maps mouse rays this way for the scene, and draws its arrow cursor in the scene.

The overlay is a fixed shadow-root layer above the canvas. In stereo it mounted a toolbar in each eye half at eye-local positions, so native hit testing put the toolbar under the mouse at eye-local `x`, not `x * 2`. The scene cursor hid once the mouse entered a toolbar element, and next to it the scene cursor drew below the toolbar.

## Goals / Non-Goals

**Goals:** On such a display, a mouse click where both eyes show a toolbar control uses that control, and the cursor is visible above the toolbar in both eyes.

**Non-goals:** Change the Debug page or the panel's overlay switch; draw the cursor above the read-only widgets; change ordinary displays or side-by-side views whose mouse stays within one eye.

## Decisions

- One working toolbar lives in an invisible layer, `width: 50%` and `transform: scaleX(2)`, so its controls sit where the mouse reaches what the eyes show. Native hit testing, the shared range drag (which reads the transformed bounding box) and hand pointer emulation (which hit-tests at the panel point) then reach the right control without coordinate rewriting.
- Each eye shows an inert clone of the working toolbar, redrawn on a DOM mutation, on input and focus changes, and on pointer boundary events. Hover, active and focus states are copied as `data-mirror-*` attributes, with the shadow root's state rules rewritten to match them, so a copy looks like the control a person points at. One working toolbar avoids two open lists fighting over focus.
- The toolbar reports the real mouse's pointer events to the runtime, which draws the cursor with the close control's DOM cursor drawing, extended to draw in both eye halves at half width, at the same eye-local position, so it sits at screen depth like the toolbar.
- Without `pointerSpansPanel`, or in 2D, the overlay mounts its toolbars as before.

## Risks / Trade-offs

- A copy shows no text caret or selection while a person types in the opacity field.
- The shared range drag measures its thumb radius from the stretched box's height, so near either end of the slider the value can differ from the thumb under the cursor by a few percent.
- The cursor over a read-only widget is still the scene cursor drawn behind the widget.

## Validation

A browser test runs the real runtime with a stand-in host for a woven 3D display in a 1920 x 1080 window and opens the overlay with Ctrl+D. With real mouse input at panel positions it checks that one cursor per eye is drawn above the overlay at the mouse's place in that eye while the scene cursor hides; that a click on Size opens its list at the same place in both eyes; that choosing Large applies; that dragging the opacity slider lowers it, shown the same in both eyes; and that the scene cursor returns once the mouse leaves the toolbar. The test fails on the code before the change, where no cursor is drawn over the toolbar.
