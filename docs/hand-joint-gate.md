# Gate-only hand correction

`@app/runtime/hand-joint-gate` exports the opt-in pure `gateHandStep(frame, previousState, {graceMs})` capture kernel. It reuses raw evidence admission from the bone stabilizer but **does not learn or replace lengths, reconstruct chains, fit an articulated model, smooth or predict**. Every admitted XYZ scalar is copied exactly, including signed zero; provider scores remain untouched. A supported descendant of a held joint remains its exact current provider position, not an inferred chain reconstruction.

Input carries 21 panel-metre joints, provider scores, optional explicit support, mapped capture time, source sequence, hand/side/source/epoch and geometry/configuration/ingress/clock generations. Treat returned state as immutable. Unknown/zero/nonfinite scores, false/unknown explicit support and nonfinite coordinates are unsupported. Historical positive scores are not normalized at this standalone boundary; the existing checked correction contract retains its own score domain.

## Detection and holds

The shared gate compares current raw joints to prior raw observations transported by a robust rigid palm registration. The palm uses wrist and four finger-base anchors, 8-mm inlier tolerance and noncollinear support. A local jump exceeds **25 mm + 0.25 m/s × capture interval**, has at least one neighbour below half that threshold, and exceeds twice the median neighbour motion. A coherently translated digit is rejected only when at least three other palm anchors remain within 8 mm and its relative raw digit geometry agrees within 8 mm. Coherent whole-hand translation/rotation is followed, not speed-limited.

There is **no learned-length detection dependency or additional running length reference**. Detection uses the provider's own last accepted geometry and raw-to-raw candidate geometry, never corrected output or fitted anatomy. The gate-only policy skips the stabilizer's standalone anatomical range rejection and reconstruction-direction work; otherwise shared admission is reused.

Rejected joints hold their own last admitted palm-local point through current supported palm motion, without extrapolation. Provenance is `observed` or `held`, separate from original provider scores. Held references retain original sequence/time; rejected input never refreshes support. The default grace is **250 ms**, configurable from 0 to **400 ms**, independently per joint and for palm orientation. Missing cold history, expired required support or an unsupported/corrupt wrist yields explicit unavailability, not a held wrist or garbage fallback. New admissible input releases a hold immediately. A previously rejected positive-score candidate can also recover after three mutually consistent observations over at least 30 ms (maximum 50-ms gap, directions within 20 degrees, incident lengths within 3 mm or 10%); the inherited plausibility check uses 3–120-mm incident edges only for this recovery decision.

Identity/context changes reset state. Repeated/backward capture time or source sequence is unavailable without advancing prior state. A capture gap beyond the selected grace retires old history. No module-level state, device or service is required.

`jointGateCaptureFrame` maps an already checked correction capture to kernel context; `jointGateCaptureOutput` requires complete, matching results and passes them through the shared output validator. It maps `observed` to `unchanged` and retains real `held` sequence/time references. It does not normalize scores, replace unavailable hands or enable live processing.

## Filtering ownership

The kernel declares `pre-filter`: subsequent One Euro filtering and prediction belong to today's SDK, not this corrector. Plain offline SDK composition is measured independently from the ingress hook's final capture-length restoration. Registration and measured results are documented with the delivered experiment; neither the kernel nor its metadata enables itself by default.
