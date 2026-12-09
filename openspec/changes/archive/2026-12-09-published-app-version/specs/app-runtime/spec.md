## ADDED Requirements

### Requirement: A published page reports its release version

Publication with a version SHALL stamp that version into the published page, and `getAppVersion()` SHALL return it on that page in a plain browser. Inside the native host `getAppVersion()` SHALL return the host info's `appVersion`. `getHostInfo()` SHALL stay null outside the host. An invalid or missing version SHALL give no version.

#### Scenario: Published release
- **WHEN** a release published as 0.1.1 is opened from its public address in a plain browser
- **THEN** `getAppVersion()` is `0.1.1` and `getHostInfo()` is null

#### Scenario: Older release activated
- **WHEN** 0.1.0 and then 0.1.1 are published and 0.1.0 is activated again
- **THEN** the live page's `getAppVersion()` is `0.1.0`

#### Scenario: Inside the native host
- **WHEN** a page carrying a stamped version runs in the native host whose host info gives `appVersion` 0.1.7
- **THEN** `getAppVersion()` is `0.1.7` and the page runs hosted exactly as before

#### Scenario: No version
- **WHEN** a page has no stamped version or an invalid one and no host
- **THEN** `getAppVersion()` is undefined
