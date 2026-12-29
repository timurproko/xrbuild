## Context

XR Build Dev waits for its first admitted immersive draw before giving up and falling back. The normal browser path treats the Android VIEW reply as a successful handoff, but it does not start a deadline until the page sends a boot report. With no report, the runner stays in its starting phase, retaining its routes and Dev server until Stop.

## Goals / Non-Goals

- Give the selected app a clear failure reason and a Retry action after cleanup. Log the confirmed stages of automatic and browser launch so the next failure can be diagnosed without direct device access.
- Keep an admitted manual page open while it waits for Enter; it is not the same as a failed launch.
- Do not change wake on Play, connection badge behavior, browser setup, or automatic launch retry policy. A timeout without evidence must not be reported as a browser crash.

## Decisions

- Use the existing per-attempt readiness and cleanup owners. Begin a bounded wait at the accepted browser launch, distinguish no page report from a page that started but did not finish loading, and stop waiting when the admitted page reports ready. Stop or replacement invalidates the attempt and any pending callback.
- Use the existing Run card notice pattern for a terminal failure scoped to the app that was run, with a Retry button that follows normal Play admission and current settings. Keep the normal Play and status controls. Retry starts a fresh attempt and does not carry the old failure or web lease.
- Put the automatic and browser-path milestones, fallback, and terminal stage in the run log. Do not copy launch addresses, receipts, device identifiers, or raw Android output into diagnostics. Do not report a cause beyond the observed stage.
- Use the panel's HTTP fixture with its existing stand-in ADB and a controlled startup deadline to test the missing-page path without a headset. Cover the existing successful launch with the same readiness interface, and observe the notice and Retry action in the panel browser.

## Risks / Trade-offs

- A headset that has not reached the page before the deadline will need another Play. Do not time out a browser page that is ready and waiting for Enter.
- A stand-in can prove readiness, failure, cleanup, and retry, but cannot prove why a particular headset did not open the page. The computer with the reported failure is not available for crew validation, so the fix and its diagnostics should not wait for those logs.
