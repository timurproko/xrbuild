## ADDED Requirements

### Requirement: Apps Hands preset shows live provider status
The Apps Hands preset pill SHALL show green Running when the app’s current hand provider reports running and grey Ready when the preset is ready but its provider is idle. It SHALL update without a reload and retain existing prerequisite, starting, preparing, unavailable, and error feedback.

#### Scenario: Skeleton-only run starts tracking
- **GIVEN** the app’s available preset has no active mesh layer and its pill is Ready
- **WHEN** the current app run reports that its hand provider is running
- **THEN** the pill shows green Running without requiring mesh delivery, detected hands, or a plugin version chip

#### Scenario: Provider stops
- **WHEN** the live provider stops or its owning run ends
- **THEN** the preset pill stops reporting Running without reloading and shows grey Ready if the preset is otherwise ready

#### Scenario: No matching provider evidence
- **WHEN** the app is running without a live provider report, or a live report belongs to another app or preset
- **THEN** that run or report alone does not turn the pill green

#### Scenario: Existing diagnostic feedback
- **WHEN** the preset has an existing prerequisite, starting, preparing, unavailable, or error state
- **THEN** the pill retains that state and its existing hint rather than masking it with Running
