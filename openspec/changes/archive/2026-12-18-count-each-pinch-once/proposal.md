# Proposal

## Why

The pinch and grab edge counts let the Interactor and the pointer read every pinch, but three cases still misfire. A hand that returns after a loss with the same identity presses and clicks wherever it reappears. A pinch reconstructed during a seek's warm-up replays as a click. Two quick pinches between two render frames give one click, not two.

## What Changes

- A reader's first read of a hand starts from the hand's counts at that moment, so earlier pinches and grabs are history and only a pinch still held counts as a start.
- Pinches that opened and closed since a reader's previous frame each press once, over successive frames, and a pinch the reader could not press for is dropped.

## Capabilities

### Modified Capabilities

- `hand-input`: Readers of the edge counts treat edges they never saw start as history and press once for each completed pinch.
