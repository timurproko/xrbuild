## MODIFIED Requirements

### Requirement: Rate widgets stay in the header

On Apps and Hands, the header's frame-rate and hand-tracking widgets SHALL stay visible beside the run control when nothing runs, reading a dash instead of disappearing, so the header keeps one layout. Both SHALL read in fps, the render widget with a screen icon and the tracking widget with the hand icon, in the unit's muted grey.

#### Scenario: Nothing running
- **WHEN** no app or Hands session runs
- **THEN** the header still shows the render and tracking fps widgets, each with its icon, and a dash

### Requirement: Shared idle header-rate widgets

Apps and Hands SHALL use one shared header-rate widget and shared styling. Idle render and tracking fps values SHALL use the Apps en dash with identical corresponding chip dimensions, padding, gap and font properties. Hands SHALL not depend on viewer readiness to mount it. Live precision, thresholds, tooltips and rate visibility SHALL retain their existing semantics. Pages without header rates SHALL not gain them.

#### Scenario: Idle Apps and Hands
- **WHEN** both pages are idle under the same viewport and theme
- **THEN** their corresponding render and tracking chips, both in fps with their icons, have exactly equal computed styling and sizes, identical value markup and U+2013 placeholders

#### Scenario: Live rates update
- **WHEN** current rates change without changing the displayed rate set
- **THEN** values update in the existing chip nodes without resetting hover or replacing the dock

#### Scenario: Other core page headers
- **WHEN** Debug, Cameras, Plugins, Settings or Design opens
- **THEN** it retains its current header without adding an fps or Hz dock

### Requirement: Run rates show once the run has started

The header render and tracking fps meters SHALL read – while no app runs and SHALL stay – when a run starts until the app has drawn frames steadily for one second, never showing the previous run's or warm-up values. Tracking fps SHALL also wait for hand tracking to run; failed hand states SHALL still show at once.

#### Scenario: Starting an app
- **WHEN** an app starts after a previous run and first reports warm-up rates
- **THEN** both meters read – until it has drawn steadily for a second, then show its current rates
