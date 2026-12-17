# Hands module delta

## ADDED Requirements

### Requirement: Applicable app settings keep the Hands preset dropdown

When Hands applies, Settings SHALL expose the existing Hands preset dropdown on Run, Publish and Build. It SHALL reference the standalone workspace library by stable ID, retain its existing applicable status and run lock, and SHALL NOT copy profile parameters into a Run preset or add inline editing.

#### Scenario: Choose a Hands preset
- **WHEN** an idle app on a compatible platform selects a named Hands preset
- **THEN** the list follows the Hands library order, the working settings update their reference and the source Hands preset is not changed

#### Scenario: Run or unsupported platform
- **WHEN** the app runs with a Hands preset or switches to a platform for which its Hands configuration does not apply
- **THEN** the dropdown is locked for the running owner or absent on the unsupported platform, respectively
- **AND** standalone Hands preset management and session ownership do not change
