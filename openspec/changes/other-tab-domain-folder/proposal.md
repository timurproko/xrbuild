## Why

The Desktop Runtime tab that holds only the Domain is labelled Main, which says nothing about what it holds. People who
set a Domain also want to look inside the folder it names, and today they have to type the path from the hint into
Explorer themselves.

## What Changes

- The tab reads Other. Its stored key stays `main`, so saved tab orders, Run values and Run presets made under Main keep
  working unchanged.
- The Domain input gets a folder button at its right edge, built like the API key's show button, with the tooltip
  Open folder. It opens the folder the hint shows in Explorer.
- Before the built package first starts, that folder does not exist yet: the button then opens the nearest folder above
  it that exists and says so. It never creates the folder.

## Impact

Affects the control panel's Runtime card, its packaging routes and the shared text setting field. Package storage, Build
and the native host are unchanged.
