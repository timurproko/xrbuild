# Design

## Context

Hand input decides pinch and grab state per tracking sample, but the Interactor and the pointer run once per render frame and compared the current flag with the previous frame's flag. At low render frame rates several samples arrive between frames, so a short pinch opened and closed unseen.

## Goals / Non-Goals

Make every start and end visible to each per-frame reader exactly once. No change to the correction engine, its settings or behaviour when each frame sees at most one change. The XR hand rays and app-side readers are out of scope.

## Decisions

- Keep cumulative per-hand counts of starts and ends instead of counts reset at each sample. Hand input is also sampled by the correction stage and the recorded source, and a reset there would drop edges.
- Each reader owns a cursor and acts on the difference since its own last frame, so two readers never consume each other's edges.
- Keep counts per hand id past hand loss, so a reused id counts upward and a reader never mistakes a new track for an old one.
- Hands without counts fall back to the old flag comparison.

## Risks / Trade-offs

A pinch that opens and closes within one frame presses on that frame and releases on the next, so a very short pinch becomes a click at the render rate.
