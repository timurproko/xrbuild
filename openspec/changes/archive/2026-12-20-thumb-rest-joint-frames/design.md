## Context

The built-in solver already constructs an orthonormal neutral thumb basis in the palm and produces posed thumb quaternions when it can solve the chain. For an unsolved joint it instead copies the wrist quaternion. Older producers send both kinds in the same 21-element array and never identify which meaning applies to the thumb entries.

## Goals / Non-Goals

- Define a usable same-sample thumb reference, without exposing a layer or model name.
- Preserve compatibility on mixed runtime, gateway and processor versions.
- Do not change solver positions, the existing hand settings, the manifest capability list or any processor in this change.

## Decisions

1. `thumbRestFrame` is an optional finite unit `[x, y, z, w]` quaternion per hand. It rotates from the neutral thumb basis into wrist-local coordinates. If `W` is `jointFrames[0]` and `R` is the rest quaternion, `W * R` rotates the neutral basis into keypoints space. Rest local X is the signed thumb hinge axis orthogonal to the rest bone, Y is the neutral thumb metacarpal direction, and Z is X cross Y. Posed frames at indices 1–3 describe those joint axes and their outgoing bones; index 4 repeats index 3. Mirrored hands mirror Y and Z as directions and X as a rotation axis, so the same positive turn bends both thumbs toward their palms. No processor needs the solver's opposition settings or constants.
2. The layer chain's final hand sample supplies the rest frame only with all three meaningful posed thumb frames on a known side. The built-in solver reuses its existing neutral basis and attaches the rest reference only when the thumb chain solved. Store and retire the reference with the matching orientation sample, never by carrying a cached rest field to a pose with unsolved or absent frames. When absent, thumb entries keep their existing meaning and a processor uses its existing thumb fit.
3. A page offers `thumbRestFrames: true` at connect beside `joint-frames-v1`. A supporting gateway echoes `thumbRestFrames: true` when it answers that capability; a new page sends the field only after the echo. The relay forwards it only to processors declaring `joint-frames-v1`. No additional processor capability is required, so an updated processor can still start on a host that supports only the original extension. Such a host does not echo the flag. In particular, older packaged gateways must not see the new field from a new page: they do not know to strip it from packet copies. Both updated gateways reject a present non-unit rest quaternion or one lacking `jointFrames` or a known hand side.

## Risks / Trade-offs

- A marked solution on one hand must not label a palm-frame fallback on another. Verify the per-hand lifecycle with a recorded pose and an unsupported thumb or a setting transition.
- A mirrored direction and a mirrored axis have different signs. Check both bases against independently derived geometric expectations, rather than comparing quaternion components.
- The relay touches two implementations. Check the real Node sidecar pipe and Windows packaged gateway, including negotiation with old packets and invalid data. Check the real Hands page with an isolated Chrome profile. The native source change must retain the existing packaged prerequisite admission behavior.
