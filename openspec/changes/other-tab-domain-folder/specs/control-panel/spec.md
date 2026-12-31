## MODIFIED Requirements

### Requirement: The shared data folder is a workspace setting

The panel SHALL retain the saved shared-folder configuration for legacy readers but SHALL NOT offer it as the setting for new Windows packages. The Other tab of the Desktop Runtime block SHALL instead expose the Domain, and App General SHALL NOT.

#### Scenario: Name saved
- **WHEN** a workspace has a previously saved shared folder name and a new Windows package is built
- **THEN** the saved configuration remains unchanged and the new package uses the domain its admitted Run values give, else its app's domain assignment
