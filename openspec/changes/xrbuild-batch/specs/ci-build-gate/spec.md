## ADDED Requirements

### Requirement: CI runs the shared sidebar regression with a browser

The public build job SHALL execute the shared sidebar regression with an installed browser, including on draft pull requests.

#### Scenario: Draft pull request

- **WHEN** the public build job runs on a draft pull request
- **THEN** the browser-enabled step exercises Apps, Plugins, Settings and Design against the shared sidebar geometry and interaction assertions
