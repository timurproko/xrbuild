## Context

The plugin ABI documents joint confidence as 0 to 1. A real tracker copies its vendor's scores without a clamp and reported up to 1.0408 on the Oct 8 2026 rig recording (sequences 2728, 2730, 2736, 2738, 2740, 2989 and 3176, pinky joints). The provider worker refused those hands as `confidence-range`, sent each frame filtered with no hands, and the Hands page cleared the hand for that frame. The session never stopped: its 10-second rejection window never filled. The raw hand publication collector used the same check and recorded each such frame as a gap.

## Goals / Non-Goals

**Goals:** a hand whose scores are a little over 1 stays on the Hands page and in raw recordings with its scores unchanged, for any tracker; a score far outside the documented range still refuses the hand.

**Non-goals:** clamping or rescaling scores; changing the ABI header's documented range, the HANDS v2 layout or recording formats; changing how `HandInput` or the correction stage treat a score above 1.

## Decisions

- **One ceiling, 1.25.** `channel::kMaxHandScore` in `host_channel.h` is the highest score acquisition admits; the worker and raw publications compare against it. 1.25 leaves room above the 1.04 seen while a score of 2, a percentage or a 0 to 255 scale still refuses the hand.
- **Mirrors name their source.** The Hands page check, the recorded-input codec and the Input recorder each hold `MAX_HAND_SCORE = 1.25` with a comment naming `kMaxHandScore`. They run in other processes and packages that cannot include the native header.
- **Scores pass unchanged.** Admission copies the published value; a consumer that needs 0 to 1 bounds it itself.
- **The ABI comment stays.** Providers should still publish 0 to 1; acquisition tolerates a small overshoot. Changing the published header would move its fingerprint for no gain.

## Risks / Trade-offs

- The correction stage's capture contract still refuses scores above 1. Until it bounds them, Smoothing turned off on the rig recording after three such frames in a row. This change lands after the correction stage's clamp.
- `HandInput` reports a score above 1 as unknown confidence, as before.
- Whether today's tracker still overshoots is unmeasured; the recording is from Oct 8 2026.
