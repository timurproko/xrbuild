## ADDED Requirements

### Requirement: Headset preparation failures identify their cause

An unknown headset preparation failure SHALL show a short line naming the failed step, the first sentence of its reason without local paths, and how to find details.

#### Scenario: Headset package build fails
- **WHEN** a headset package preparation job fails for an otherwise unknown reason
- **THEN** the test window names the package build and its first reason sentence and points to the log

#### Scenario: No reason is available
- **WHEN** headset preparation fails without a reason
- **THEN** the window retains its generic step failure message
