## ADDED Requirements

### Requirement: Verified vendored files are exempt from name checks

The name guard SHALL skip path and content checks of a file in a package folder `third_party/<id>/` only when the
file is listed in its package manifest with matching size and SHA-256. Every other tracked path and content,
including `third_party/README.md`, SHALL be checked as before, and the guard SHALL keep no per-file exception list.

#### Scenario: Verified file with an external name passes
- **WHEN** `check` or `check --staged` runs and a listed, matching vendored file holds a banned name in its path or contents
- **THEN** that file is not reported

#### Scenario: Banned name outside the area is still reported
- **WHEN** a file outside the package folders, or `third_party/README.md`, holds a banned name
- **THEN** the file is reported

### Requirement: Unverified vendored files fail the name guard

The guard SHALL fail when a file in `third_party/` other than its README is unlisted, outside `vendored.json` and
`files/`, differs in size or hash, belongs to a package without a valid manifest or listed licence file, exceeds a
size limit, is a link, or when a package folder name or manifest `id` holds a banned name.

#### Scenario: Unlisted file fails
- **WHEN** a tracked file under a package's `files/` is not in its manifest
- **THEN** `check` fails naming the file

#### Scenario: Changed bytes fail
- **WHEN** a listed file's SHA-256 or size no longer matches its manifest
- **THEN** `check` fails naming the file

#### Scenario: Missing licence fails
- **WHEN** a package's manifest has no licence file or the licence file is not listed
- **THEN** `check` fails naming the package

#### Scenario: Our own file in the area fails
- **WHEN** a tracked file sits in a package folder outside `vendored.json` and `files/`, or directly in `third_party/` other than its README
- **THEN** `check` fails naming the file

#### Scenario: Banned name in the package id fails
- **WHEN** a manifest `id` or package folder name holds a banned name
- **THEN** `check` reports it

### Requirement: The editor hook refuses hand writes into package folders

The editor hook SHALL refuse every write or edit of a path under `third_party/<id>/`, whatever its content.

#### Scenario: Hand edit refused
- **WHEN** an editor write targets a file under a package folder in `third_party/`
- **THEN** the hook refuses it and names the vendored tool as the only writer

### Requirement: The public-history audit applies the same verification

The audit SHALL exempt a blob or path in a package folder only when the manifest in the same commit tree verifies
it, and SHALL report every unverified area file; everything else SHALL be audited as before.

#### Scenario: Verified vendored blob passes the audit
- **WHEN** an audited commit holds a verified vendored file containing a banned name
- **THEN** the audit reports no finding for it

#### Scenario: Unverified vendored blob is reported
- **WHEN** an audited commit holds a file under the area that its manifest does not verify
- **THEN** the audit reports a vendored-unverified finding
