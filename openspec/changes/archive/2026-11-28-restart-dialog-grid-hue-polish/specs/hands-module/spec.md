# Spec Delta

## ADDED Requirements

### Requirement: Viewer grid opacity default

The Setup Grid opacity SHALL default to 0.1 when the person has not stored one; a stored value SHALL be kept.

#### Scenario: Grid opacity default
- **WHEN** the Hands page opens with no stored grid opacity
- **THEN** Setup shows Grid 0.1 and the viewer draws the grid at that opacity
