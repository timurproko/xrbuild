## Context

Mesh frames carried 21 positions per hand, so a plugin had to guess each bone's roll. A layer such as Constraints already computes 21 rotations per hand and the runtime keeps the chain's final ones; the mesh side only sees the final output and never a layer.

## Decisions

- The capability is optional and separate from the three that define a modern connection. A consumer is modern with the three; a fourth name never makes an older SDK legacy, and the gateway answers it only to a consumer that offered it, so an older SDK validating the answer is unaffected.
- The wire field is `jointFrames` on each hand: 21 `[x, y, z, w]` quaternions, unit within 0.001, rounded to seven decimals by the consumer so a two-hand frame stays under the 16 KiB control limit.
- Relay is a strip, not a failure: the control-panel and native gateways remove the field for a processor that did not declare the capability or a consumer that did not offer it. A processor that declared it must still fit a hand that arrives without frames.
- Absence is honest: the frames are omitted when no layer supplies them or the supplying layer is latched, for a hand of unknown side or unmeasured palm. Other unsolved joints carry the palm frame, which on a left hand is (-x, y, n) so that it agrees with the finger hinges. Identity quaternions are never invented.
- The layer's rotations are refreshed at every shown sample as well as at capture, so frames describe the same joints as the keypoints beside them.
- Apps do not get the frames: the `Hand` type is unchanged and the ingress exposes a lookup used only by the mesh client.

## Risks

- A plugin that declares the capability and reads frames wrongly will twist fingers. The meaning of local X and Y is stated in the protocol document.
- The native gateway change was built and run with its own checks on Windows; no packaged plugin yet declares the capability.
