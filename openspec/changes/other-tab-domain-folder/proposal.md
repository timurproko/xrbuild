## Why

The Desktop Runtime tab that holds only the Domain is labelled Main, which says nothing about what it holds. People who
set a Domain also want to look inside the folder it names, and today they have to type the path from the hint into
Explorer themselves.

On a screen scaled to 125% or 150%, switching the app card between Build and Publish moves the second row, the button
and the card's bottom edge by a pixel or so, though both tabs show the same rows: the Platform row stands a little
taller than a row of inputs.

## What Changes

- The tab reads Other. Its stored key stays `main`, so saved tab orders, Run values and Run presets made under Main keep
  working unchanged.
- The Domain input gets a folder button at its right edge, built like the API key's show button, with the tooltip
  Open folder. It opens the folder the hint shows in Explorer.
- Before the built package first starts, that folder does not exist yet: the button then opens the nearest folder above
  it that exists and says so. It never creates the folder.
- Segmented tabs in a labeled field are built as inputs and dropdowns are, from the text line, padding and border,
  rather than held to the field height token, and the box beside the app card's Platform tabs takes the same height.
  Every row on Run, Build and Publish is then one height at any display scale, and the Embedded pill stays centred.

## Impact

Affects the control panel's Runtime card, its packaging routes, the shared text setting field, the shared segmented
control in labeled fields and the app card's Platform row. Package storage, Build and the native host are unchanged.
