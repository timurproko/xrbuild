## ADDED Requirements

### Requirement: The Hands page reuses the shared parts

The Hands page SHALL draw its swatches, Retry and Use saved blocks, number rows with sliders, switches and tab strips with the shared `Swatch`, `Recovery`, `NumberSlider`, `Switch` and `Tabs`, and a layer picker or editor SHALL be the same component in the Hands page and the Apps Hands dialog.

#### Scenario: A failed save on the Hands page

- **WHEN** an adjustment fails to save
- **THEN** the Retry block is the shared `Recovery`, with Use saved shown only after a conflict
