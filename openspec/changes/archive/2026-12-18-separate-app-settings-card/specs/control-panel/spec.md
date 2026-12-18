## MODIFIED Requirements

### Requirement: Collapsed Settings shows sections as tabs

Collapsed Settings SHALL show one applicable section at a time. The reorderable tabs SHALL default to GENERAL, MOUSE, HANDS, DEBUG and RENDER where applicable. Expanded Settings SHALL stack the same visible sections in the same order. Only the chevron SHALL toggle collapse. A separate App card SHALL follow Settings in either view, without an App tab or tab divider.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible Settings tab and reloads
- **THEN** browser-local order is restored in both views and App remains below Settings outside the drag sources and drop targets
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Settings and App remain present and use the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Settings and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the first and last visible tabs, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal
- **AND** the App controls remain in the page's ordinary focus order outside the tablist

#### Scenario: Reload with an obsolete selection
- **WHEN** compact Settings opens with App or a former library or controller tab remembered
- **THEN** the first visible Settings tab is selected and remembered instead, and App remains visible below it
