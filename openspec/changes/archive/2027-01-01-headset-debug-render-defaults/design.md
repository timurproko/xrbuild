## Context

The shared runner copies the app, seeds the copy's Run settings, and disposes of it. Headset Run (Dev server and Built) and Embedded Headset package all read that copy's headset settings. Browser and Desktop use separate slots.

## Decisions

- Overlay MR, Render scale and Anti-aliasing in the disposable headset slot. The copied page opts out of immersive-vr fallback. Explicit live VR observations return to MR before questions. Render comparisons keep their startup and live Render settings and Foveation profiling.
- Start one deadline on the first wearer instruction, not on Play; it never resets at a part change or retry. Stop requiring wear when the last observation is done or the deadline expires. A timeout does not pass a partial measurement.
- Retain one Cable, XR Build Dev, Dev server comparison for Headset VR and MR. The holds total 24 seconds, within a two-minute total worn budget. Only count frame histograms advancing in a fresh document during wearer-confirmed holds. A first draw after simulated proximity is not evidence that the headset continues to deliver valid frames unattended.
- In Embedded Headset package, group both visual checks into one two-minute worn block, then read the embedded server through USB after a separate ten-minute off-head wait. This proves an endpoint response at the end, not ten minutes of continuous XR. No response means the persistence check is incomplete.

## Trade-offs

- No Wi-Fi, manual Meta Browser, Built, repeated saved-VR or native VR frame-time comparisons in the short mode check. Real off-head continuation, visual quality and performance on a Quest require device evidence.
- The headset marks lost or incomplete readings rather than substituting stale statistics or making the wearer wait past the limit.
