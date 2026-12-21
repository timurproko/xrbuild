## MODIFIED Requirements

### Requirement: First tabs identify their cards

The General tabs of Runtime and Application SHALL be named Runtime and App, respectively. When either card is expanded, its title SHALL match its first visible ordered section, which SHALL have no duplicate heading. Later sections SHALL keep their headings.

#### Scenario: Folded Runtime
- **WHEN** the Runtime card is folded
- **THEN** its General section tab is named Runtime

#### Scenario: Folded Application
- **WHEN** the Application card is folded
- **THEN** its General section tab is named App

#### Scenario: Expanded first sections
- **WHEN** either card is expanded in its default order
- **THEN** its first section has no General subheading, and the Application card heading reads App

#### Scenario: Application sections reordered
- **WHEN** a person moves an Application section ahead of App and expands the card
- **THEN** the card heading names the first visible section, and the remaining sections follow in tab order with their own headings

#### Scenario: Application changes view
- **WHEN** the person switches Application between its section tabs and expanded heading
- **THEN** the first tab label and the expanded heading keep the same text origin

### Requirement: Display distinguishes loading from unavailability

The Display dropdown SHALL show a disabled Refreshing state while the selected app's saved choice, screen inventory or plugin-provider inventory is loading. It SHALL preserve a genuinely unavailable saved choice once loading finishes.

#### Scenario: Display inventory refresh
- **WHEN** the person refreshes the display inventory for an app with a saved display
- **THEN** Display is disabled and reads Refreshing until the inventory arrives, then shows the saved choice

#### Scenario: Provider discovery is delayed
- **WHEN** a connected saved display's provider inventory has not yet arrived
- **THEN** Display remains disabled and reads Refreshing until the inventory settles, then shows the connected display

## ADDED Requirements

### Requirement: Settings tab cursor reflects interaction

Runtime and Application section tabs SHALL show a pointing cursor outside a drag and a grabbing cursor while the tab is being dragged.

#### Scenario: Hover and drag a settings tab
- **WHEN** the person hovers a settings section tab and then drags it
- **THEN** the cursor is a pointing finger on hover and grabbing during the drag
