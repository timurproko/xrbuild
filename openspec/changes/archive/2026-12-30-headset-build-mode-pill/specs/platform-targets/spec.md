## MODIFIED Requirements

### Requirement: Embed option per platform

Every selectable package platform SHALL offer a content choice defaulting to Embedded. On Headset Build it SHALL use the same pill Select as Run's Cable control, with Embedded first and Published second. Embedded SHALL include the built app and run it locally. Published (unchecked on checkbox platforms) SHALL open the app's published address and SHALL refuse Build before a job starts when no published address exists.

#### Scenario: Default package
- **WHEN** an app is packaged without changing Embedded
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Published is selected on Headset or Embedded is unchecked on a checkbox platform, and the app has no published address
- **THEN** Build shows a publication notice with a Publish button and does not start a package job

#### Scenario: Headset Build content choice
- **WHEN** the person opens the Headset Build content dropdown
- **THEN** it lists Embedded, then Published, and selects Embedded when no choice is saved
- **AND** a previously saved checked or unchecked choice displays as Embedded or Published respectively without a migration
