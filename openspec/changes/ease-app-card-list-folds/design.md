## Context

The Builds and Live lists fold through the app card's collapsible section, whose chevron runs the panel's height animation with no card, so it eases the whole project column with its overflow hidden. The app card takes its new height in one frame and the cards below jump with it, while the column's clipped edge eases. The Runtime and App card folds already pass their own card to the same animation, which then eases that card so the cards below follow its edge.

## Goals / Non-Goals

- A Builds or Live fold eases the app card with the shared 220ms transition, its retargeting and its reduced-motion rule, as the Runtime and App folds do; redraws keep waiting until the fold's motion ends.
- Do not add motion code, change the lists' saved folds or change the Run, Build and Publish tab switch or the platform switch, which still ease the column.

## Decisions

- The collapsible section finds its card from its heading and hands it to the workflow card's height action, which passes it to the panel's height animation, the same call the Runtime and App folds make. Without a card the action keeps easing the column.
- The Build Embedded alignment requirement keeps its meaning and names the package mode dropdown, as the other Build requirements do.

## Risks / Trade-offs

While the card eases, its content is already at its new layout and the card clips it, exactly as on a tab switch or a Runtime fold. A redraw that arrives mid-fold still waits for the motion to end, so it never cuts the fold short.
