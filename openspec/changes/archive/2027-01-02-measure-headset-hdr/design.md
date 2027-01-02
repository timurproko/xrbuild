## Context

HDR is a measurement experiment, not yet an ordinary control. The comparison needs matched package sizes and fresh, owned headset observations.

## Goals / Non-Goals

Build both packages before Play. Use the existing test copy and shared Play-to-Results clock for the comparison. Do not expose HDR choices or live HDR editing.

## Decisions

- A test-only launch stamp selects a pinned panorama; the normal saved Color resolves unchanged and is displayed until the panorama is ready.
- Preparation builds matching Color and HDR packages and checks their source and build identities before reuse.
- Compare frame histograms only within the owned document and session; missing or invalid readings remain missing.
- Cancellation waits for the owned build or launch before disposing its copy, and does not stop a replacement run.

## Risks / Trade-offs

The package measurements are real package sizes; headset timing and visual observations remain unmeasured until a Quest run. The technical comparison uses the dev-server headset lane rather than claiming installed-package performance.
