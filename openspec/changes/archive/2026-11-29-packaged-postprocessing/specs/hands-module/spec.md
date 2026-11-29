# Spec Delta

## MODIFIED Requirements

### Requirement: Next-run selection and context notice
The selector SHALL save only post-processing selection/settings under common revision discipline, independently of source and adjustment drafts. Hands sessions and managed desktop runs SHALL follow committed configuration, with next-run guidance for older consumers. Offline packages SHALL freeze the committed selection; browser previews and web builds SHALL remain excluded. Stage ordering and bypass controls SHALL remain absent.

#### Scenario: Save independently
- **WHEN** the person saves the mesh selection while source or adjustment drafts are dirty
- **THEN** those drafts remain unsaved, the running skeleton source is unchanged, and only supported post-processing delivery is attempted

#### Scenario: Context limitation
- **WHEN** the section is displayed
- **THEN** its context information identifies Hands live sessions, desktop apps run from this panel and offline packages as supported, and browser previews and published web builds as excluded
