## ADDED Requirements

### Requirement: The mesh loading bar never goes back

The host SHALL report one mesh preparation value that only rises: its own runtime work fills a first share of the bar (unpacking and verifying an archive, verifying a reused copy, or making a private copy), and the processor's reports fill the rest. A report below the bar SHALL be ignored with its step; a report without a value SHALL keep the bar and take its step. The panel's own run SHALL apply the same guard.

#### Scenario: Processor reports fall back
- **WHEN** the processor reports 0.6 for models and then 0.2 for assets
- **THEN** the bar stays at the value for 0.6 with the step models

#### Scenario: First start from the archive
- **WHEN** a package starts its runtime from the archive for the first time
- **THEN** the bar fills its runtime share, then maps the processor's reports into the rest, never moving back
