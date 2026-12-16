## Purpose

Defines the core repository's selections in the shared delivery policy and the prerequisites for adopting them.

## ADDED Requirements

### Requirement: Core repository delivery policy

The core repository SHALL use the shared version 1 policy with own-file agent commits in authorized live folders and batching for eligible independent small changes. It SHALL NOT select app default folders or catalog project skills.

#### Scenario: An accepted core manifest resolves

- **WHEN** the delivery CLI resolves accepted policy from the verified default-branch commit after adoption
- **THEN** it reports live agent commits enabled and small changes set to batch, with empty default folders and skills

#### Scenario: An opt-in is still on a draft branch

- **WHEN** the proposed manifest exists only on a topic branch and the accepted default-branch snapshot has no manifest
- **THEN** policy resolution still reports the shared defaults, and the proposed manifest grants no exception to its own pull request

### Requirement: Opt-in prerequisites

The repository SHALL adopt the policy only after the default-branch delivery caller forwards both auto-merge state events and the maintainer verifies that repository auto-merge is disabled.

#### Scenario: A prerequisite is absent

- **WHEN** either event is missing on the default branch, or repository auto-merge is enabled or unverified
- **THEN** the opt-in is blocked
