## MODIFIED Requirements

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left, followed by the console tabs, with the maintenance chips and labels at its right end. More SHALL open a menu containing, only when needed, Restart, then a separator, a checkbox per console tab, and last Rebuild all, so Rebuild all stays in the same place as the list of tabs grows. An unavailable action SHALL be disabled with its reason. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu
