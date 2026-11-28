# Spec Delta

## ADDED Requirements

### Requirement: Project header gear menu

The project header SHALL show a gear icon on the right that opens a menu with Export and Open JSON. Open JSON SHALL keep the previous manifest action. Export SHALL run as a background job and open the output folder when it succeeds.

#### Scenario: Export from the header
- **WHEN** an app is selected and the person chooses Export in the gear menu
- **THEN** an export job starts, its log is shown, and the output folder opens on success
