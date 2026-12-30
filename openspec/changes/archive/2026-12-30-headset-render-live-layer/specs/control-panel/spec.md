## ADDED Requirements

### Requirement: Headset Render changes the running app

While a Headset app runs, its Render tab SHALL keep Anti-aliasing, Render scale and Foveation enabled, and each change SHALL apply to that run only and SHALL NOT be saved. Foveation SHALL change at once. A changed Anti-aliasing or Render scale SHALL disable only that control and show Refreshing until the headset reports a layer drawn with the new value, the run ends, or 10 seconds pass.

#### Scenario: The controls during a run
- **WHEN** a Headset app runs
- **THEN** Anti-aliasing and Render scale are enabled and their tooltips say they change the running app

#### Scenario: A Render scale picked during a run
- **WHEN** the person picks Render scale 150% while a Headset app runs
- **THEN** the running app reads 150%, Render scale shows Refreshing and is disabled, Anti-aliasing stays enabled, and nothing is saved

#### Scenario: The headset reports the new layer
- **WHEN** the headset reports a layer drawn with the picked value
- **THEN** the control shows that value and is enabled again

#### Scenario: No report arrives
- **WHEN** no report with the picked value arrives within 10 seconds, as with an app built with an older runtime
- **THEN** the control shows the picked value and is enabled again
