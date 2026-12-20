# Proposal

## Why

Smoothing and Constraints now run together, but always Smoothing first. A person cannot choose which one applies first, and with several layer cards open the Layers tab grows long, with no way to hide the controls of one card while working on another.

## What Changes

- The skeleton layers run in the order the preset lists them. With Constraints first, Constraints solves each capture and Smoothing works on the solved joints and gives the final ones. The shared 2 ms allowance stays; the later layer is the one bypassed when it runs out.
- The correction route keeps the saved order: a new layer joins at the end, an edited or replaced layer keeps its place, and a reorder request naming every layer saves a new order.
- Layers tab, on the Hands page and in the Apps Hands dialog: cards sit under a Skeleton or a Hand mesh heading, and each card is named by its layer alone, so SOMA hand mesh reads SOMA. Skeleton cards are dragged by a grip, or moved with the grip's arrow keys, to set the run order. Every card collapses to its header, and the state is remembered per layer. The status chip comes before Install.
- Display: Joint axes is offered only while Constraints is the last enabled layer, because only then are its joint frames the final ones.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: layers run in the listed order.
- `hand-postprocessing`: the saved order is the run order, and a reorder request changes it.
- `hands-module`: Layers tab headings, card names, chip order, reordering and collapsing; Joint axes follows the last layer.

## Impact

Preset files keep their format (version 2). A preset saved before this change lists Smoothing before Constraints, so it keeps running as before. Hand mesh plugins still read only the final skeleton output, whichever layer gives it.
