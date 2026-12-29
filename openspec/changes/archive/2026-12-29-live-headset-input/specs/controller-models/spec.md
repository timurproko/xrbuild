## MODIFIED Requirements

### Requirement: Controller-enabled Headset Run serves the verified models

Every Headset Run SHALL stage the verified controller models in run-owned temporary storage and serve them at the page base under `xr-controllers/` in built and dev modes, regardless of the saved Input and controller-model selection, because Input can turn Controllers on while it plays. Stop or a failed start SHALL remove that storage. No run SHALL write the files into the app project.

#### Scenario: Built headset run serves a model
- **WHEN** a Headset Run starts in built mode, even with Controllers off
- **THEN** the page can fetch the controller manifest and its listed model files from its own base URL

#### Scenario: Dev headset run serves a model
- **WHEN** a Headset Run starts in dev mode, even with Controllers off, including with a prewarmed worker
- **THEN** the page can fetch the controller manifest and its listed model files from its own base URL

#### Scenario: Missing staged asset is not an HTML fallback
- **WHEN** a headset page requests a missing file under `xr-controllers/`
- **THEN** the server returns a not-found response rather than the app HTML

#### Scenario: Run stops
- **WHEN** the headset run stops or its startup fails
- **THEN** its staged controller files are removed without modifying the project
