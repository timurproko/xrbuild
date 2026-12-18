# Design

## Context

Hand input keeps cumulative pinch and grab counts per hand identity, including after the hand is lost. Each reader drops its cursor when the hand goes missing and a seek clears the Interactor's memory, so the next cursor started at zero and read every earlier pinch as new. Both readers only tested whether the start count was above zero, so two pinches in one interval merged into one press.

## Goals / Non-Goals

Make a reader's view of a hand independent of what happened before it first saw the hand, and press once per completed pinch. No change to hand input's counting, the correction engine or its settings, and no change when each frame sees at most one change.

## Decisions

- The cursor baselines its first read at the hand's current counts, minus the one start that a held pinch or grab still represents. Counting stays cumulative in hand input, which keeps the correction stage and the recorded source unaffected.
- The cursor exposes the completed pinches among the starts it returned. A reader carries them into its next frame only while it can act on them: the pointer while it is down or has just pressed for one, the Interactor while the hand holds a target or has just engaged one. Otherwise they are dropped.
- A pinch still held is read through the hand's pinching flag, so it is never also counted as a queued press.

## Risks / Trade-offs

Two quick pinches become two clicks on consecutive frames, so the second click arrives one frame late. A pinch that starts and ends before the reader first sees the hand is not a click.
