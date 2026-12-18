# Proposal

## Why

A pinch or grab shorter than the render interval is lost when the page renders slower than hand samples arrive, because per-frame readers compare the current flag with the last frame's flag. Heavy rendering lowers the page frame rate, so short pinches stop working exactly when the scene is busiest.

## What Changes

- Hand input counts each hand's pinch and grab starts and ends as they happen.
- The Interactor and the pointer read those counts per hand, so every start and end reaches them once, whatever the render frame rate.
- Behaviour when each render frame sees at most one change is unchanged.

## Capabilities

### Modified Capabilities

- `hand-input`: Pinch and grab edges are visible to per-render-frame readers.
