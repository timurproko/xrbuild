# Design

## Context

The approved prototype is the source for the drawing, the layout and every state; this change ports it into the panel.

## Decisions

- Canvas 2D only, one canvas kept across the settings card's redraws, as the Pointer preview keeps its own, so a saved choice never blanks it.
- The preview reads the Render scale and Foveation fields of the form on every input and change event, so it follows values before they are saved.
- Render scale never changes the picture's detail; the outline shows the frame, so the preview stays about Foveation.
- The tile rule is exported so a unit test can check the share of full detail without a browser.
