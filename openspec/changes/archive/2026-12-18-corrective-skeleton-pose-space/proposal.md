## Why

The Corrective skeleton ran the capture-only refiner in front of the SDK filter. Measured on the recorded sessions it did not improve smoothness and drew poses further from the provider than the SDK alone. Its settings were not adjustable, so there was no way to tune it by watching the viewport.

## What changes

- Replace the engine with a pose-space corrector that owns smoothing and prediction. The old refiner code stays for offline benchmarks.
- Declare eight settings on the built-in correction, and let a running module take new values without a rebuild or reset.
- Raw comparison draws the same tracked frames smoothed with correction Off.

## Impact

Hands module, correction contract (optional `settings` on registrations, optional `configure`), the bench and its docs. Off path, provider interface, recordings, gesture thresholds, mesh layers and packaging are unchanged.
