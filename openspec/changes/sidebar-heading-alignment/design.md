# Design

## Context

The shared sidebar list draws each section heading as a label whose text had a side margin equal to the cards' inner padding, 12 pixels. That put the heading text level with the text inside a plain item card, but not with the card's edge. Hands draws its layer group headings with no margin, so they start at the cards' left edge.

## Goals / Non-Goals

Start every sidebar list section heading at its cards' left edge, as Hands does, without moving cards, gaps or item content. Changing the Hands sidebar, the heading typography or the list's outer spacing is not part of this change.

## Decisions

- The label text drops its side margin. The heading's right edge now also reaches the cards' right edge, so a long heading is cut off at the same edge as the cards.
- The custom property that set that margin and still sets the cards' inner padding is renamed from `--xrb-sidebar-list-label-inset` to `--xrb-sidebar-list-item-inset`, because it no longer insets the label.
- The inline section name field already widens to the left of a label that has no inset of its own, so the name's text stays where the heading drew it. The field now reaches a few pixels left of the cards, inside the list's own padding, and is not clipped.

## Risks / Trade-offs

- The unfinished `xrbuild-batch` change still describes section labels inset to the cards' content edge in its control-panel delta. That wording no longer matches the product and needs correcting before that change is finalized.

## Migration Plan

No saved data or settings change. Reverting restores the previous inset.
