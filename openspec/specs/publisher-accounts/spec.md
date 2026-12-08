# publisher-accounts Specification

## Purpose

Generic publisher capabilities for destinations that publish as the person using the panel: an optional account with sign-in and sign-out, an optional installable prerequisite, their Settings and Publish tab presentation, and plugin-supplied choice fields in plugin configuration.

## Requirements

### Requirement: Publishers may declare an account

A publisher MAY declare an `account` capability with `status`, `signIn` and `signOut`. Discovery SHALL reject a publisher whose declared account capability is incomplete and SHALL leave publishers without one unchanged. The panel SHALL run sign-in and sign-out as jobs and SHALL NOT store a credential or token.

#### Scenario: Complete account capability
- **WHEN** a publisher declares status, sign in and sign out
- **THEN** it is discovered and its account state is available to the panel

#### Scenario: Incomplete account capability
- **WHEN** a publisher declares an account without sign out
- **THEN** discovery reports the problem and that publisher is unavailable

#### Scenario: Publisher without an account
- **WHEN** a publisher declares no account capability
- **THEN** it behaves exactly as before and no account controls appear for it

### Requirement: Publishers may declare an installable prerequisite

A publisher MAY declare setup status and a setup action. While setup is required, its plugin Settings page SHALL show the existing Install action and Prerequisite chip, and the publisher SHALL appear as not configured. Install SHALL run as a background job with the shared progress dialog and SHALL succeed only when a new status check reports ready. Opening or refreshing SHALL install nothing.

#### Scenario: Prerequisite missing
- **WHEN** a publisher reports that setup is required
- **THEN** its Settings page shows Install with the Prerequisite chip and the Publish tab shows it as not configured

#### Scenario: Install job ends without the prerequisite
- **WHEN** the setup action exits successfully but status still reports setup required
- **THEN** the job fails, its log is kept and Install stays available

#### Scenario: Setup blocked
- **WHEN** a publisher reports setup as blocked
- **THEN** Settings shows the reason and offers no Install action

### Requirement: Account controls live in plugin Settings

The Settings page of a plugin whose publisher declares an account SHALL show one account row with the signed-in name and Sign out, or Sign in when signed out, or the reported problem when unavailable. Sign in SHALL show the existing progress dialog. After an account job ends the panel SHALL re-read the publisher without a restart.

#### Scenario: Signing in from Settings
- **WHEN** a signed-out user chooses Sign in and completes the provider login
- **THEN** the row shows the account name and the publisher is re-read as signed in

#### Scenario: Sign-in cancelled
- **WHEN** the user cancels the progress dialog
- **THEN** the job ends, the row stays signed out and nothing else changes

#### Scenario: Account tool unavailable
- **WHEN** the publisher reports its account as unavailable
- **THEN** the row shows the reported problem and offers no Sign in

### Requirement: A signed-out publisher adds no Publish tab controls

A publisher that cannot publish because it is signed out or incomplete SHALL appear on the Publish tab only through the existing not-configured result block with its Configure link, and Publish SHALL stay disabled. That block SHALL use a warning outline; failure results SHALL use an error outline; both SHALL use the normal text colour.

#### Scenario: Signed-out publisher selected
- **WHEN** the user selects a signed-out publisher
- **THEN** the tab shows the not-configured block with a warning outline and a Configure link, and Publish is disabled

#### Scenario: Publish failure
- **WHEN** a publish job fails
- **THEN** the result block has an error outline and normal-colour text

#### Scenario: Signed-in and configured publisher
- **WHEN** the user selects a signed-in, configured publisher
- **THEN** the tab shows the same fields and actions as for any other publisher

### Requirement: Publisher dropdown marks a destination needing attention

The Publisher dropdown SHALL keep its ok mark for a destination where the app is live and SHALL show the warning mark for a destination that is not configured, signed out or deployed but unreachable. A ready destination where the app is not published SHALL have no mark.

#### Scenario: Signed-out destination in the list
- **WHEN** the dropdown lists a signed-out destination
- **THEN** that option shows the warning mark

#### Scenario: Ready destination without this app
- **WHEN** the dropdown lists a configured destination where the app is not published
- **THEN** that option shows no mark

### Requirement: Plugin config supports plugin-supplied choices

Plugin config MAY declare a `choice` field, optionally depending on other fields. The panel SHALL request its options from the plugin when the field is shown and when a dependency changes, SHALL validate and cap them before display, and SHALL render them with the shared dropdown. A saved value that is no longer offered SHALL stay selected and be flagged.

#### Scenario: Dependent choice
- **WHEN** the user changes a field another choice depends on
- **THEN** the dependent choice reloads its options and clears a value that is no longer offered

#### Scenario: Options cannot be loaded
- **WHEN** the plugin reports a problem instead of options
- **THEN** the field shows that problem as its hint and stays empty

#### Scenario: Malformed options
- **WHEN** the plugin returns options that fail validation
- **THEN** none are shown and the problem is reported
