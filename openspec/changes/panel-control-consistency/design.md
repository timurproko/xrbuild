## Context

The Runtime and App cards fold through one shared hook. Its fold runs the panel's height animation, which eases the whole project column with its overflow hidden, so the folding card takes its new height in one frame and the cards below jump with it. A tab switch eases the card itself through the same shared transition, so the cards below follow its edge.

The shared dropdown places its open list at the trigger's left edge, or right edge for end-aligned dropdowns, then clamps it into the window. A list wider than the room to the window's edge ends up between the trigger's edges, and nothing keeps it inside the card the trigger sits in.

An input or dropdown in a field is the field control height token tall (`--ds-select-h`); segmented buttons have their own 36 pixel minimum. The app card's toolbar box beside the Platform tabs also uses 36 pixels, bottom aligned, so the package mode pill centres on a 36 pixel box.

While the panel reloads, controls that send to it are marked aria-disabled, so their tooltip still shows on hover. The header run button's grey and its hover guard only match `:disabled`, so a waiting Play keeps its blue icon and both the run button's and the shared button's hover and press fills.

## Goals / Non-Goals

- A fold eases the folding card with the shared 220ms transition, its retargeting and its reduced-motion rule, as a tab switch does; redraws keep waiting until the fold's motion ends.
- Do not add motion code, change the fold's saved state or change the platform switch, which still eases the column because it changes several cards at once.
- The list lines up with exactly one of the trigger's edges whenever either fits, counting the card or panel people see around the trigger as well as the window; its width, vertical placement and one-line options do not change.
- A labeled row is one height whatever control it holds, from existing tokens, in the shared styles rather than per tab.
- A waiting run button looks and answers like a disabled one and keeps its tooltip; an enabled one is unchanged.

## Decisions

- The fold hook finds its card from its tab strip and hands it to the panel's height animation, which eases that card instead of the column when given one. The column stays the default for callers that change more than one card.
- Build's Fullscreen requirement is rewritten to what Build shows on the default branch: General's Fullscreen is the Desktop Run value that the package starts with, and a packager that always runs fullscreen keeps doing so.
- A saving dropdown hides its chevron and centres the spinner where the chevron's centre is, with no extra padding, so every dropdown that shows the save spinner keeps its width. Its aria-busy state and a loading list's own label, such as Refreshing, stay as they are.
- The list placement tries the preferred edge, then the other, inside the nearest card, sidebar panel or dialog clipped to the window margin; then the same two inside the window alone; only then the existing window clamp. The card or panel is found with the same selectors the tab height motion uses for a card, plus dialogs.
- Segmented buttons inside a `label` or `.ds-field-label` take `--ds-select-h` as their minimum height, as the number slider row already does; segmented controls outside a field keep 36 pixels. The app card's toolbar box takes the same token so what sits beside the tabs centres on them.
- The run button's grey, default cursor and hover guard match `[aria-disabled="true"]` as well as `:disabled`; an aria-disabled run button's hover and press put back its resting fill, since the shared button hover rule only skips `:disabled`.

## Risks / Trade-offs

While a card eases, its content is already at its new layout and the card clips it, exactly as on a tab switch. A redraw that arrives mid-fold still waits for the motion to end, so it never cuts the fold short.

A list wider than its card but narrower than the window lines up with the trigger inside the window rather than the card, since no edge alignment can keep it inside the card.

A segmented button's minimum height comes from a `calc` that Chrome rounds down to its 1/64 pixel layout step while an input's line height rounds up, so a row of tabs can be one such step shorter than a row of fields, far below a screen pixel.
