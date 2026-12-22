# core-delivery-policy Specification

## Purpose

Defines the core repository's selections in the shared delivery policy and when they take effect.

## Requirements

### Requirement: Accepted core delivery policy

The core repository SHALL use the shared version 1 policy with own-file agent commits in authorized live folders, recorded plan approval before implementation, and separate pull requests for small changes. It SHALL NOT select app default folders or catalog project skills.

#### Scenario: An accepted core manifest resolves

- **WHEN** the delivery CLI resolves accepted policy from the verified default-branch commit after adoption
- **THEN** it reports that source commit, live agent commits enabled, plan review recorded-approval, and small changes set to separate, with empty default folders and skills

#### Scenario: The core manifest is only on a draft branch

- **WHEN** the proposed manifest exists only on a topic branch and the accepted default-branch snapshot has no manifest
- **THEN** accepted policy remains the shared defaults, and the proposed manifest grants no exception to its own pull request
