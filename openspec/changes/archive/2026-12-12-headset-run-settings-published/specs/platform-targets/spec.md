## ADDED Requirements

### Requirement: Headset publication uses the selected Run choice

Publishing or updating an app for its selected Headset Build slot SHALL stamp the effective saved Run preset or checked Custom values and the app's resolved LEFT/RIGHT controller mappings into the actual published page. Switching to Publish SHALL NOT substitute another platform's input settings. Realistic controller models SHALL include their required same-origin assets.

#### Scenario: Custom values survive the Publish platform switch
- **WHEN** the person chooses Hands, Controllers, Controller models and Hand ray in Headset Build and publishes after switching to Publish
- **THEN** the published page declares those exact normalized values even though the app's current Run platform is not Headset
- **AND** opening that page applies them at runtime without fetching panel settings

#### Scenario: Selected saved Run preset
- **WHEN** a Headset Run preset is selected for Build and the app is published or updated
- **THEN** the server resolves that preset through its checked platform declaration and stamps its effective values, not the current non-Headset platform's values
- **AND** declaration-owned preset equivalence matches the Run menu, including omitted versus explicit defaults, without changing its lifecycle, record format or other platforms' behavior

#### Scenario: Missing or unavailable preset
- **WHEN** a selected Headset Run preset has disappeared or its declaration is unavailable
- **THEN** a missing preset uses the supplied checked Custom snapshot with a notice, or is refused when none is supplied, and an unavailable declaration cannot apply unchecked settings

#### Scenario: Resolved controller bindings
- **WHEN** the app's mapping preset or Custom bindings are changed for either controller and the app is published
- **THEN** the published page contains both controllers' resolved bindings and the mapping identity and revision, including edits that retain the same mapping ID

#### Scenario: Realistic controller assets
- **WHEN** Controllers is enabled with Realistic models at publication
- **THEN** the published output includes the required model files, manifest, licence and notice at the runtime's same-origin paths
- **AND** Off or Simple ray does not add those model assets

### Requirement: Headset Build explains publication-owned input settings

Headset Build SHALL show one existing-style help line stating that changing its input settings or controller mappings requires re-publishing and that rebuilding the launcher alone does not apply them. This SHALL NOT introduce freshness detection, an extra publication state, automatic publishing or another Publish settings card.

#### Scenario: Changed settings on an already published app
- **WHEN** the person changes a Headset input option, Run preset or controller binding after publishing
- **THEN** Build explains that the settings require re-publishing while remaining available under the existing live-publication guard
- **AND** building alone leaves the live page unchanged

#### Scenario: Publication updates an existing launcher
- **WHEN** the person re-publishes changed input settings or mappings at the same canonical route
- **THEN** the already installed launcher uses those published settings on its next page load without an APK rebuild solely for those settings

#### Scenario: Unrelated platforms
- **WHEN** the selected Build slot is not Headset
- **THEN** its publication and input behavior is unchanged and no Headset re-publish hint is shown
