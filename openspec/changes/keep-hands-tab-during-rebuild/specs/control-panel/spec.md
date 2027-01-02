## MODIFIED Requirements

### Requirement: Input keeps a saved Hands while plugins rebuild

When the plugin facts read while a Rebuild or Update ran would hide a saved Hands choice that the plugins read before the rebuild listed, Input SHALL keep Hands checked, disabled and reading Refreshing until the plugins are read again after the rebuild. A Hands hidden before the rebuild too SHALL stay hidden, with Input enabled. The saved choice SHALL NOT change meanwhile.

#### Scenario: Hand availability read during a rebuild
- **WHEN** plugins rebuild and the hand availability read meanwhile says Hands does not run on the app's platform
- **THEN** Input keeps Hands checked, is disabled and reads Refreshing, and once the plugins are read after the rebuild it lists Hands again or leaves it out where it really cannot run

#### Scenario: Hands hidden before the rebuild
- **WHEN** plugins rebuild for a Browser app with Hand input saved whose tracker runs natively only
- **THEN** Input keeps listing Mouse and Keyboard without Hands, enabled, during and after the rebuild

## ADDED Requirements

### Requirement: The Hands tab stays as it was while plugins rebuild

While a Rebuild or Update runs, and until the plugins are read again after it, the Apps page SHALL show or leave out an app's Hands tab as the plugins read before the rebuild decided, even when the hand availability read meanwhile lacks the tracker being rebuilt. The tab's controls SHALL stay as they were unless their own data is missing.

#### Scenario: Desktop app during a rebuild
- **WHEN** plugins rebuild and the hand availability read meanwhile lacks a Desktop app's tracker
- **THEN** the Hands tab stays where it was, with its preset menu as before

#### Scenario: Browser app with a native-only tracker during a rebuild
- **WHEN** plugins rebuild for a Browser app with Hand input saved whose tracker runs natively only
- **THEN** no Hands tab appears during or after the rebuild

### Requirement: The Hands preset status reads Refreshing while plugins rebuild

When the Hands preset status read while a Rebuild or Update ran finds the preset's hand mesh plugin missing (Unavailable or Prerequisite), the Hands tab SHALL show the status as Refreshing, in a neutral tone, unless the status read before the rebuild said the same. The status SHALL be read again as soon as the rebuild ends, and then show what that read says.

#### Scenario: Hand mesh plugin rebuilt
- **WHEN** plugins rebuild and the preset status read meanwhile cannot find the preset's hand mesh program
- **THEN** the status reads Refreshing, never Unavailable, and once the rebuild ends it reads Ready again, or Unavailable where the plugin is really gone
