## MODIFIED Requirements

### Requirement: Background rebuilds are quiet and switchable

A missing desktop prerequisite SHALL skip the native step in the background without a message. A needed panel restart SHALL use the quiet restart, at most once in two minutes. A setting SHALL turn background rebuilds off, and any node:test process, managed or plain, SHALL default to off; a plain node:test process SHALL NOT read the person's saved setting.

#### Scenario: No desktop toolchain
- **WHEN** the native piece is stale and the build tool is missing
- **THEN** no job and no message appear; a person's own Build still reports it

#### Scenario: Setting off
- **WHEN** the setting is off
- **THEN** no background job starts

#### Scenario: Plain node:test run
- **WHEN** a test file runs under plain `node --test` with the person's saved setting on
- **THEN** no background job starts unless `XRB_BACKGROUND_REBUILD=on` is set
