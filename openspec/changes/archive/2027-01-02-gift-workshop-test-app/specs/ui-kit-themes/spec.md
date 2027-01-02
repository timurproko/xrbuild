# Spec delta

## ADDED Requirements

### Requirement: Small controls stay tidy in a layout

A Switch whose title is above it SHALL say only On or Off in its status, and a Label with no text SHALL take no more room than its empty canvas. A StepBar's React props SHALL accept `lockAtEnd`.

#### Scenario: A switch under a title above
- **WHEN** a Switch with its title above is drawn narrow
- **THEN** its status does not overlap its title
