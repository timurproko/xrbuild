# Design

## Decisions

Each lane is one step and one headset Run, started in saved VR, because VR drawn inside the alpha-blend session is the case the live switch changed; MR then VR covers both switch directions. A skipped lane yields a log line and an incomplete result, never a pass.

Meta Browser by hand is forced by a `lane` field on the headset Run request that the panel honors only while a Debug test holds the panel. The native VR reference marks its disposable copy's page with a `meta` tag the runtime reads as the app opting out of passthrough switching, so its session stays `immersive-vr`.

The host reports no per-frame times or session refresh rate. Percentiles are taken over the page's per-second median frame time, the refresh rate is the Quest rate closest to the page's 90th percentile rate, and missed frames are the shortfall against it.

## Risk

The per-second readings under-report short single-frame stalls. A real headset run is still required.
