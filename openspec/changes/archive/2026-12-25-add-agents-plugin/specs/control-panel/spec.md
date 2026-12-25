# Spec Delta

## MODIFIED Requirements

### Requirement: Collapsed Settings shows sections as tabs

The lower settings card in Run, Publish and Build SHALL show one applicable section at a time when collapsed. Tabs SHALL default to RUNTIME, MOUSE, HANDS, DEBUG, RENDER and AI where applicable. Expanded, the visible sections SHALL stack in tab order: the first tab labels the card, and each later tab labels its section. Only the chevron SHALL toggle collapse. A separate Application card SHALL follow in either view, without an Application tab or divider in the settings card.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible Runtime tab and reloads
- **THEN** browser-local order is restored in both views and Application remains below Runtime outside the drag sources and drop targets
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Expand with Hands first
- **WHEN** the person moves Hands above Runtime and expands the settings card
- **THEN** the card title is Hands, with no duplicate Hands heading above its fields, and Runtime has its own heading above its fields
- **AND** the Hands adjustment control remains available

#### Scenario: Expand after the leading section becomes unavailable
- **WHEN** the leading saved section is hidden and the person expands the settings card
- **THEN** the card title uses the first visible section's tab label, and later sections each keep their own heading

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Runtime and Application remain present and use the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Runtime and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the first and last visible tabs, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal
- **AND** the expanded Application controls remain in the page's ordinary focus order outside Runtime's tablist

#### Scenario: Reload with an obsolete selection
- **WHEN** compact Runtime opens with App or a former library or controller tab remembered
- **THEN** the first visible Runtime tab is selected and remembered instead, and Application remains visible below it

#### Scenario: AI tab
- **WHEN** an app's Settings card is shown
- **THEN** it has an AI tab with Allow AI off, a Provider choice that starts at Choose, a Model, Tokens per call and Calls per minute
- **AND** changes are saved on this PC and apply to the app's next AI call
