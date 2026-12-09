## ADDED Requirements

### Requirement: Vendored third-party files are exempt by exact path and hash

The name guard SHALL skip the content check of a tracked file only when its path equals an entry of
`tools/name-guard/vendored.json` and its bytes match that entry's SHA-256. Its path SHALL still be checked. Changed
bytes SHALL be checked normally, a stale entry SHALL fail the check, and editor-hook writes SHALL get no exception.

#### Scenario: Listed unmodified file passes
- **WHEN** `check` or `check --staged` runs and a listed file holds a banned word with bytes matching its hash
- **THEN** that file's contents are not reported

#### Scenario: Edited vendored file is reported
- **WHEN** a listed file's bytes are changed so its SHA-256 no longer matches the entry
- **THEN** a banned word in it is reported like in any other file

#### Scenario: Path is still checked
- **WHEN** a listed file's path contains a banned name
- **THEN** the path is reported

#### Scenario: Stale entry fails
- **WHEN** an entry's path is not tracked or no tracked file matches its hash
- **THEN** `check` fails naming the stale entry

#### Scenario: Editor hook gets no exception
- **WHEN** an editor write puts the banned text into a listed path
- **THEN** the hook refuses it
