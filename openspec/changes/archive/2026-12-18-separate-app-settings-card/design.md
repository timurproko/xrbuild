# Design

## Context

`ui/pages/app.js` currently builds tabs from the lower form's section nodes. Compact mode hides every unselected section. The same form also routes validation, idle edits and live overrides to the Run project, which can differ from the Build target.

## Goals / Non-Goals

Keep one owner for lower-form edits and two independent, labelled cards. Do not introduce a second collapse preference, alter preset contents or change the shared tab component.

## Decisions

- Wrap sibling Settings and App cards in the existing lower form. Scope tab discovery, ordering, collapse and status dots to the Settings card. Keep its header actions as non-submit buttons. Unlike visually detaching a tab panel with CSS, this removes App from tab semantics and the drag order. Unlike a second form, this retains the current event and error paths.
- Build the App card once from the same Run project and effective features as Settings. Replace both together on redraw and update direct-child selectors for presets, controller mounting and layout. The App heading labels the card, not a tab panel. Keep its existing empty message.
- Use the existing missing-tab fallback in `settingsTabSelection` for stale App, library and controller selections. Keep the Run-to-General migration and saved platform tab order. Do not reset valid preferences.

## Risks / Trade-offs

- A wrapper could break card spacing or tab-height animation → use the existing card gap and measure the Settings card alone; check compact and expanded layouts in a disposable panel.
- Form or project scope errors could lose edits on Publish or Build → exercise saves, live rollback, read-only locks and controller input transitions on the affected surfaces.

## Migration Plan

No project data changes. The first draw repairs an obsolete browser selection. Reverting the UI restores the pinned tab and keeps a valid platform selection.
