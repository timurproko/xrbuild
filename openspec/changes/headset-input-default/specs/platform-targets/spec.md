## ADDED Requirements

### Requirement: Headset input settings

An app SHALL carry a headset setting for Hands and Controllers, both on when unset, shown as checkboxes in the headset Build tab. Headset packages and publications of headset apps SHALL stamp both values into the page for the runtime. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no headset setting is built
- **THEN** the Build tab shows Hands and Controllers checked and the page declares both inputs on

#### Scenario: Controllers turned off
- **WHEN** the author unchecks Controllers for a headset app
- **THEN** the app's headset setting stores controllers off and the next headset build declares controllers off

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no headset input declaration
