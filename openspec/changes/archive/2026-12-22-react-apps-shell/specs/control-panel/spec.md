## ADDED Requirements

### Requirement: React Apps shell

The Apps page shell SHALL use React components for its sidebar, header docks, menus and dialogs while preserving existing DOM contracts and user-facing behavior. Imperative extension slots SHALL remain available.

#### Scenario: Project loading fails initially
- **WHEN** the first project list request fails
- **THEN** the sidebar shows the error and a Retry action that reloads the project list

#### Scenario: Project list is available
- **WHEN** the project list loads
- **THEN** the sidebar retains its existing sections, search, archive, reorder and editing interactions

#### Scenario: Extensions mount
- **WHEN** an existing panel extension mounts in its slot
- **THEN** its DOM mount contract remains available
