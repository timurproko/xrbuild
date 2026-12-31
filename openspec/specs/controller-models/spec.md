# controller-models Specification

## Purpose

Realistic controller models in headset sessions: which apps carry them, how they are vendored, staged and loaded
offline, how a tracked controller is matched to a model, and how the model moves and hides.

## Requirements

### Requirement: Headset apps choose how controllers are drawn

A headset app SHALL have `headset.controllerModels` (`realistic`, `simple` or `off`; unset means `realistic`) and `headset.controllerRay` (boolean; unset means true, and it applies only with `realistic`). The panel SHALL set them through Pointer's Controller switch and Ray pointer's Mode, only for headset apps. Headset builds SHALL stamp both resolved values into the page, and the runtime SHALL offer no way to change them in the session.

#### Scenario: Default is realistic
- **WHEN** a headset app without the fields is packaged
- **THEN** its page carries `controllerModels: "realistic"` and `controllerRay: true`

#### Scenario: Invalid value is refused
- **WHEN** an app manifest sets `headset.controllerModels` to a value other than the three, or `headset.controllerRay` to a value that is not a boolean
- **THEN** manifest validation fails with that field's path

#### Scenario: Host apps do not show the setting
- **WHEN** the Build tab of an app whose target is not the headset is shown
- **THEN** no Controller switch appears

#### Scenario: Page without a stamp draws no model
- **WHEN** a page has no stamped controller-model value and a headset session starts
- **THEN** the runtime uses `simple` and requests no model file

#### Scenario: Model without its ray
- **WHEN** a page carries `controllerModels: "realistic"` and `controllerRay: false`
- **THEN** the runtime draws each controller's model and no beam

### Requirement: Headset builds carry the vendored models unmodified

The chosen profiles and their licence SHALL be the vendored package `controller-profiles`. A headset package or
publication with `realistic` SHALL contain them in `xr-controllers/`, staged through `stageVendored` with its notice
and a manifest; other values and host builds SHALL contain none. No install, build or run step SHALL download them.

#### Scenario: Vendored package verifies
- **WHEN** `pnpm vendored verify --upstream controller-profiles` runs
- **THEN** every file of the package equals its entry in the pinned upstream archive

#### Scenario: Realistic headset package contains the models
- **WHEN** a headset app with `realistic` is packaged or published
- **THEN** its built app holds `xr-controllers/manifest.json`, the notice, the licence and every vendored profile file with its manifest hash

#### Scenario: Host build carries no models
- **WHEN** an app whose target is not the headset is packaged, also with a `headset` object in its manifest
- **THEN** its output contains no `xr-controllers/` folder

#### Scenario: Simple and off carry no models
- **WHEN** a headset app with `simple` or `off` is packaged
- **THEN** its output contains no `xr-controllers/` folder

### Requirement: Models load only from the app's own files

The runtime SHALL load controller models only from the app's own `xr-controllers/` folder, relative to the page,
and SHALL NOT contain or request any CDN or other remote model address. It SHALL load nothing before a tracked
controller appears in a realistic session. A failed load SHALL leave that controller with the simple ray.

#### Scenario: Offline Embed package
- **WHEN** a realistic headset package runs from its local asset origin without network
- **THEN** each supported controller shows its model, loaded from files inside the package

#### Scenario: No remote address in the output
- **WHEN** a realistic headset build's output is scanned
- **THEN** it contains no CDN host and no request for a remote profile list

#### Scenario: Missing manifest falls back
- **WHEN** `xr-controllers/manifest.json` cannot be read in a realistic session
- **THEN** one runtime warning is logged and every controller keeps the simple ray

### Requirement: Each controller resolves to a staged profile or the ray

For each tracked controller the runtime SHALL walk its WebXR profile list in order and use the first profile that
is staged and has a model for its hand. If that model fails to load it SHALL try that profile's staged fallbacks,
then the rest of the list. With no match the controller SHALL keep the simple ray.

#### Scenario: Device id is staged
- **WHEN** a controller reports a staged profile id first
- **THEN** that profile's model for its hand is used

#### Scenario: Newer device falls back to a staged profile
- **WHEN** a controller reports an unstaged id followed by a staged id
- **THEN** the staged profile's model is used

#### Scenario: Unknown controller keeps the ray
- **WHEN** no id in a controller's profile list is staged, or only generic ids are listed
- **THEN** no model is shown and the simple ray and cursor remain

#### Scenario: Failed model tries the profile's fallback
- **WHEN** the first matching profile's model fails to load and its own fallback list names another staged profile
- **THEN** that other profile's model is used

### Requirement: Models follow the controller and animate its inputs

A shown model SHALL sit at the controller's grip pose each frame, move its buttons, trigger, squeeze and thumbstick
from the gamepad values through the profile's visual responses, take no UI input, and hide while a hand of
their own side is drawn, while its controller has no pose, and when the setting is not `realistic`. A held
controller's hand is not drawn, so its model shows.

#### Scenario: Trigger moves on the model
- **WHEN** a controller's trigger value goes from 0 to 1
- **THEN** the model's trigger node moves from its minimum to its maximum transform

#### Scenario: Thumbstick tilts on the model
- **WHEN** a controller's thumbstick axes change
- **THEN** the model's thumbstick node follows them

#### Scenario: A hand hides only its own side's model
- **WHEN** a controller is put down during a session and the hand of its side is drawn
- **THEN** the controller model of that side hides, the other side's model stays shown, and the hidden one shows again when that hand is no longer drawn

#### Scenario: A held controller shows its model
- **WHEN** both inputs are on and a person holds a controller while the headset keeps tracking the hand around it
- **THEN** the controller's model is drawn and that hand is not

#### Scenario: Off hides model and line
- **WHEN** a headset app with `off` runs and a controller points at a Button
- **THEN** no model and no ray line are drawn, the hit cursor shows, and the trigger still clicks the Button

#### Scenario: Model never takes UI input
- **WHEN** a controller's ray passes through another controller's model to a Button
- **THEN** the Button is the hit target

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

### Requirement: Controller models switch at runtime

A page with Controllers on SHALL create its controller models, and SHALL request their files only when Realistic is first in effect. Changing the Controller switch or Ray pointer's Controllers choice during a run SHALL show or hide the models and the beam at once.

#### Scenario: Realistic chosen during a run
- **WHEN** the Controller switch turns on while a Headset Run plays
- **THEN** the models load and show in each hand

#### Scenario: Ray removed during a run
- **WHEN** Controllers leaves Ray pointer's Mode while a Headset Run plays with the Controller switch on
- **THEN** the beam hides and the models stay
