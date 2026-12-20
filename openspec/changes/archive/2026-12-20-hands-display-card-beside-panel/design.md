# Design

## Context

The Display card is absolutely placed at the view's bottom-right corner. In fullscreen the open side panel is absolutely placed below the top-right buttons at the same right gap, as tall as its content up to the screen's height. CSS alone cannot tell whether the panel's content height reaches the card, because the two boxes are siblings in different containers and their heights change with the selected tab, expanded layer cards, the card's fold and the screen.

## Goals / Non-Goals

Keep the Display card visible and usable beside a tall side panel in fullscreen, and keep its corner otherwise. Changing the panel's own size or position, the card's content, or the layout outside fullscreen is not part of this change.

## Decisions

- The Hands shell watches the view, the side panel and the card with one ResizeObserver, and also re-evaluates when the panel is shown or hidden.
- The card moves when the panel's bottom plus the gap would pass the top of the card's corner place. That place is worked out from the view's bottom and the card's height, never from where the card is now, so moving the card cannot flip the result and the card cannot oscillate.
- The moved card keeps its bottom line and sits left of the panel with the same gap the panel keeps from the screen edge, which is the gap the card already keeps from the view's edges.
- The rule is the overlap, not an exact full-height check: a panel that ends just above the card's top would still cover part of it.
- The move is a cut, not an animation; during the panel's short height transition the card follows on the frame the panel reaches it.

## Risks / Trade-offs

- On a very narrow fullscreen window the card beside a wide panel may not fit inside the view → fullscreen views are screen-sized in practice; the panel already caps its own width there.

## Migration Plan

No saved data or settings change. Reverting restores the previous placement.
