## ADDED Requirements

### Requirement: Source payload omits agent scratch

Source payloads SHALL leave out `.artifacts` folders at any depth, which hold agent and tool scratch such as proof builds, captures, browser profiles and logs. A file under `.artifacts` that changes while an export stages the source SHALL NOT fail the export.

#### Scenario: An agent rewrites its proof during an export

- **WHEN** a file under the app's `.artifacts` folder changes while the export stages the source
- **THEN** the export finishes, and neither the staged tree nor the ZIP contains `.artifacts`
