## ADDED Requirements

### Requirement: Render saves no choice equal to what a field inherits

While no app runs, picking a value for Ambient Occlusion, Anti-aliasing, Render scale, Eye width, Resolution or Type that equals the value the field shows without its saved choice SHALL remove that field's saved choice instead of saving the value. That value SHALL come from the saved Quality preset when one is saved, else from the app's own choice, its `renderingDefaults` or the panel's default.

#### Scenario: Returning a field to the app's value

- **GIVEN** an app whose `renderingDefaults` give Ambient Occlusion Half and whose `app.json` chooses FXAA, with Off saved for both, while no app runs
- **WHEN** a person picks Half for Ambient Occlusion and FXAA for Anti-aliasing
- **THEN** the app's saved Render values hold neither field, and neither list offers Default

#### Scenario: Returning a field to the saved preset's value

- **GIVEN** High is saved with FXAA chosen over its MSAA 2x, while no app runs
- **WHEN** a person picks MSAA 2x
- **THEN** the saved Render values hold only the High preset, and Quality shows High

#### Scenario: Every Render field follows the same rule

- **WHEN** a person picks Render scale, Eye width, Resolution or Type at the value its preset or app gives, while no app runs
- **THEN** nothing is saved for that field

#### Scenario: A value the app does not give is saved

- **GIVEN** an app that gives no Anti-aliasing value while it is not running, with FXAA saved
- **WHEN** a person picks Off
- **THEN** Off is saved, and Default clears it
