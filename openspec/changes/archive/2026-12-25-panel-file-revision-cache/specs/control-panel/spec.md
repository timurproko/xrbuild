# Control-panel spec delta

## ADDED Requirements

### Requirement: Panel browser files are cached by revision

The panel SHALL serve its browser files under `/rev/<revision>/` with immutable caching, where the revision fingerprints the served files, and its documents SHALL name that path. HTML documents and `/api` routes SHALL stay `no-store`. A path of any other revision SHALL answer not found, never the current files.

#### Scenario: Section switch reuses files

- **WHEN** a person switches between panel sections and no served file changed
- **THEN** each page names the same revision path and the browser reuses its files without requests

#### Scenario: An edit is served at once

- **WHEN** a served file is edited, rebuilt or updated
- **THEN** the next document names a new revision path, the new bytes are served under it, and the previous revision path answers not found
