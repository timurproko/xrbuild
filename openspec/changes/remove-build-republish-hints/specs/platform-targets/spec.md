## RENAMED Requirements

- FROM: `### Requirement: Headset Build explains settings updates`
- TO: `### Requirement: Headset Build preserves settings delivery`

## MODIFIED Requirements

### Requirement: Headset Build preserves settings delivery

Headset package settings SHALL retain their publication and Embedded behavior without displaying settings-update guidance in Build. Build SHALL retain the existing unpublished notice when the package opens a published page and the app is unpublished.

#### Scenario: Changed settings on an already published app
- **WHEN** the person changes a Headset input option, Run preset or controller binding after publishing and selects published mode
- **THEN** Build does not display a re-publishing hint and remains available under the existing live-publication guard
- **AND** building alone leaves the live page unchanged

#### Scenario: Publication updates an existing launcher
- **WHEN** the person re-publishes changed input settings or mappings at the same canonical route
- **THEN** the already installed launcher uses those published settings on its next page load without an APK rebuild solely for those settings

#### Scenario: Unrelated platforms
- **WHEN** the selected Build slot is not Headset
- **THEN** its publication and input behavior is unchanged and no settings re-publishing hint is shown

#### Scenario: Embedded settings change
- **WHEN** the person changes applicable settings and selects Embedded on Headset
- **THEN** Build does not display a settings-update hint and a rebuilt package is needed to apply them
