## ADDED Requirements

### Requirement: A choice can offer what a several-of chose

A choice MAY declare `optionsFrom` naming a several-of sibling. Settings SHALL then offer only the values chosen in that sibling and the choice's options the sibling does not declare. Its default SHALL be such an option. A value the sibling no longer holds SHALL read as the default, and a change that drops it SHALL save the default with it.

#### Scenario: Two languages chosen
- **WHEN** Languages holds English and Russian and Spoken language follows it
- **THEN** Spoken language offers Detect automatically, English and Russian

#### Scenario: The chosen value is dropped
- **WHEN** Spoken language is Ukrainian and Ukrainian is removed from Languages
- **THEN** Spoken language shows and saves Detect automatically, and a running app reads Detect automatically

#### Scenario: Invalid declaration
- **WHEN** `optionsFrom` is on another kind, names itself, names a sibling that is not a several-of, or the default is an option that sibling declares
- **THEN** the library declaration is invalid
