## Context

The skeleton layer stack has two places: the Smoothing place (any non-post-filter module) and the Constraints place (`core/constraints`). Smoothing runs in the correction stage on each capture; Constraints runs as the hand input's finalizer on each capture and again on each display sample, and it gives the joint rotations that the Joint axes view and `joint-frames-v1` mesh plugins read. The saved list was sorted Smoothing first.

## Decisions

- The run order is the order of the enabled layers in the saved list. The route no longer sorts: a new layer is appended, an edited layer or the layer it takes the place of keeps its index, and `PUT hands/correction` with `order` (every layer's `owner/id`, exactly once) rewrites only the order. Any other set of keys is refused with 409, as is an older revision.
- With Constraints first and both running, the ingress solves each capture with Constraints and hands the solved frame to the Smoothing stage, whose output is final. Constraints is then neither the finalizer nor applied to the display sample, and no joint rotations are given, because Smoothing moves the joints after Constraints solved them. With Constraints alone, or last, nothing changes.
- The shared `CorrectionBudget` is spent in run order, so the later layer is bypassed when the allowance runs out.
- A change of order while both layers run keeps both stages, resets them once and bumps the configuration generation, so tracked hands restart once.
- Hand mesh plugins keep reading the chain's final output and know nothing of the order.
- The Layers tab mounts the three sections inside two groups, Skeleton and Hand mesh; a group heading shows while one of its sections shows anything (CSS `:has()`). Skeleton roots are moved to follow the saved order after every read or save. A drag moves the cards at once and saves through the same serialized request queue as the cards' own edits; a refused save puts them back and shows a toast.
- Dragging uses pointer events with pointer capture on the grip, so mouse, pen and touch behave the same; the grip's Up and Down keys move a card one place. The grip shows only while two skeleton cards show.
- Collapsed cards are kept in `localStorage` under `xrb.handsLayersCollapsed` as layer keys, shared by the Hands page and every app's dialog. A collapsed card keeps its header, so its status, switch and remove stay in reach.
- Joint axes is offered while Constraints is the last enabled layer: the viewer comparison carries rotations only then.

## Risks

A person who drags Constraints first loses Joint axes and the `joint-frames-v1` frames for mesh plugins until Constraints is last again. This follows from Smoothing giving the final joints.
