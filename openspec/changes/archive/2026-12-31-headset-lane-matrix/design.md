# Design

## Decisions

Each lane is one step and one headset Run, started in saved VR, because VR drawn inside the alpha-blend session is the case the live switch changed; MR then VR covers both switch directions. The Cable, XR Build Dev, Dev server lane also runs from saved MR, so both directions are checked from both starts. A skipped lane yields a log line and an incomplete result, never a pass.

Meta Browser by hand is forced by a `lane` field on the headset Run request that the panel honors only while a Debug test holds the panel. The native VR reference marks its disposable copy's page with a `meta` tag the runtime reads as the app opting out of passthrough switching, so its session stays `immersive-vr`.

A page that carries a test-only marker counts the time between its XR frames in a fixed 0.5 ms histogram, one increment per frame, and sends the counts with its existing report once a second together with the session's refresh rate. The test takes the difference of two reports inside a hold, so percentiles and missed frames cover every frame of that hold. A page that sends none falls back to the host's per-second readings.

## Risk

The histogram bins frames to 0.5 ms and a report can lag a hold's edge by up to a second. A real headset run is still required.
