## Decisions

- The page, not the panel, reads XRHand: its frame clock is the only clock that stamps a joint. The page numbers every
  sampled frame and posts a small heartbeat; it sends samples only while the panel says a take is open.
- The panel estimates the page clock from each post's round trip and refuses a source whose clock is uncertain by more
  than 50 ms, as it does for native raw hands.
- A take records `webxr-hands`, a separate track kind, so a WebXR joint is never read as a native raw one and no score is
  invented. Skeleton `s` for these takes is the share of valid joints.
- A jump in the page's numbering, an upload overflow or a gap ends the take as partial at the last sample before it.
- A page stream has no frontier to ask for, so a take stopped by the person is saved as a verified prefix (`user-prefix`).
- The capture request may name the group to record (`only: "hands"`), so a run that also enables Mouse still offers Hands.
- Replay of WebXR hands into a running app is not offered: no target proves it can accept them.
