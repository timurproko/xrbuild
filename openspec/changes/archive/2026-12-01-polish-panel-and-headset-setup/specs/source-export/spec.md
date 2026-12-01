## ADDED Requirements

### Requirement: Source payload omits tests

Source payloads SHALL leave out test folders, test and spec files and the READMEs of bundled dependencies, which are not needed to run or rebuild the app. The app's own README SHALL remain as README.app.md.

#### Scenario: App with tests and a vendored package

- **WHEN** an app with a test folder and a vendored package README is exported or embedded
- **THEN** neither file is in the payload and the app README is delivered as README.app.md
