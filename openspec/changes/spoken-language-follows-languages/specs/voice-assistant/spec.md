## ADDED Requirements

### Requirement: Spoken language offers the chosen languages

Spoken language SHALL offer Detect automatically and only the languages chosen under Languages, following a Languages change at once. A saved Spoken language that is not chosen SHALL read as Detect automatically.

#### Scenario: Two languages chosen
- **WHEN** English and Russian are chosen under Languages
- **THEN** Spoken language offers Detect automatically, English and Russian

#### Scenario: An older saved value
- **WHEN** an app.json saves Ukrainian as Spoken language while Languages holds English and Russian
- **THEN** it opens without an error and Voice Assistant listens with Detect automatically
