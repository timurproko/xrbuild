# Design

## Context

Apps add grain in their own grade pass, which with Upscale or the anti-aliasing and ambient occlusion passes lands in the runtime's linear target before colour conversion, and at the reduced size.

## Goals / Non-Goals

Give every post-processing effect one place in the pipeline: after Upscale and colour conversion, at output resolution. No change to how Upscale, anti-aliasing or ambient occlusion draw, and no support for effects inside XR sessions.

## Decisions

- A registry on the runtime builds one fragment function from the registered effects and the runtime folds it into the draw it already makes last: the enlarge quad, or an extra final pass after the AA filter. This costs no extra full-screen pass on the Upscale route.
- Effects order by a number, with grain last, so an app's grade always precedes grain.
- Every effect reads the finished image through `postInput`, so effects needing neighbours (flares) work in the same single pass; chaining one effect's output into another's sampling is not offered.
- Direct draws add nothing and `appliedIn(eye)` reports it, so the app keeps its own effects there.

## Risks / Trade-offs

An app that also applies its own grain on a covered eye doubles it; `appliedIn` is the guard.
