## MODIFIED Requirements

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left, followed by the console tabs, with the maintenance chips and labels at its right end. More SHALL open a menu containing, only when needed, Restart, then a separator, a checkbox per console tab, and last Rebuild all, so Rebuild all stays in the same place as the list of tabs grows. An unavailable action SHALL be disabled with its reason. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place; Restart is offered inside it or the highest-priority needed Rebuild or Update label appears at the bar's right end

#### Scenario: Sides of the bar
- **WHEN** a page shows the status bar with Rebuild needed
- **THEN** it reads More, Jobs, Logs, Debug and any contributed tab from the left, and Rebuild ends at the standard right page inset
