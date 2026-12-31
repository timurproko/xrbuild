## ADDED Requirements

### Requirement: Setup resources are checked by their content

The setup resources SHALL carry no branding exception and no byte pin. The build SHALL refuse a setup file that names the build tool, reaches an outside address, or, in the bundle, loads code, makes a network call or uses the panel's request transport, and SHALL refuse a bundle input outside the setup's own folders. Plugins SHALL NOT grant any relief, and author paths, secrets, unsafe entries and integrity failures SHALL remain blocking.

#### Scenario: Shipped resource names the build tool
- **WHEN** a setup resource holds a joined or short build-tool name
- **THEN** the build refuses it and the package gate refuses the same name in the shipped file

#### Scenario: Shipped resource reaches outside
- **WHEN** a setup resource holds an outside address, a stylesheet fetch, a network or code-loading call or the panel's `/api/` transport
- **THEN** the build refuses it

#### Scenario: Bundle reads an unrelated module
- **WHEN** the setup bundle imports a module outside the setup's own folders
- **THEN** the build refuses it

#### Scenario: Copied or altered resource
- **WHEN** a plugin copies a resource or reuses its proof for another destination or changed bytes
- **THEN** the proof is refused and the normal blocking gates apply

## REMOVED Requirements

### Requirement: First-party view identity relief is exact and non-visible

**Reason**: The relief admitted internal build-tool identifiers by exact reviewed bytes. The `ds-` rename left none to admit, and the byte pins conflicted across pull requests.

**Migration**: The resources pass the ordinary package gates and the content check in "Setup resources are checked by their content".
