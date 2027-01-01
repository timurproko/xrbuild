## ADDED Requirements

### Requirement: Interrupted voice downloads continue

A voice model download that loses its connection SHALL retry a bounded number of times by itself, each retry continuing from the bytes already received when the host answers the asked range exactly. Every completed file SHALL still match its pinned size and SHA-256 before use. When the retries end, the Models row SHALL keep one short reason beside Download until the next press.

#### Scenario: The connection drops during a download
- **WHEN** the connection resets before or during a file's transfer
- **THEN** the download retries without a new press and continues from the bytes already received
- **AND** the Gemma Terms are not asked again

#### Scenario: The host answers the wrong range
- **WHEN** a retry's answer does not cover exactly the rest of the file
- **THEN** its bytes are not added to the partial file and the file starts again

#### Scenario: The retries end
- **WHEN** the last retry of a file fails
- **THEN** the Models row shows one short reason beside Download, also after a page reload, until the next press
- **AND** the next Download continues from the bytes kept

#### Scenario: A kept partial file is damaged or outdated
- **WHEN** a kept partial file no longer matches its record or the record names another pinned file
- **THEN** that file starts again from the beginning

#### Scenario: A download is cancelled
- **WHEN** a person presses Cancel, also while a retry waits
- **THEN** the download stops at once and keeps no partial file
