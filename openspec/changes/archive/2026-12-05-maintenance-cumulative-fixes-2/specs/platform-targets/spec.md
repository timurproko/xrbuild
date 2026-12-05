## MODIFIED Requirements

### Requirement: Embed option per platform

Every package platform SHALL offer an Embed setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address, and Build SHALL be refused before a job starts while the app has no published address.

#### Scenario: Default package

- **WHEN** an app is packaged for any platform without changing Embed
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app

- **WHEN** Embed is unchecked and the app has no published address
- **THEN** Build is disabled and its tooltip says to publish the app first or check Embedded, with no error shown
