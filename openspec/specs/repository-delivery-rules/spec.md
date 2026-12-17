# repository-delivery-rules Specification

## Purpose

Defines what the core repository must put in place before adopting shared repository delivery policy.

## Requirements

### Requirement: Delivery caller forwards auto-merge events

The core delivery caller SHALL forward both pull request auto-merge state events to the shared workflow without changing existing permissions or check names.

#### Scenario: Auto-merge is armed or disarmed

- **WHEN** a pull request emits `auto_merge_enabled` or `auto_merge_disabled`
- **THEN** the delivery caller forwards the event to the existing shared workflow

### Requirement: Opt-in prerequisites

The repository SHALL adopt the policy only after the default-branch delivery caller forwards both auto-merge state events and the maintainer verifies that repository auto-merge is disabled.

#### Scenario: A prerequisite is absent

- **WHEN** either event is missing on the default branch, or repository auto-merge is enabled or unverified
- **THEN** the policy opt-in remains blocked
