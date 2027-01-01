## ADDED Requirements

### Requirement: Headset Debug Tests share temporary Render defaults

Debug Tests SHALL start headset apps with Render scale 200% and Anti-aliasing On from one shared default. A Render scale or Anti-aliasing comparison MAY use its own values instead. The defaults SHALL apply only to the disposable test app, never to the selected app's saved settings or to Browser or Desktop runs.

#### Scenario: An ordinary headset test starts its app

- **GIVEN** the selected app has saved Render scale 100%, Anti-aliasing Off and a Foveation choice
- **WHEN** a Debug Test that does not compare Render scale or Anti-aliasing prepares a headset launch or a headset package
- **THEN** it uses Render scale 200% and Anti-aliasing On, keeps the selected Foveation choice and leaves other settings alone

#### Scenario: A Render comparison starts a step by itself

- **WHEN** a Headset Render variants step is selected alone or starts during All steps
- **THEN** it uses its own startup Render values and live changes, including the existing Foveation comparison, without applying the shared headset defaults

#### Scenario: A headset test ends

- **WHEN** a headset test completes, fails or is stopped
- **THEN** the selected app retains the Render choices it had before the test and a later normal launch uses the app's saved choices

#### Scenario: A test runs on Browser or Desktop

- **WHEN** a Debug Test starts an app on Browser or Desktop, including the Browser step of WebXR Hands recording
- **THEN** the headset Render defaults do not change that launch's settings
