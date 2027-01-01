## Context

The Recorder's state answers `phase` (`arming`, `recording`, `saving`, `saved`, `error`) and `take`. It keeps `take`
after saving so the drawer can select the new clip. The header's capture button, Debug Tests' capture cleanup and the
PC checks each read `take` present as recording.

## Goals / Non-Goals

Fix the reading where it is made, with no new state in the Recorder and no guard that clears a take on the panel side.
Give every capture, Hands now and video later, the same header look through the shared run status slot. Do not change
how a take is captured, saved or recovered.

## Decisions

- One helper, `liveTake`, decides from `phase` whether the kept take still runs; the button, its disabled state and
  its status all follow it. Debug Tests and the PC checks stop a take only while it is arming or recording.
- The header counter ticks only in `recording` and not while the target's Pause is acknowledged; its last reading
  holds through Saving. Between the Recorder's readings the page runs the time on from the last one, and because
  readings arrive after varying delays the shown time never steps back within a take.
- The run status slot takes `{ recordingMs }` and `{ saving: true }` besides `{ text, tone }`, so a capture names
  what is happening and the slot owns the look: the counter text, `Recording` with the time for screen readers and the
  tooltip, the shared recording red and equal-width digits. The chip's reserved width keeps the header centred.
- The Recorder writes its Logs line in the one place every end passes through, after the take is saved or fails, so
  each route reports the same reason and length that the saved clip holds.

## Risks / Trade-offs

An extension that wrote `{ text: 'Recording …', tone: 'recording' }` still works and keeps its own text; only the new
shapes get the counter look.
