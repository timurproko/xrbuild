## MODIFIED Requirements

### Requirement: Display distinguishes loading from unavailability

The Display dropdown SHALL show a disabled Refreshing state while the selected app's saved choice, screen inventory or plugin-provider inventory is loading, and while a saved display provider is missing only from plugins read during a Rebuild or Update. It SHALL preserve a genuinely unavailable saved choice once loading finishes, without choosing or saving another.

#### Scenario: Display inventory refresh
- **WHEN** the person refreshes the display inventory for an app with a saved display
- **THEN** Display is disabled and reads Refreshing until the inventory arrives, then shows the saved choice

#### Scenario: Provider discovery is delayed
- **WHEN** a connected saved display's provider inventory has not yet arrived
- **THEN** Display remains disabled and reads Refreshing until the inventory settles, then shows the connected display

#### Scenario: Provider missing while plugins rebuild
- **WHEN** plugins rebuild and the saved display provider is missing from the plugin list read meanwhile
- **THEN** Output is disabled and reads Refreshing, and Start does not call the provider not available
- **AND** once the rebuild has ended and the plugins are read again, Output shows the saved provider, or its name followed by (not available) when it is still missing

## ADDED Requirements

### Requirement: Input keeps a saved Hands while plugins rebuild

When the plugin facts read while a Rebuild or Update ran would hide a saved Hands choice from Input, Input SHALL keep Hands checked, disabled and reading Refreshing until the plugins are read again after the rebuild. The saved choice SHALL NOT change meanwhile.

#### Scenario: Hand availability read during a rebuild
- **WHEN** plugins rebuild and the hand availability read meanwhile says Hands does not run on the app's platform
- **THEN** Input keeps Hands checked, is disabled and reads Refreshing, and once the plugins are read after the rebuild it lists Hands again or leaves it out where it really cannot run
