## Context

The Runtime and App cards fold through one shared hook. Its fold runs the panel's height animation, which eases the whole project column with its overflow hidden, so the folding card takes its new height in one frame and the cards below jump with it. A tab switch eases the card itself through the same shared transition, so the cards below follow its edge.

## Goals / Non-Goals

- A fold eases the folding card with the shared 220ms transition, its retargeting and its reduced-motion rule, as a tab switch does.
- Redraws keep waiting until the fold's motion ends, as they do now.
- Do not add motion code, change the fold's saved state or change the platform switch, which still eases the column because it changes several cards at once.

## Decisions

- The fold hook finds its card from its tab strip and hands it to the panel's height animation, which eases that card instead of the column when given one. The column stays the default for callers that change more than one card.
- Build's Fullscreen requirement is rewritten to what Build shows on the default branch: General's Fullscreen is the Desktop Run value that the package starts with, and a packager that always runs fullscreen keeps doing so.
- A saving dropdown hides its chevron and centres the spinner where the chevron's centre is, with no extra padding, so every dropdown that shows the save spinner keeps its width. Its aria-busy state and a loading list's own label, such as Refreshing, stay as they are.

## Risks / Trade-offs

While a card eases, its content is already at its new layout and the card clips it, exactly as on a tab switch. A redraw that arrives mid-fold still waits for the motion to end, so it never cuts the fold short.
