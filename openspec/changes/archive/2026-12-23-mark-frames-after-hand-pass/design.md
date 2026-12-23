## Context

The page-frame-done event tells a tracker when a page frame's GPU copy is done, but not whether the host started that frame for the tracker's latest hand frame or for another reason. A tracker choosing its turn needs to tell them apart.

## Goals / Non-Goals

**Goals:** one appended, size-checked field on the event that is 1 for a frame a published hand pass started and 0 otherwise.

**Non-goals:** the tracker's use of the field, which lives in the tracker's own repository; changing when the host starts frames.

## Decisions

- **Appended field plus a reserved word.** `after_hand_pass` follows `done_ms`, with a reserved word so the struct has no hidden padding (40 bytes). The ABI minor goes to 5. A plugin reads the field only where the event's size reaches it.
- **The pacer owns the fact.** It sets a flag when a followed input's hand frame is published and reads it when it starts the next frame, so only a frame started with that flag set reads 1. A frame started after the wait for a hand frame ended, on the Render floor or on the clock reads 0.
- **The mark rides one slot to the next copy.** The main loop stores it when it starts the frame and the page-frame queue takes it when the next copy is queued. A frame the host did not start carries 0.
