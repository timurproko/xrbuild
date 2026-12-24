## ADDED Requirements

### Requirement: A manifest list folds runtime settings under Advanced

A plugin manifest MAY carry a top-level `advancedSettings` list of its runtime setting keys. Each listed setting SHALL fold under the collapsed Advanced at the end of its own section exactly as a runtime setting with `advanced: true` does, and the per-setting flag SHALL keep working. A list that is not distinct keys, or names a key that is not one of the plugin's runtime settings, SHALL refuse the manifest.

#### Scenario: A listed field folds beside a flagged one
- **WHEN** a plugin lists its calibration path in `advancedSettings`, flags its interaction area `advanced: true`, and declares both among its Tracking fields before its Cameras section
- **THEN** its card shows Tracking's other fields, then one closed Advanced disclosure holding both fields, then the Cameras heading

#### Scenario: A list names a panel setting
- **WHEN** a plugin's `advancedSettings` names one of its panel settings, or a key it does not declare
- **THEN** reading its manifest fails with an error naming that key
