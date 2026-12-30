## MODIFIED Requirements

### Requirement: The shared data folder is a workspace setting

The panel SHALL retain the saved shared-folder configuration for legacy readers but SHALL NOT offer it as the setting for new Windows packages. App General SHALL instead expose the per-app domain.

#### Scenario: Name saved
- **WHEN** a workspace has a previously saved shared folder name and a new Windows package is built
- **THEN** the saved configuration remains unchanged and the new package uses its app's domain assignment
