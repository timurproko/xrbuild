## ADDED Requirements

### Requirement: Packages ship only the host's locale

A package SHALL ship only the browser locale the native host sets and that locale's gendered variants, never the other locale files. The shipped locale SHALL match the host's locale setting.

#### Scenario: Station install of many versions
- **WHEN** a station agent installs several versions of an app by linking identical files to one cached copy
- **THEN** each version adds three links for the gendered placeholder instead of 165, so installs stay below the Windows link limit

#### Scenario: Host locale changes
- **WHEN** the native host's locale setting differs from the locale packages ship
- **THEN** the test suite fails until both name the same locale
