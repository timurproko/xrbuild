# Design

## Placement and interaction

Keep the current panel: Run and Build in the workflow tabs above the settings card and the existing draggable platform buttons in the Platform row. Keep label measurements, selection, focus and drop visuals. Moving a tab does not select it. Publish has no platform row and gains none.

## Data and writes

Store independent lists of stable platform choice IDs for Run and Build in the workspace layout. Keep the existing shared slot order and older choice arrays as compatibility inputs: a surface without its own saved list reads the order it would have shown before the change. Reads never migrate the file. The slot mapping still supplies legacy ordering and paired button widths, not live synchronization. Use normal declaration order for choices not yet ranked. Preserve a stored choice's place when its plugin is not visible.

Pass the surface explicitly through the existing drag, reducer, adapter and layout route. Keep one revisioned write queue because the two tabs share a layout file, but each write changes only its own order. Readbacks and notifications carry both orders so a rejected edit restores the last confirmed state without discarding a different surface's confirmed or queued edit. Keep organization updates revision-safe and preserve tab orders during unrelated layout saves. Neither ordering nor the migration writes the app manifest or changes the selected platform.

## Verification

Use the model and real layout HTTP fixture for compatibility, persistence and revision conflicts. Use the existing native Chrome drag regression for the visible journey: move Run, confirm Build stayed put, place Station first in Build while Desktop is first in Run, and reload both views. Keep coverage of immediate movement, no-op/cancel, and failed saves. Run selected CI checks first, then the permitted focused checks or repeat rounds. Show the real Run and Build rows at the same size and theme before and after; use the same drag-and-switch sequence in the isolated launcher when capturing motion, and record any capture gap.
