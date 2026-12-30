## MODIFIED Requirements

### Requirement: Embed option per platform

Every selectable package platform SHALL offer a content choice defaulting to Embedded. On Build, every platform with that choice SHALL use the same pill Select as Run's Cable control, with Embedded first and Published second. Embedded SHALL include the built app and run it locally. Published SHALL open the app's published address and SHALL refuse Build before a job starts when no published address exists.

#### Scenario: Default package
- **WHEN** an app is packaged without changing Embedded
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app
- **WHEN** Published is selected and the app has no published address
- **THEN** Build shows a publication notice with a Publish button and does not start a package job

#### Scenario: Headset Build content choice
- **WHEN** the person opens the Headset Build content dropdown
- **THEN** it lists Embedded, then Published, and selects Embedded when no choice is saved
- **AND** a previously saved checked or unchecked choice displays as Embedded or Published respectively without a migration

#### Scenario: Desktop and Station Build content choice
- **WHEN** the person opens the Build content dropdown on Desktop or Station
- **THEN** it lists Embedded, then Published, and selects Embedded when no choice is saved
- **AND** a previously saved checked or unchecked choice displays as Embedded or Published respectively without a migration

#### Scenario: Each platform keeps its own choice
- **WHEN** the person chooses Published on one platform and then selects another platform
- **THEN** the other platform shows its own saved choice, and returning shows Published unchanged
