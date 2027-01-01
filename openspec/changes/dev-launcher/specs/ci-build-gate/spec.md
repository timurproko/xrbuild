## ADDED Requirements

### Requirement: The Dev launcher is built only where its test runs

CI SHALL compile `native/dev-launcher` only for a control-panel group or named-files dispatch that runs `dev-launcher.test.ts`, and nightly bisect SHALL build it when the commit under test has it. The test SHALL read the launcher's sources so that a native-only change selects it.

#### Scenario: A launcher-only change
- **WHEN** a pull request changes only `native/dev-launcher/main.cpp`
- **THEN** the planner selects `dev-launcher.test.ts` and its group builds the launcher
