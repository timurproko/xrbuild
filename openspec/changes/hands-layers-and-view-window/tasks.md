# Tasks

## 1. Hands Layers tab adds filters and hand meshes from one picker

- [x] 1.1 Rename the Mesh tab to Layers with a layered icon; replace the two pickers with one grouped Add layer dropdown (Filters, separator, Hand mesh) that forwards a pick to its section.
- [x] 1.2 Rename Experimental refiner to Corrective skeleton; match its card to the mesh card layout; show "No layers yet." and collapse empty sections.
- [x] 1.3 Show the provider skeleton and Corrective skeleton as Display rows; draw the provider skeleton with the full preset look and the corrected one in its own colour, chosen in its card (default yellow).

## 2. The 3D view fits its window and can open on another display

- [x] 2.1 Start with Grid and Axes off, say "View disabled." when nothing is shown, and fit the viewport when the browser resizes.
- [x] 2.2 Add the display menu and the view-only window, with Chrome automatic-fullscreen policy add/remove, immediate policy refresh and an Open Chrome policies toast action.

## 3. Panel feedback reads clearly

- [x] 3.1 Show progress after dialog titles, keep toasts above scrollbars and the status bar, separate busy/spinning/disabled icon states and strengthen the unchecked checkbox outline.

## 4. Every plugin runs from the development panel

- [x] 4.1 Default the development snapshot outside the Git checkout with a warning for in-repository locations, and serve every SDK module the corrective skeleton loads lazily, covered by a closure test that follows dynamic imports.
