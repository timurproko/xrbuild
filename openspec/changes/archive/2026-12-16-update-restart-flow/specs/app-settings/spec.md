## MODIFIED Requirements

### Requirement: Apps declare typed settings without running code

An app SHALL be able to declare an ordered list of settings in its manifest. Each setting SHALL have a unique stable ID, display label, type and valid default. Supported types SHALL be an enum with labelled choices, a boolean toggle, a finite number with minimum, maximum and step, and single-line text with optional maximum length and HTTP(S) URL format. Discovery SHALL validate declarations without executing app code.

#### Scenario: Settings for different purposes

- **WHEN** an app declares a palette choice, a sound toggle and a volume range
- **THEN** discovery exposes their labels, types, defaults and valid values in declaration order

#### Scenario: Invalid manifest data

- **WHEN** a manifest contains duplicate IDs, invalid defaults, malformed constraints or saved values outside its declaration
- **THEN** the panel reports the offending fields through manifest validation and does not expose unchecked controls or values

## ADDED Requirements

### Requirement: Text settings commit and travel as strings

The App section SHALL display a labelled single-line input for each text setting and commit changed text on blur or Enter. Text SHALL remain a string, obey the declared constraints and fit the bounded settings payload. It SHALL use the same idle save, launch, deployment and run-scoped live paths as other settings.

#### Scenario: Ordinary text

- **WHEN** text includes spaces, punctuation or non-ASCII characters and remains within the limits
- **THEN** the input displays and commits the exact text without interpreting it as markup or coercing it to another type; unformatted text can be empty

#### Scenario: Commit only on blur or Enter

- **WHEN** the person types in the App input, then leaves it or presses Enter
- **THEN** typing sends no change, and the commit sends only one valid changed value without submitting unrelated fields

#### Scenario: URL and length constraints

- **WHEN** a URL setting receives an absolute HTTP or HTTPS URL within both limits
- **THEN** the exact string is accepted without loading the URL
- **WHEN** a declaration or edit supplies an invalid length, an unsupported format, a relative or non-HTTP(S) URL, or exceeds the effective settings payload limit
- **THEN** it is rejected with a field error or actionable size explanation and the last valid value remains authoritative

#### Scenario: Text from saved value to live override

- **WHEN** a person saves valid text while idle, launches the app, and then changes the text during that authorized run
- **THEN** the app reads the saved text at startup and receives the changed string through its normal setting subscription without a restart; Stop restores the saved text
- **AND** the app can update its own UI from that subscription without the panel interpreting the text

#### Scenario: Text delivered for offline use

- **WHEN** an app with saved text is packaged with embedded content or published
- **THEN** its delivered page reads the saved string from the deployment stamp without treating its contents as script
