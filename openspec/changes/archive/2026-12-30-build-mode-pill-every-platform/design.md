## Context

Build stores one package mode per app and platform as `plugins.<platform>.embed`: absent means Embedded, `"false"` means Published. Headset shows it in the design-system pill Select; Desktop and Station still show an Embedded checkbox pill. Unticked on Desktop builds a host package with no app copy that opens the published address, and on Station the staging opens the app content from its published address; both refuse Build before publication. That is what Published means on Headset, so one label fits all three.

The app card's tab strip opted out of the shared tab handler, and its own redraw eased only the column below the card, so the card snapped while the column grew.

## Goals / Non-Goals

- One dropdown, in the same place, size and style, on every platform with a choice; same labels, order, default and saved values.
- The app card follows the shared 220ms tab height transition, its rapid-switch retargeting and its reduced-motion rule.
- Do not add a package mode, migration, schema field, collapse control or new motion code.

## Decisions

- Render the existing `PackageModeSelect` whenever packaging offers a choice, and drop the platform check and the Embedded toggle. Map Embedded to the true path and Published to the false path through the same save action, which keeps queuing a choice made during a platform save.
- Remove the tab strip's opt-out so the shared handler measures and eases the card on pointer and keyboard switches. The surface redraw keeps drawing synchronously and no longer animates the column itself, so one transition runs.
- Retarget readers of the checkbox to a shared test helper that opens the dropdown and picks a mode; the checked-toggle hover rule moves to Dev server, which is still a toggle pill.

## Risks / Trade-offs

Choosing a mode on Desktop and Station takes an extra click, but both modes are named. The dropdown and the motion reuse shared behavior rather than adding a second implementation. Easing the card instead of the column means the column below moves with the card, as it does under the Runtime card's tabs.
