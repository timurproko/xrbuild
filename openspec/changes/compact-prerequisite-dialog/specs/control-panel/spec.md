# Spec Delta

## ADDED Requirements

### Requirement: Consistent progress dialog section spacing

Shared progress dialogs SHALL separate header, visible details and actions with one design-system spacing token resolving to about 16px, without additive margins between sections. Rebuild and job progress SHALL retain their fixed-height streaming logs and existing actions. Header icons SHALL remain aligned with their title and status text in both themes.

#### Scenario: Shared template consumers
- **WHEN** prerequisite setup, Rebuild or job progress displays its header, details and actions
- **THEN** adjacent visible sections use the same gap without extra whitespace contributed by child margins
- **AND** Rebuild and job progress retain their existing fixed-height streaming output and action semantics

### Requirement: Compact prerequisite details

Prerequisite dialogs SHALL use a shared compact-details presentation whose log fits short content within a bounded height and scrolls longer content. Copy SHALL remain available at the log's top right. Light and dark themes and narrow viewports SHALL preserve readable content and reachable controls without horizontal dialog overflow.

#### Scenario: Short and long details
- **WHEN** prerequisite details contain a short message or many long lines
- **THEN** the block fits content between its compact minimum and maximum, scrolling excess output instead of creating a tall empty area or expanding without bounds
- **AND** Copy remains visible and uses the existing copy behavior

#### Scenario: Narrow viewport in either theme
- **WHEN** a prerequisite dialog shows long paths or output in a narrow light or dark window
- **THEN** content wraps or scrolls within its bounds and no action is pushed outside the dialog
