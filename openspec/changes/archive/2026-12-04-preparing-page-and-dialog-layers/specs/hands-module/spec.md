## ADDED Requirements

### Requirement: Apps Hands dialog edits layers like the Hands page

The Hands dialog on the Apps page SHALL offer a Layers tab that is the same layer editor as the Hands page's Layers tab: one Add layer picker listing filters and hand meshes, a card per added layer with its settings, switch and remove control, and an empty note when no layer is added. Its changes SHALL apply to the app's preset, or to the running copy while the app runs, and save as they do on the Hands page.

#### Scenario: Preset without layers
- **WHEN** the dialog's Layers tab is opened for a preset that has no layer
- **THEN** it shows the Add layer picker and the note that there are no layers yet

#### Scenario: Layer added in the dialog
- **WHEN** a filter or hand mesh is picked from Add layer in the dialog
- **THEN** its card appears, the choice is saved to that preset, and the Hands page shows the same layer for it

#### Scenario: Layer removed in the dialog
- **WHEN** a layer's remove control is used in the dialog
- **THEN** the card goes away, the removal is saved, and the dialog's Display row no longer offers that layer
