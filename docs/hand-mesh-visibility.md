# Mesh visibility tracing

The shared runtime's `meshDiagnostics` export from `hand-mesh-client` records bounded, opt-in decision and draw events. It is not enabled by ordinary launches and contains no joint arrays, private paths or authorization values.

In a disposable Hands browser session, import `/sdk/hand-mesh-client.js`, call `meshDiagnostics.start(20000)`, exercise tracking, then export `meshDiagnostics.snapshot()` and call `meshDiagnostics.stop()`. A bundled app can import the same export from its runtime source module for an explicit development capture. Do not mix separately bundled diagnostic singletons. Capacity is clamped to 1–100,000 rows, oldest-first snapshots own their records, and full storage overwrites the oldest row without blocking input.

Rows correlate by client, render ordinal and hand ID. `render` records sampled skeleton presence, coasting, capture presence, retained/output presence, source sequence/age, generation and residual. `retire` and `invalidate` give the exact executed branch, rather than a guessed explanation based on an age percentile. `response` distinguishes accepted hands, omitted/retired hands and HTTP 204. `visual` records surface attachment; `draw` comes from the actual mesh `onBeforeRender` callback. Stereo may produce multiple draw events per hand-render; count a hand-render as drawn if at least one matching callback exists. An attached visual is not by itself proof of a draw.

Correlate a missing render with preceding decision/lifecycle events for that same client and hand. Report before-first-fit, skeleton-loss/reset, explicit visibility-off and processor-retirement intervals separately; do not silently count them as successful tracked drawing. Keep raw logs and any captures in task-owned private proof storage, not public commits. Fit freshness and processor supply are separate axes from whether a retained surface actually draws.

Focused diagnostic storage check:

```sh
node --test packages/sdk/test/hand-mesh-diagnostics.test.ts
```
