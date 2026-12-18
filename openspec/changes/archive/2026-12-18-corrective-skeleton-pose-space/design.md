## Decisions

- **Pose, not points.** The state is the palm's rigid pose (fit of six palm points to a learned shape) and fifteen world-space bone directions. Filtering unit directions keeps bone lengths constant by construction before the length step.
- **Length lock below 1.** Bone lengths measured on the recorded rig vary by several millimetres, and the shared learner is biased toward its high-water mark, so a lock of 1 pulled joints more than 5 mm from the provider. The default lock is 0.75 and palm rigidity 0.3; both stay adjustable.
- **Length projection.** Lengths are enforced by moving joints the least, with the finger root pinned mostly to the palm, rather than rebuilding each chain from lengths.
- **Palm outliers.** A palm point more than 3 cm from the rigid palm is refit without it, and a bone length that jumps by more than 2 cm is not followed, so a three-frame fault does not linger.
- **Live settings.** `configure(settings)` is optional on an instance. Ingress keeps the stage when only values change and the module can configure itself; a changed settings schema still rebuilds.
- **Comparison.** A separate viewer-only SDK input receives the same tracked frames while the Raw comparison is on and is sampled at the same display time. It never feeds input, gestures or mesh.
