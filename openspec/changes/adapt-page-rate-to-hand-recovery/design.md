## Context

The windowless page shares rendering resources with camera inference. The current policy uses neither the actual page rate nor the result of a reduction. A 55 Hz trigger disagrees with the green hand boundary of 45 Hz, and a 10 ms inference gate can block recovery even at 59 Hz.

## Goals / Non-Goals

Protect struggling hands without unnecessarily limiting the page. Preserve the existing limit ladder and presenter cadence. Allow an in-session comparison without changing launch preferences. Do not trade image quality for speed, tune a particular provider, or infer hardware performance from policy tests.

## Decisions

- Observe the existing page heartbeat and per-input inference and publication timings. Judge complete windows independently, excluding missing, failed, idle and low-occupancy inputs from pressure. Account for gaps and available pose age rather than using only the fastest provider's badge.
- Try the highest lower limit that can affect current drawing. Compare fresh windows against the pre-change baseline, abandoning an ineffective reduction. Preserve the best useful limit when tracking cannot reach green. Retry higher limits one step at a time without requiring an absolute inference duration. Revert harmful trials and increase retry spacing instead of oscillating.
- Keep timing callbacks attached for the lifetime of a managed input. Gate collection separately from the optional hand timeline. Apply changes on the browser thread and report the applied state and limit. Scope live edits to the current desktop run; do not write an override into preferences, presets or packages.

## Risks / Trade-offs

Timing can vary with camera supply and scene changes. Sustained windows, a settling interval, bounded probes and backoff reduce false changes but cannot guarantee both rates on saturated hardware. A missing page reading cannot establish a useful reduction. An unavailable or retired host must not turn a failed live command into a saved edit.

## Validation

Cover the green boundary, sustained pressure, ineffective reductions, slower visuals, multiple sources, recovery and rollback, and live changes including stale and stopped runs. Use hosted native and panel CI. For a hardware comparison use the same scene and input at both display modes with unchanged settings, compare On, Off and On again, and record actual rates separately from the limit. No simulated result counts as a hardware outcome.
