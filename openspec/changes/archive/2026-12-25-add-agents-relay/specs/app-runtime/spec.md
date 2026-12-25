# Spec Delta

## ADDED Requirements

### Requirement: Packaged apps and published pages use AI through the relay

A build of an app with Allow AI on SHALL carry the relay address and app id, and `ai.available()`, `ai.chat()` and `ai.image()` SHALL then reach the relay with signed calls from a device key that cannot be exported. A build with no relay SHALL answer false with a reason.

#### Scenario: Waiting device
- **WHEN** a published page's device has not been allowed
- **THEN** `ai.available()` answers false and shows the code to match
