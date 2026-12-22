## ADDED Requirements

### Requirement: Apps choose Eye width in Render

Render SHALL show Eye width (Full or Panel) after Render scale for non-Headset apps. It SHALL be saved with the app's other Render choices, accepted in Run presets, carried into packaged apps as `app-eye-width`, applied live during a run and stored as an override only while it differs from Full. The Low, Medium and High presets SHALL leave it alone.

#### Scenario: Eye width is saved like the other Render choices

- **WHEN** a person picks Panel while no app runs
- **THEN** the app's Render values hold `eyeWidth: panel`, and picking Full again stores nothing

#### Scenario: Eye width applies live

- **GIVEN** a running app
- **WHEN** a person picks Panel
- **THEN** that run draws at Panel, nothing is saved, and Default returns to the app's own value

#### Scenario: A display that squeezes keeps both choices

- **GIVEN** a run that reports a page eye of 3840 pixels shown at 1920, or no run at all
- **WHEN** a person opens Eye width
- **THEN** it offers Full and Panel

#### Scenario: A display that does not squeeze shows one value

- **GIVEN** a run that reports a page eye as wide as the shown eye
- **WHEN** Render is shown
- **THEN** Eye width shows Full and cannot be changed

#### Scenario: Reports and edits are checked

- **WHEN** a run reports an eye width with a missing, zero or extra field, or an edit names a mode other than Full or Panel
- **THEN** the panel refuses it
