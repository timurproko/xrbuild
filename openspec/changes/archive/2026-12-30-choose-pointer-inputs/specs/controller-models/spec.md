## MODIFIED Requirements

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

### Requirement: Controller models switch at runtime

A page with Controllers on SHALL create its controller models, and SHALL request their files only when Realistic is first in effect. Changing the Controller switch or Ray pointer's Controllers choice during a run SHALL show or hide the models and the beam at once.

#### Scenario: Realistic chosen during a run
- **WHEN** the Controller switch turns on while a Headset Run plays
- **THEN** the models load and show in each hand

#### Scenario: Ray removed during a run
- **WHEN** Controllers leaves Ray pointer's Mode while a Headset Run plays with the Controller switch on
- **THEN** the beam hides and the models stay
